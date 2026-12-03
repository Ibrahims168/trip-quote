-- ════════════════════════════════════════════════════════════════════
-- TripQuote AI: workspace AI settings, usage metering and Copilot history.
-- Additive and safe to re-run.
--
-- Security model
--  • ai_settings holds the workspace's (optional) own provider key, encrypted
--    with AES-256-GCM by the server. No browser role can read or write it:
--    only the server (service role) touches it, after checking the caller is
--    an owner/admin of that workspace.
--  • ai_usage is written only by the server (so it can't be forged) and is
--    readable by members of the workspace. It never stores prompt content.
--  • Copilot conversations are private to the person who created them.
-- ════════════════════════════════════════════════════════════════════

create table if not exists public.ai_settings (
  agency_id             uuid primary key references public.agencies(id) on delete cascade,
  provider              text not null default 'anthropic' check (provider in ('anthropic', 'openai', 'gemini')),
  model                 text check (model is null or model ~ '^[A-Za-z0-9._:/-]{1,80}$'),
  api_key_ciphertext    text check (api_key_ciphertext is null or char_length(api_key_ciphertext) <= 2000),
  api_key_hint          text check (api_key_hint is null or char_length(api_key_hint) <= 12),
  monthly_request_limit integer check (monthly_request_limit is null or monthly_request_limit between 1 and 100000),
  updated_by            uuid references auth.users(id) on delete set null,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

drop trigger if exists ai_settings_touch on public.ai_settings;
create trigger ai_settings_touch before update on public.ai_settings
  for each row execute function public.touch_updated_at();

alter table public.ai_settings enable row level security;
-- Deliberately no policies: browser roles get nothing, the server uses the service role.
revoke all on public.ai_settings from anon, authenticated;

create table if not exists public.ai_usage (
  id            bigint generated always as identity primary key,
  agency_id     uuid not null references public.agencies(id) on delete cascade,
  user_id       uuid references auth.users(id) on delete set null,
  feature       text not null check (feature ~ '^[a-z_]{2,40}$'),
  provider      text not null check (char_length(provider) <= 20),
  model         text not null check (char_length(model) <= 80),
  key_source    text not null default 'platform' check (key_source in ('platform', 'workspace')),
  input_tokens  integer not null default 0 check (input_tokens >= 0),
  output_tokens integer not null default 0 check (output_tokens >= 0),
  cost_usd      numeric(12, 6) not null default 0 check (cost_usd >= 0),
  status        text not null check (status in ('ok', 'error', 'invalid_output', 'refused')),
  created_at    timestamptz not null default now()
);
create index if not exists ai_usage_agency_created on public.ai_usage (agency_id, created_at desc);

alter table public.ai_usage enable row level security;
drop policy if exists ai_usage_select on public.ai_usage;
create policy ai_usage_select on public.ai_usage for select to authenticated
  using (public.is_agency_member(agency_id));
revoke all on public.ai_usage from anon;
revoke insert, update, delete on public.ai_usage from authenticated;
grant select on public.ai_usage to authenticated;

create table if not exists public.ai_conversations (
  id         uuid primary key default gen_random_uuid(),
  agency_id  uuid not null references public.agencies(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  title      text not null default 'New conversation' check (char_length(title) between 1 and 120),
  context    jsonb not null default '{}'::jsonb
               check (jsonb_typeof(context) = 'object' and octet_length(context::text) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ai_conversations_user on public.ai_conversations (user_id, updated_at desc);

drop trigger if exists ai_conversations_touch on public.ai_conversations;
create trigger ai_conversations_touch before update on public.ai_conversations
  for each row execute function public.touch_updated_at();

create table if not exists public.ai_messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.ai_conversations(id) on delete cascade,
  agency_id       uuid not null references public.agencies(id) on delete cascade,
  user_id         uuid not null references auth.users(id) on delete cascade,
  role            text not null check (role in ('user', 'assistant')),
  content         text not null check (char_length(content) <= 20000),
  meta            jsonb not null default '{}'::jsonb
                    check (jsonb_typeof(meta) = 'object' and octet_length(meta::text) <= 8000),
  created_at      timestamptz not null default now()
);
create index if not exists ai_messages_conversation on public.ai_messages (conversation_id, created_at);

alter table public.ai_conversations enable row level security;
alter table public.ai_messages enable row level security;

drop policy if exists ai_conversations_own on public.ai_conversations;
create policy ai_conversations_own on public.ai_conversations for all to authenticated
  using (user_id = auth.uid() and public.is_agency_member(agency_id))
  with check (user_id = auth.uid() and public.is_agency_member(agency_id));

drop policy if exists ai_messages_select on public.ai_messages;
create policy ai_messages_select on public.ai_messages for select to authenticated
  using (user_id = auth.uid() and public.is_agency_member(agency_id));

drop policy if exists ai_messages_insert on public.ai_messages;
create policy ai_messages_insert on public.ai_messages for insert to authenticated
  with check (
    user_id = auth.uid()
    and public.is_agency_member(agency_id)
    and exists (
      select 1 from public.ai_conversations c
      where c.id = conversation_id and c.user_id = auth.uid() and c.agency_id = ai_messages.agency_id
    )
  );

drop policy if exists ai_messages_delete on public.ai_messages;
create policy ai_messages_delete on public.ai_messages for delete to authenticated
  using (user_id = auth.uid());

revoke all on public.ai_conversations, public.ai_messages from anon;
grant select, insert, update, delete on public.ai_conversations to authenticated;
grant select, insert, delete on public.ai_messages to authenticated;
