-- Reports of AI-generated readings (Google Play's AI-generated content policy).
-- This file is not applied to production by the app change. Run it with the other
-- migrations (`supabase db push`) before "Denunciar esta leitura" can store anything.
--
-- reason codes, as shown in the sheet:
--   offensive  Ofensivo
--   incorrect  Incorreto ou estranho
--   sensitive  Assunto sensível
--   other      Outro

create table if not exists public.reading_reports (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  reading_id uuid references public.readings (id) on delete set null,
  reason text not null check (reason in ('offensive', 'incorrect', 'sensitive', 'other')),
  text text check ("text" is null or char_length(btrim("text")) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index if not exists reading_reports_user_id_idx on public.reading_reports (user_id);
create index if not exists reading_reports_reading_id_idx on public.reading_reports (reading_id);

alter table public.reading_reports enable row level security;

-- Insert-only for the signed-in user, including anonymous auth. No select, update or
-- delete policy: reports are not readable through the Data API. service_role bypasses RLS.
drop policy if exists "insert own reading reports" on public.reading_reports;
create policy "insert own reading reports"
  on public.reading_reports
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and (
      reading_id is null
      or exists (
        select 1 from public.readings r
        where r.id = reading_id
          and r.user_id = (select auth.uid())
      )
    )
  );

-- New public tables are not exposed to the Data API unless granted (Oct 2026).
-- Insert does not return the row, so authenticated needs INSERT only, plus the identity sequence.
revoke all on table public.reading_reports from public, anon, authenticated;
grant insert on table public.reading_reports to authenticated;
grant all on table public.reading_reports to service_role;

revoke all on sequence public.reading_reports_id_seq from public, anon, authenticated;
grant usage, select on sequence public.reading_reports_id_seq to authenticated, service_role;
