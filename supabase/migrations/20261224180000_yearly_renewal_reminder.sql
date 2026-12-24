-- Yearly auto-renew reminder log (California ARL). One row per subscriber and period end.
-- NOT applied to production by this change. Apply only with an explicit yes, after the
-- renewal-reminder function is deployed and RESEND_API_KEY / RENEWAL_FROM_EMAIL are set.

create table if not exists public.renewal_reminders (
  user_id uuid not null references auth.users (id) on delete cascade,
  period_end timestamptz not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, period_end)
);

alter table public.renewal_reminders enable row level security;
revoke all on public.renewal_reminders from anon, authenticated;

-- Daily at 16:20 UTC. The function itself stays in dry-run until RENEWAL_REMINDER_DRY_RUN=0.
select cron.schedule('renewal-reminder-daily', '20 16 * * *', $$
  select net.http_post(
    url := 'https://csmekqfbekigmgmmpsgw.supabase.co/functions/v1/renewal-reminder',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', (select value from public.push_config where key = 'cron_key')),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
$$);
