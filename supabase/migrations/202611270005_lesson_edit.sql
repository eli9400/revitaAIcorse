create function public.update_lesson(target_lesson uuid, changes jsonb, media_provider text, media_asset text)
returns void language plpgsql security definer set search_path='' as $$
declare original public.lessons; next_position integer;
begin
 if not public.is_admin() then raise exception 'access denied' using errcode='42501'; end if;
 select * into strict original from public.lessons where id=target_lesson;
 perform 1 from public.courses where id=original.course_id for update;
 select * into strict original from public.lessons where id=target_lesson;
 next_position=(changes->>'position')::integer;
 set constraints public.lessons_course_id_position_key deferred;
 update public.lessons set position=original.position where course_id=original.course_id and position=next_position and id<>target_lesson;
 update public.lessons set position=next_position,title=changes->>'title',description=changes->>'description',duration_seconds=(changes->>'duration_seconds')::integer,thumbnail_url=changes->>'thumbnail_url',published=(changes->>'published')::boolean where id=target_lesson;
 if media_asset is null then
  delete from public.lesson_media where lesson_id=target_lesson;
 else
  insert into public.lesson_media(lesson_id,provider,asset) values(target_lesson,media_provider,media_asset)
  on conflict(lesson_id) do update set provider=excluded.provider,asset=excluded.asset;
 end if;
end $$;
revoke all on function public.update_lesson(uuid,jsonb,text,text) from public;
grant execute on function public.update_lesson(uuid,jsonb,text,text) to authenticated;
