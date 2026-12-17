-- In-app feedback. Any signed-in person (including anonymous) may insert their own row.
-- There is no select/update/delete policy: the client cannot read the table back.
-- postgres and service_role bypass RLS, so the dashboard and the service key can read it.

create table if not exists public.app_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  market text not null check (market in ('pt-BR', 'es-MX')),
  answers jsonb not null default '{}'::jsonb,
  rating smallint,
  email text,
  consent boolean not null default false,
  created_at timestamptz not null default now(),
  constraint app_feedback_rating_range check (rating is null or (rating between 1 and 5)),
  constraint app_feedback_email_format check (
    email is null
    or (
      char_length(email) <= 254
      and email = lower(email)
      and email !~ '\.\.'
      and email !~ '(^\.|\.@|@\.)'
      and email ~ '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$'
    )
  ),
  constraint app_feedback_email_needs_consent check (email is null or consent),
  constraint app_feedback_answers_object check (
    jsonb_typeof(answers) = 'object'
    and char_length(answers::text) <= 2000
    and (answers->>'liked' is null or char_length(answers->>'liked') <= 600)
    and (answers->>'confusing' is null or char_length(answers->>'confusing') <= 600)
    and (answers->>'return' is null or char_length(answers->>'return') <= 600)
  )
);

create index if not exists app_feedback_user_id_idx on public.app_feedback (user_id);
create index if not exists app_feedback_market_created_idx on public.app_feedback (market, created_at desc);

alter table public.app_feedback enable row level security;

drop policy if exists "insert own feedback" on public.app_feedback;
create policy "insert own feedback"
  on public.app_feedback
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

-- Data API access is explicit. Insert only for signed-in clients; read only for service_role.
revoke all on table public.app_feedback from public, anon, authenticated;
grant insert on table public.app_feedback to authenticated;
grant select, insert on table public.app_feedback to service_role;
