-- IA Academy AI core schema for Supabase/PostgreSQL.
-- Apply only to a dedicated IA Academy AI Supabase project after reviewing ownership.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  role text not null default 'user' check (role in ('user','admin','owner')),
  plan_id text not null default 'free' check (plan_id in ('free','plus','pro')),
  response_style text not null default 'professional' check (response_style in ('professional','concise','detailed','beginner')),
  theme text not null default 'light' check (theme in ('light','dark','system')),
  memory_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'Nova conversa',
  assistant_id text not null default 'general',
  model_id text not null default 'chat-5-6',
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists conversations_user_updated_idx on public.conversations(user_id, updated_at desc);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user','assistant','system')),
  content text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists messages_conversation_created_idx on public.messages(conversation_id, created_at);

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  description text not null default '',
  status text not null default 'active' check (status in ('active','paused','completed','archived')),
  content jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists projects_user_updated_idx on public.projects(user_id, updated_at desc);

create table if not exists public.user_assistants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  description text not null default '',
  instructions text not null,
  icon text not null default 'sparkles',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Subscription state is written only by a trusted payment webhook/admin backend.
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_id text not null check (plan_id in ('free','plus','pro')),
  status text not null check (status in ('pending','active','past_due','canceled','expired')),
  provider text,
  provider_customer_id text,
  provider_subscription_id text unique,
  current_period_start timestamptz,
  current_period_end timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists subscriptions_user_status_idx on public.subscriptions(user_id, status);

create table if not exists public.usage_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null,
  model_id text,
  units integer not null default 1 check (units > 0),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists usage_user_created_idx on public.usage_events(user_id, created_at desc);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  body text not null default '',
  category text not null default 'general',
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_created_idx on public.notifications(user_id, created_at desc);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete set null,
  action text not null,
  target_user_id uuid references auth.users(id) on delete set null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Create profile automatically when Supabase Auth registers a user.
create or replace function public.handle_new_academy_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_academy_auth_user_created on auth.users;
create trigger on_academy_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_academy_user();

alter table public.profiles enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.projects enable row level security;
alter table public.user_assistants enable row level security;
alter table public.subscriptions enable row level security;
alter table public.usage_events enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_logs enable row level security;

create policy "profiles_select_own" on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "profiles_update_own" on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
-- A user may edit preferences, but never grant themselves admin/owner or a paid plan.
revoke update on public.profiles from authenticated;
grant update (display_name, response_style, theme, memory_enabled) on public.profiles to authenticated;
create policy "conversations_own" on public.conversations for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "messages_own" on public.messages;
create policy "messages_own" on public.messages for all to authenticated
using (
  user_id = (select auth.uid())
  and exists (select 1 from public.conversations c where c.id = conversation_id and c.user_id = (select auth.uid()))
)
with check (
  user_id = (select auth.uid())
  and exists (select 1 from public.conversations c where c.id = conversation_id and c.user_id = (select auth.uid()))
);
create policy "projects_own" on public.projects for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "assistants_own" on public.user_assistants for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "subscriptions_read_own" on public.subscriptions for select to authenticated using (user_id = (select auth.uid()));
create policy "usage_read_own" on public.usage_events for select to authenticated using (user_id = (select auth.uid()));
create policy "notifications_own" on public.notifications for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "audit_logs_admin_read" on public.audit_logs for select to authenticated using (
  exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin','owner'))
);

-- No client-side INSERT/UPDATE/DELETE policy is provided for subscriptions, usage_events,
-- or audit_logs. Trusted server/webhook code must write these using a service-role secret.


-- Restrict the Auth trigger helper to trigger execution only.
revoke all on function public.handle_new_academy_user() from public, anon, authenticated;

-- Explicit minimum Data API grants; RLS still determines row ownership.
revoke all on all tables in schema public from anon;
grant select on public.profiles to authenticated;
grant update (display_name, response_style, theme, memory_enabled) on public.profiles to authenticated;
grant select, insert, update, delete on public.conversations, public.messages, public.projects, public.user_assistants, public.notifications to authenticated;
grant select on public.subscriptions, public.usage_events, public.audit_logs to authenticated;


-- Cover foreign keys used by ownership and audit lookups.
create index if not exists messages_user_id_idx on public.messages(user_id);
create index if not exists user_assistants_user_id_idx on public.user_assistants(user_id);
create index if not exists audit_logs_actor_id_idx on public.audit_logs(actor_id);
create index if not exists audit_logs_target_user_id_idx on public.audit_logs(target_user_id);
