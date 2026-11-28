update public.courses set title='בונים בית ברוויט עם AI',price_agorot=5000,published=true
where id='10000000-0000-4000-8000-000000000001' and not exists(select 1 from public.purchases where course_id=courses.id);

create table public.rivhit_receipts (
 id uuid primary key default gen_random_uuid(),
 gmail_message_id text not null unique, voucher_number text not null, terminal_number text not null,
 transaction_timestamp timestamptz not null, transaction_day date not null,
 customer_email text not null, assigned_email text, course_id uuid not null references public.courses,
 amount_agorot integer not null, currency text not null, product_name text not null,
 source text not null default 'rivhit-gmail', verification_status text not null check(verification_status in ('verified','review','manual')),
 status text not null default 'pending' check(status in ('pending','review','matched','refunded','duplicate')),
 user_id uuid references public.profiles, purchase_id uuid references public.purchases,
 created_at timestamptz not null default now(),
 unique(terminal_number,transaction_day,voucher_number)
);
create index rivhit_pending_email on public.rivhit_receipts((coalesce(assigned_email,customer_email))) where status='pending';
alter table public.rivhit_receipts enable row level security;
revoke all on public.rivhit_receipts from public,anon,authenticated;
grant select on public.rivhit_receipts to authenticated;
grant select,insert,update on public.rivhit_receipts to service_role;
create policy read_rivhit_admin on public.rivhit_receipts for select to authenticated using(public.is_admin());

create table public.rivhit_nonces (nonce uuid primary key,created_at timestamptz not null default now());
create index rivhit_nonces_date on public.rivhit_nonces(created_at);
alter table public.rivhit_nonces enable row level security;
revoke all on public.rivhit_nonces from public,anon,authenticated;
grant select,update on public.purchases to service_role;
grant select on public.lessons,public.lesson_media,public.lesson_resources,public.enrollments to service_role;

create function public.open_rivhit_order(target_course uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare buyer uuid:=auth.uid(); amount integer; oid uuid;
begin
 if not exists(select 1 from auth.users where id=buyer and email_confirmed_at is not null) then raise exception 'Email verification required';end if;
 perform pg_advisory_xact_lock(hashtextextended(buyer::text||target_course::text,0));
 select price_agorot into amount from public.courses where id=target_course and published;
 if target_course<>'10000000-0000-4000-8000-000000000001' or amount is distinct from 5000 then raise exception 'Course unavailable';end if;
 if exists(select 1 from public.enrollments where user_id=buyer and course_id=target_course and active) then raise exception 'Active enrollment';end if;
 select id into oid from public.purchases where user_id=buyer and course_id=target_course and status='pending' and provider='rivhit' order by created_at desc limit 1;
 if oid is null then insert into public.purchases(user_id,course_id,price_agorot,provider) values(buyer,target_course,amount,'rivhit') returning id into oid;end if;
 return oid;
end $$;
revoke all on function public.open_rivhit_order(uuid) from public,anon,authenticated;
grant execute on function public.open_rivhit_order(uuid) to authenticated;

create function public.match_rivhit_receipt(receipt uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare r public.rivhit_receipts; buyer uuid; oid uuid;
begin
 select * into strict r from public.rivhit_receipts where id=receipt for update;
 if r.status<>'pending' or r.verification_status not in ('verified','manual') then return false;end if;
 select u.id into buyer from auth.users u where lower(trim(u.email))=coalesce(r.assigned_email,r.customer_email) and u.email_confirmed_at is not null;
 if buyer is null then return false;end if;
 perform pg_advisory_xact_lock(hashtextextended(buyer::text||r.course_id::text,0));
 if exists(select 1 from public.purchases where user_id=buyer and course_id=r.course_id and status='paid') then
  update public.rivhit_receipts set status='review',user_id=buyer where id=r.id;
  return false;
 end if;
 select id into oid from public.purchases where user_id=buyer and course_id=r.course_id and provider='rivhit' and status='pending' and price_agorot=r.amount_agorot order by created_at desc limit 1 for update;
 if oid is null then
  insert into public.purchases(user_id,course_id,price_agorot,provider,status,paid_at)
  values(buyer,r.course_id,r.amount_agorot,'rivhit','paid',r.transaction_timestamp) returning id into oid;
 else
  update public.purchases set status='paid',paid_at=r.transaction_timestamp where id=oid;
 end if;
 insert into public.enrollments(user_id,course_id,purchase_id) values(buyer,r.course_id,oid)
 on conflict(user_id,course_id) do update set active=true,purchase_id=excluded.purchase_id;
 update public.rivhit_receipts set status='matched',user_id=buyer,purchase_id=oid where id=r.id;
 return true;
end $$;
revoke all on function public.match_rivhit_receipt(uuid) from public,anon,authenticated;

create function public.ingest_rivhit_receipt(request_nonce uuid,payload jsonb) returns text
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
revoke all on function public.ingest_rivhit_receipt(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.ingest_rivhit_receipt(uuid,jsonb) to service_role;

create function public.claim_rivhit_receipts() returns integer
language plpgsql security definer set search_path='' as $$
declare email_key text; rid uuid; count_matched integer:=0;
begin
 select lower(trim(email)) into email_key from auth.users where id=auth.uid() and email_confirmed_at is not null;
 if email_key is null then return 0;end if;
 for rid in select id from public.rivhit_receipts where coalesce(assigned_email,customer_email)=email_key and status='pending' order by created_at,id loop
  if public.match_rivhit_receipt(rid) then count_matched=count_matched+1;end if;
 end loop;
 return count_matched;
end $$;
revoke all on function public.claim_rivhit_receipts() from public,anon,authenticated;
grant execute on function public.claim_rivhit_receipts() to authenticated;

create function public.review_rivhit_receipt(receipt uuid, operation text, target_email text default null) returns void
language plpgsql security definer set search_path='' as $$
declare r public.rivhit_receipts; verified_email text;
begin
 if not public.is_admin() then raise exception 'Access denied';end if;
 select * into strict r from public.rivhit_receipts where id=receipt for update;
 if operation='approve' and r.status in ('review','pending') and r.amount_agorot=5000 and r.currency='ILS' and r.terminal_number='2363256' and r.product_name='בונים בית ברוויט עם AI' then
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
revoke all on function public.review_rivhit_receipt(uuid,text,text) from public,anon,authenticated;
grant execute on function public.review_rivhit_receipt(uuid,text,text) to authenticated;
