-- IA Academy AI — complemento idempotente (não apaga nem recria tabelas existentes).
-- Rodar no Supabase SQL Editor somente se subscriptions/payment_events ainda não existirem.
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_id text not null check (plan_id in ('free','plus','pro','ultra')),
  status text not null default 'inactive' check (status in ('inactive','active','past_due','canceled')),
  provider text, provider_subscription_id text,
  current_period_end timestamptz, canceled_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.payment_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null, provider_event_id text not null,
  event_type text not null, payload jsonb not null default '{}'::jsonb,
  processed_at timestamptz, created_at timestamptz not null default now(),
  unique (provider, provider_event_id)
);
alter table public.subscriptions enable row level security;
alter table public.payment_events enable row level security;
drop policy if exists "own subscriptions read" on public.subscriptions;
create policy "own subscriptions read" on public.subscriptions
  for select using (auth.uid() = user_id);
-- Sem policies de escrita para usuários: plano/assinatura só muda pelo backend
-- com chave privilegiada após confirmação do provedor de pagamentos.
-- payment_events: nenhuma policy pública (somente backend privilegiado).
create unique index if not exists subscriptions_provider_subscription_uidx
  on public.subscriptions (provider, provider_subscription_id)
  where provider_subscription_id is not null;
