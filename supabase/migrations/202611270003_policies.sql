do $$ declare t text;
begin
 foreach t in array array['profiles','user_roles','courses','lessons','lesson_media','lesson_resources','purchases','enrollments','lesson_progress','payment_events','site_settings','faq_items','audit_logs'] loop
 execute format('create trigger touch before update on public.%I for each row execute function public.touch()',t);
 execute format('revoke all on public.%I from anon, authenticated',t);
 end loop;
end $$;

create function public.is_admin() returns boolean stable language sql security definer set search_path='' as $$
 select exists(select 1 from public.user_roles where user_id=auth.uid() and role='admin')
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon,authenticated;

create function public.has_access(target_course uuid) returns boolean stable language sql security definer set search_path='' as $$
 select exists(select 1 from public.enrollments where user_id=auth.uid() and course_id=target_course and active)
$$;
revoke all on function public.has_access(uuid) from public;
grant execute on function public.has_access(uuid) to anon,authenticated;

create function public.create_profile() returns trigger language plpgsql security definer set search_path='' as $$
begin insert into public.profiles(id,email) values(new.id,coalesce(new.email,''));return new;end $$;
create trigger create_profile after insert on auth.users for each row execute function public.create_profile();

grant select on public.profiles to authenticated;
grant update(display_name) on public.profiles to authenticated;
create policy own_profile on public.profiles for select to authenticated using(id=auth.uid() or public.is_admin());
create policy edit_profile on public.profiles for update to authenticated using(id=auth.uid()) with check(id=auth.uid());
grant select on public.courses,public.lessons,public.site_settings,public.faq_items to anon,authenticated;
grant insert,update,delete on public.courses,public.lessons,public.site_settings,public.faq_items to authenticated;
grant select,insert,update,delete on public.lesson_media,public.lesson_resources to authenticated;
create policy public_courses on public.courses for select using(published or public.has_access(id) or public.is_admin());
create policy public_lessons on public.lessons for select using(public.is_admin() or (published and exists(select 1 from public.courses c where c.id=course_id)));
create policy public_settings on public.site_settings for select using(true);
create policy public_faq on public.faq_items for select using(true);
do $$ declare t text; begin foreach t in array array['courses','lessons','lesson_media','lesson_resources','site_settings','faq_items'] loop
 execute format('create policy manage on public.%I for all to authenticated using(public.is_admin()) with check(public.is_admin())',t);
end loop; end $$;
create policy enrolled_resources on public.lesson_resources for select to authenticated using(exists(select 1 from public.lessons l where l.id=lesson_id and l.published and public.has_access(l.course_id)));

grant select(id,user_id,course_id,price_agorot,currency,provider,status,created_at,updated_at,paid_at) on public.purchases to authenticated;
grant select on public.enrollments,public.lesson_progress,public.audit_logs to authenticated;
create policy own_purchase on public.purchases for select to authenticated using(user_id=auth.uid() or public.is_admin());
create policy own_enrollment on public.enrollments for select to authenticated using(user_id=auth.uid() or public.is_admin());
create policy own_progress on public.lesson_progress for select to authenticated using(user_id=auth.uid() or public.is_admin());
create policy admin_audit on public.audit_logs for select to authenticated using(public.is_admin());
-- User roles and payment events have no client access.

create function public.record_progress(target_lesson uuid,mark_complete boolean) returns void language plpgsql security definer set search_path='' as $$
declare course uuid;
begin
 select course_id into course from public.lessons where id=target_lesson and published;
 if course is null or not public.has_access(course) then raise exception 'access denied' using errcode='42501'; end if;
 insert into public.lesson_progress(user_id,lesson_id,course_id,completed)
 values(auth.uid(),target_lesson,course,coalesce(mark_complete,false))
 on conflict(user_id,lesson_id) do update set completed=public.lesson_progress.completed or excluded.completed,visited_at=now();
end $$;
revoke all on function public.record_progress(uuid,boolean) from public;
grant execute on function public.record_progress(uuid,boolean) to authenticated;

create function public.set_student_access(target_user uuid,target_course uuid,allow_access boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_admin() then raise exception 'access denied' using errcode='42501'; end if;
 insert into public.enrollments(user_id,course_id,active,manual) values(target_user,target_course,allow_access,allow_access)
 on conflict(user_id,course_id) do update set active=excluded.active,manual=excluded.manual;
 insert into public.audit_logs(actor_id,action,target_id,details) values(auth.uid(),'student_access',target_user,jsonb_build_object('active',allow_access,'course_id',target_course));
end $$;
revoke all on function public.set_student_access(uuid,uuid,boolean) from public;
grant execute on function public.set_student_access(uuid,uuid,boolean) to authenticated;

create function public.log_admin_change() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if public.is_admin() then
 insert into public.audit_logs(actor_id,action,details) values(auth.uid(),tg_table_name||'.'||lower(tg_op),jsonb_build_object('id',coalesce(to_jsonb(new)->>'id',to_jsonb(old)->>'id',to_jsonb(new)->>'lesson_id',to_jsonb(old)->>'lesson_id')));
 end if;
 return null;
end $$;
do $$ declare t text;begin foreach t in array array['courses','lessons','lesson_media','lesson_resources','site_settings','faq_items'] loop
 execute format('create trigger audit_change after insert or update or delete on public.%I for each row execute function public.log_admin_change()',t);
end loop;end $$;

insert into storage.buckets(id,name,public,file_size_limit) values
 ('course-resources','course-resources',false,52428800),('course-video','course-video',false,52428800),
 ('site-images','site-images',true,5242880);
create policy manage_course_files on storage.objects for all to authenticated
 using(bucket_id in ('course-resources','course-video','site-images') and public.is_admin())
 with check(bucket_id in ('course-resources','course-video','site-images') and public.is_admin());
