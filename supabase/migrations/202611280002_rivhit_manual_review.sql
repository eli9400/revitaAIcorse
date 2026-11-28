-- Manually entered provider receipts have no Gmail message identifier.
alter table public.rivhit_receipts alter column gmail_message_id drop not null;

create function public.stage_rivhit_manual_receipt(
 buyer_email text, provider_voucher text, provider_terminal text,
 provider_local_time timestamp without time zone, provider_amount_agorot integer
) returns uuid
language plpgsql security definer set search_path='' as $$
declare
 recipient text:=lower(trim(buyer_email));
 voucher text:=trim(provider_voucher);
 terminal text:=trim(provider_terminal);
 purchased_at timestamptz:=provider_local_time at time zone 'Asia/Jerusalem';
 purchase_course constant uuid:='10000000-0000-4000-8000-000000000001';
 receipt_id uuid;
 verified_recipient uuid;
begin
 if not public.is_admin() then raise exception 'Access denied' using errcode='42501';end if;
 select id into verified_recipient from auth.users where lower(trim(email))=recipient and email_confirmed_at is not null;
 if terminal is distinct from '2363256' or provider_amount_agorot is distinct from 5000
 or voucher is null or voucher !~ '^[0-9]{1,24}$'
 or purchased_at is null or not isfinite(purchased_at) or purchased_at>now()+interval '5 minutes'
 or recipient is null or length(recipient)>254
 or verified_recipient is null
 or not exists(select 1 from public.courses where id=purchase_course and published and price_agorot=5000)
 then raise exception 'Invalid receipt fields or unverified account' using errcode='22023';end if;
 insert into public.rivhit_receipts(voucher_number,terminal_number,transaction_timestamp,transaction_day,
  customer_email,course_id,amount_agorot,currency,product_name,source,verification_status,status,user_id)
 values(voucher,terminal,purchased_at,provider_local_time::date,recipient,purchase_course,provider_amount_agorot,
  'ILS','בונים בית ברוויט עם AI','manual-provider','review','review',verified_recipient)
 returning id into receipt_id;
 insert into public.audit_logs(actor_id,action,target_id) values(auth.uid(),'rivhit.stage_manual',receipt_id);
 return receipt_id;
end $$;
revoke all on function public.stage_rivhit_manual_receipt(text,text,text,timestamp,integer) from public,anon,authenticated;
grant execute on function public.stage_rivhit_manual_receipt(text,text,text,timestamp,integer) to authenticated;

create or replace function public.review_rivhit_receipt(receipt uuid, operation text, target_email text default null) returns void
language plpgsql security definer set search_path='' as $$
declare r public.rivhit_receipts; verified_email text;
begin
 if not public.is_admin() then raise exception 'Access denied';end if;
 select * into strict r from public.rivhit_receipts where id=receipt for update;
 if operation='approve' and r.status in ('review','pending') and r.amount_agorot=5000 and r.currency='ILS' and r.terminal_number='2363256' and r.product_name='בונים בית ברוויט עם AI' then
  if r.source='manual-provider' then
   if target_email is not null and lower(trim(target_email))<>r.customer_email then
    raise exception 'Manual receipt account is immutable' using errcode='22023';
   end if;
   perform 1 from auth.users where id=r.user_id and lower(trim(email))=r.customer_email and email_confirmed_at is not null for share;
   if not found then
    raise exception 'Verified account required' using errcode='22023';
   end if;
  end if;
  if target_email is not null then
   select lower(trim(email)) into verified_email from auth.users where lower(trim(email))=lower(trim(target_email)) and email_confirmed_at is not null;
   if verified_email is null then raise exception 'Verified account required';end if;
  end if;
  update public.rivhit_receipts set verification_status='manual',status='pending',assigned_email=coalesce(verified_email,assigned_email) where id=receipt;
  perform public.match_rivhit_receipt(receipt);
 elsif operation='refund' and r.status='matched' then
  perform pg_advisory_xact_lock(hashtextextended(r.user_id::text||r.course_id::text,0));
  update public.purchases set status='refunded' where id=r.purchase_id;
  update public.enrollments set active=false where purchase_id=r.purchase_id and not manual;
  update public.rivhit_receipts set status='refunded' where id=receipt;
 else raise exception 'Invalid operation';end if;
 insert into public.audit_logs(actor_id,action,target_id) values(auth.uid(),'rivhit.'||operation,receipt);
end $$;
