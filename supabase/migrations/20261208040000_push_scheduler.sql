create extension if not exists pg_net;
create extension if not exists pg_cron;
-- Every hour at :02, ask the push function to send whatever is due in each person's local time.
select cron.schedule('push-hourly', '2 * * * *', $$
  select net.http_post(
    url := 'https://csmekqfbekigmgmmpsgw.supabase.co/functions/v1/push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', (select value from public.push_config where key = 'cron_key')),
    body := '{"action":"run"}'::jsonb,
    timeout_milliseconds := 55000
  );
$$);
