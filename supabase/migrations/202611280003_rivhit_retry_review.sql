create or replace function public.ingest_rivhit_receipt(request_nonce uuid,payload jsonb) returns text
language plpgsql security definer set search_path='' as $$
declare rid uuid; tx timestamptz; review boolean; message_id text; existing public.rivhit_receipts;
begin
 delete from public.rivhit_nonces where created_at<now()-interval '1 day';
 insert into public.rivhit_nonces(nonce) values(request_nonce) on conflict do nothing;
 if not found then return 'replay';end if;
 if payload->>'source'='connection-check' then return 'ready'; end if;
 tx=(payload->>'transaction_timestamp')::timestamptz;
 message_id=payload->>'gmail_message_id';
 review=payload->>'source'<>'rivhit-gmail' or payload->>'terminal_number'<>'2363256'
 or payload->>'amount_agorot'<>'5000' or payload->>'currency'<>'ILS'
 or payload->>'product_name'<>'בונים בית ברוויט עם AI' or tx>now()+interval '5 minutes';
 if payload->>'retry_review'='true' then
  if review then return 'review';end if;
  select * into existing from public.rivhit_receipts where gmail_message_id=message_id for update;
  if not found then return 'review';end if;
  if existing.voucher_number<>payload->>'voucher_number'
   or existing.terminal_number<>payload->>'terminal_number' or existing.transaction_timestamp<>tx
   or existing.customer_email<>lower(trim(payload->>'customer_email'))
   or existing.amount_agorot<>(payload->>'amount_agorot')::int
   or existing.currency<>payload->>'currency' or existing.product_name<>payload->>'product_name'
   or existing.course_id<>'10000000-0000-4000-8000-000000000001' then return 'review';end if;
  if existing.status in ('matched','pending') and existing.verification_status='verified' then return 'duplicate';end if;
  if existing.status<>'review' or existing.verification_status<>'review'
   or existing.purchase_id is not null or existing.user_id is not null or existing.assigned_email is not null then return 'review';end if;
  update public.rivhit_receipts set verification_status='verified',status='pending' where id=existing.id;
  if public.match_rivhit_receipt(existing.id) then return 'matched';end if;
  return (select status from public.rivhit_receipts where id=existing.id);
 end if;
 insert into public.rivhit_receipts(gmail_message_id,voucher_number,terminal_number,transaction_timestamp,transaction_day,customer_email,course_id,amount_agorot,currency,product_name,verification_status,status)
 values(message_id,payload->>'voucher_number',payload->>'terminal_number',tx,(tx at time zone 'Asia/Jerusalem')::date,
 lower(trim(payload->>'customer_email')),'10000000-0000-4000-8000-000000000001',(payload->>'amount_agorot')::int,
 payload->>'currency',payload->>'product_name',case when review then 'review' else 'verified' end,case when review then 'review' else 'pending' end)
 on conflict do nothing returning id into rid;
 if rid is null then
  select * into existing from public.rivhit_receipts where gmail_message_id=message_id;
  if found then return case when existing.status='review' then 'review' else 'duplicate' end;end if;
  select * into existing from public.rivhit_receipts where terminal_number=payload->>'terminal_number' and transaction_day=(tx at time zone 'Asia/Jerusalem')::date and voucher_number=payload->>'voucher_number';
  if existing.customer_email=lower(trim(payload->>'customer_email')) and existing.amount_agorot=(payload->>'amount_agorot')::int and existing.currency=payload->>'currency' and existing.product_name=payload->>'product_name'
  and existing.transaction_timestamp=tx and existing.verification_status='verified' and not review then return 'duplicate';end if;
  insert into public.audit_logs(action,target_id,details) values('rivhit.voucher_conflict',existing.id,jsonb_build_object('gmail_message_id',message_id));
  return 'review';
 end if;
 if review then return 'review';end if;
 if public.match_rivhit_receipt(rid) then return 'matched';end if;
 return (select status from public.rivhit_receipts where id=rid);
end $$;
