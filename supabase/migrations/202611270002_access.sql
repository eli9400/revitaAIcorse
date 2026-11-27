create or replace function public.touch() returns trigger language plpgsql set search_path='' as $$
begin new.updated_at=now(); return new; end $$;
do $$ declare t text;
begin
 foreach t in array array['profiles','user_roles','courses','lessons','lesson_media','lesson_resources','purchases','enrollments','lesson_progress','payment_events','site_settings','faq_items','audit_logs'] loop
 execute format('alter table public.%I add created_at timestamptz not null default now(), add updated_at timestamptz not null default now(), enable row level security',t);
 end loop;
end $$;
