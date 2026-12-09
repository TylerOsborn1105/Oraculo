-- Creator comps: one person, free Premium for 3 months, no Stripe.
-- This table and these functions are already live (the table is empty). The definitions
-- below were copied from that database, not invented. CREATE TABLE IF NOT EXISTS so
-- applying this on the live project does not touch the existing table.
--
-- Columns the app reads (webStatus): redeemed_by, premium_until, revoked_at.
-- The others are used only by the functions below:
--   code_hash     sha256 of the lowercase code. The code itself is not stored.
--   creator_ref   that creator's ?c= code (required). Not a guess: it is NOT NULL.
--   note          optional label, 200 chars.
--   redeem_by     deadline for the FIRST use of the link. Default now() + 30 days.
--                 This is not when Premium ends.
--   redeemed_at   when it was first used.
--   premium_until set on first redeem to now() + 3 months. A later open on a new
--                 phone does not extend it.
--   moves         how many times the grant followed someone onto a new account
--                 after the first redeem. The live function allows 3, then says used.
--                 Premium stays with the latest account only.
--   revoked_at    set by revoke_creator_comp. Also pulls premium_until back to now.
--
-- No column was guessed. Names, types, defaults, and checks match
-- public.creator_comps on the live project.

create extension if not exists pgcrypto with schema extensions;

create sequence if not exists public.creator_comps_id_seq;

create table if not exists public.creator_comps (
  id bigint primary key default nextval('creator_comps_id_seq'::regclass),
  code_hash text not null unique,
  creator_ref text not null check (creator_ref ~ '^[a-z0-9_-]{2,30}$'),
  note text check (char_length(note) <= 200),
  created_at timestamptz not null default now(),
  redeem_by timestamptz not null default (now() + interval '30 days'),
  redeemed_by uuid references auth.users (id) on delete set null,
  redeemed_at timestamptz,
  premium_until timestamptz,
  moves int not null default 0,
  revoked_at timestamptz
);

alter sequence public.creator_comps_id_seq owned by public.creator_comps.id;

create index if not exists creator_comps_user on public.creator_comps (redeemed_by);

alter table public.creator_comps enable row level security;
revoke all on table public.creator_comps from public, anon, authenticated;
revoke all on sequence public.creator_comps_id_seq from public, anon, authenticated;
grant all on table public.creator_comps to service_role;
grant usage, select on sequence public.creator_comps_id_seq to service_role;

-- Redeem tags the person so their own trial is not a referral and earns no commission.
-- Git's original check allowed only qa, owner, bot. Live already allows creator too.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'report_exclusions_reason_check'
      and pg_get_constraintdef(oid) like '%creator%'
  ) then
    alter table public.report_exclusions drop constraint if exists report_exclusions_reason_check;
    alter table public.report_exclusions
      add constraint report_exclusions_reason_check
      check (reason = any (array['qa'::text, 'owner'::text, 'bot'::text, 'creator'::text]));
  end if;
end $$;

-- Prints the link once. The code is 16 characters from a 32-symbol alphabet
-- (no 0/1/i/l/o) and is not saved. Guessing it is not a practical attack, and a
-- wrong code answers the same as a revoked one, so there is no separate lockout.
create or replace function public.mint_creator_comp(p_creator_ref text, p_note text default null)
returns table (comp_id bigint, creator text, link text, link_valid_until timestamptz)
language plpgsql
security definer
set search_path to public, extensions
as $$
declare
  alphabet constant text := 'abcdefghjkmnpqrstuvwxyz23456789';
  bytes bytea := gen_random_bytes(16);
  code text := '';
  ref text := lower(trim(p_creator_ref));
  r public.creator_comps;
begin
  if ref !~ '^[a-z0-9_-]{2,30}$' then
    raise exception 'creator_ref must be the creator''s ?c= code: 2-30 of a-z, 0-9, - or _';
  end if;
  for i in 0..15 loop
    code := code || substr(alphabet, 1 + (get_byte(bytes, i) % length(alphabet)), 1);
  end loop;
  insert into public.creator_comps (code_hash, creator_ref, note)
  values (encode(digest(code, 'sha256'), 'hex'), ref, nullif(trim(p_note), ''))
  returning * into r;
  return query select r.id, r.creator_ref, 'https://donacida.app/?premium=' || code, r.redeem_by;
end $$;

-- Called as the signed-in user (auth.uid()). Same account redeeming again is fine.
-- A different account, while the grant is still running, moves it (up to 3 times).
create or replace function public.redeem_creator_comp(p_code text)
returns jsonb
language plpgsql
security definer
set search_path to public, extensions
as $$
declare
  uid uuid := auth.uid();
  c public.creator_comps;
begin
  if uid is null then return jsonb_build_object('status', 'auth'); end if;
  select * into c from public.creator_comps
   where code_hash = encode(digest(lower(trim(coalesce(p_code, ''))), 'sha256'), 'hex')
   for update;
  if not found then return jsonb_build_object('status', 'invalid'); end if;
  if c.revoked_at is not null then return jsonb_build_object('status', 'invalid'); end if;
  if c.redeemed_by = uid then return jsonb_build_object('status', 'ok', 'until', c.premium_until); end if;

  if c.redeemed_at is null then
    if c.redeem_by < now() then return jsonb_build_object('status', 'expired'); end if;
    update public.creator_comps
       set redeemed_by = uid, redeemed_at = now(), premium_until = now() + interval '3 months'
     where id = c.id returning * into c;
  else
    if c.premium_until <= now() then return jsonb_build_object('status', 'expired'); end if;
    if c.moves >= 3 then return jsonb_build_object('status', 'used'); end if;
    update public.creator_comps set redeemed_by = uid, moves = moves + 1 where id = c.id returning * into c;
  end if;

  insert into public.report_exclusions (user_id, reason, note)
  values (uid, 'creator', 'comp #' || c.id || ' for ' || c.creator_ref)
  on conflict (user_id) do nothing;
  return jsonb_build_object('status', 'ok', 'until', c.premium_until);
end $$;

create or replace function public.revoke_creator_comp(p_id bigint)
returns text
language plpgsql
security definer
set search_path to public
as $$
begin
  update public.creator_comps
     set revoked_at = now(), premium_until = least(coalesce(premium_until, now()), now())
   where id = p_id and revoked_at is null;
  return case when found then 'revoked' else 'not found or already revoked' end;
end $$;

revoke all on function public.mint_creator_comp(text, text) from public, anon, authenticated;
grant execute on function public.mint_creator_comp(text, text) to service_role;

revoke all on function public.revoke_creator_comp(bigint) from public, anon, authenticated;
grant execute on function public.revoke_creator_comp(bigint) to service_role;

revoke all on function public.redeem_creator_comp(text) from public, anon;
grant execute on function public.redeem_creator_comp(text) to authenticated, service_role;
