create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 email text not null, display_name text not null default '' check (length(display_name)<=120)
);
create table public.user_roles (
 id uuid primary key default gen_random_uuid(), user_id uuid not null unique references public.profiles on delete cascade,
 role text not null check(role='admin')
);
create table public.courses (
 id uuid primary key default gen_random_uuid(), title text not null, description text not null default '',
 price_agorot integer check(price_agorot>0), published boolean not null default false
);
create table public.lessons (
 id uuid primary key default gen_random_uuid(), course_id uuid not null references public.courses on delete cascade,
 position integer not null check(position>0), title text not null, description text not null default '',
 duration_seconds integer check(duration_seconds>0), thumbnail_url text, published boolean not null default false,
 unique(course_id,position) deferrable initially immediate, unique(id,course_id)
);
-- Kept apart from public lesson metadata, including in PostgREST.
create table public.lesson_media (
 lesson_id uuid primary key references public.lessons on delete cascade,
 provider text not null check(provider in ('storage','youtube')), asset text not null
);
create table public.lesson_resources (
 id uuid primary key default gen_random_uuid(), lesson_id uuid not null references public.lessons on delete cascade,
 name text not null, object_path text not null unique
);
create table public.purchases (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles,
 course_id uuid not null references public.courses, price_agorot integer not null check(price_agorot>0),
 currency text not null default 'ILS' check(currency='ILS'), provider text not null,
 status text not null default 'pending' check(status in ('pending','paid','failed','cancelled','refunded')),
 provider_process text unique, provider_token text, provider_transaction text unique, paid_at timestamptz
);
create table public.enrollments (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles on delete cascade,
 course_id uuid not null references public.courses on delete cascade, unique(user_id,course_id),
 active boolean not null default true, manual boolean not null default false, purchase_id uuid references public.purchases
);
create table public.lesson_progress (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles on delete cascade,
 lesson_id uuid not null, course_id uuid not null, foreign key(lesson_id,course_id) references public.lessons(id,course_id) on delete cascade,
 completed boolean not null default false, visited_at timestamptz not null default now(), unique(user_id,lesson_id)
);
create table public.payment_events (
 id uuid primary key default gen_random_uuid(), purchase_id uuid not null references public.purchases,
 provider text not null, event_key text not null, state text not null, unique(provider,event_key)
);
create table public.site_settings (id integer primary key check(id=1), content jsonb not null default '{}');
create table public.faq_items (id uuid primary key default gen_random_uuid(), position integer not null default 1, question text not null, answer text not null);
create table public.audit_logs (id uuid primary key default gen_random_uuid(), actor_id uuid references public.profiles on delete set null, action text not null, target_id uuid, details jsonb not null default '{}');
create index resources_lesson_idx on public.lesson_resources(lesson_id);
create index purchases_user_idx on public.purchases(user_id);
