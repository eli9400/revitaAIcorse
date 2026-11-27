alter table public.purchases add column checkout_url text, add column checkout_expires_at timestamptz, add column terms_accepted_at timestamptz;
create index purchase_course_user on public.purchases(course_id,user_id,created_at desc);
create function public.reserve_purchase(buyer uuid,target_course uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare amount integer; previous public.purchases; oid uuid;
begin
 perform pg_advisory_xact_lock(hashtextextended(buyer::text||target_course::text,0));
 select price_agorot into amount from public.courses where id=target_course and published;
 if amount is null or exists(select 1 from public.enrollments where user_id=buyer and course_id=target_course and active)
 or exists(select 1 from public.purchases where user_id=buyer and course_id=target_course and status='paid')
 or not exists(select 1 from public.site_settings where id=1 and length(trim(content->>'terms'))>0 and length(trim(content->>'cancellations'))>0) then raise exception 'Course unavailable';end if;
 select * into previous from public.purchases where user_id=buyer and course_id=target_course and status='pending' order by created_at desc limit 1;
 if previous.checkout_expires_at>now() then
  return jsonb_build_object('id',previous.id,'checkout_url',previous.checkout_url,'is_new',false);
 end if;
 if previous.created_at>now()-interval '12 minutes' then return jsonb_build_object('is_new',false);end if;
 if (select count(*) from public.purchases where user_id=buyer and created_at>now()-interval '1 hour')>=5 then raise exception 'Rate limit';end if;
 insert into public.purchases(user_id,course_id,price_agorot,provider,terms_accepted_at) values(buyer,target_course,amount,'grow',now()) returning id into oid;
 return jsonb_build_object('id',oid,'price_agorot',amount,'is_new',true);
end $$;
revoke all on function public.reserve_purchase(uuid,uuid) from public,anon,authenticated;
grant execute on function public.reserve_purchase(uuid,uuid) to service_role;

create function public.apply_payment_event(order_id uuid,event_id text,tx text,next_status text) returns boolean language plpgsql security definer set search_path='' as $$
declare p public.purchases; inserted uuid;
begin
 select * into strict p from public.purchases where id=order_id;
 perform pg_advisory_xact_lock(hashtextextended(p.user_id::text||p.course_id::text,0));
 select * into strict p from public.purchases where id=order_id for update;
 if p.provider_process is null or next_status not in ('paid','failed','cancelled','refunded') then raise exception 'Invalid payment';end if;
 insert into public.payment_events(purchase_id,provider,event_key,state) values(p.id,p.provider,event_id,next_status)
 on conflict(provider,event_key) do nothing returning id into inserted;
 if inserted is null then return false;end if;
 if next_status='paid' and p.status not in ('paid','refunded') then
  update public.purchases set status='paid',provider_transaction=tx,paid_at=now() where id=p.id;
  insert into public.enrollments(user_id,course_id,purchase_id) values(p.user_id,p.course_id,p.id)
  on conflict(user_id,course_id) do update set active=true,purchase_id=excluded.purchase_id;
 elsif next_status='refunded' and p.status<>'refunded' then
  update public.purchases set status='refunded' where id=p.id;
  update public.enrollments set active=false where purchase_id=p.id and not manual;
 elsif p.status='pending' and next_status in ('failed','cancelled') then
  update public.purchases set status=next_status where id=p.id;
 end if;
 return true;
end $$;
revoke all on function public.apply_payment_event(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.apply_payment_event(uuid,text,text,text) to service_role;
