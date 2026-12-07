-- Daily ritual: server-side streak and the gifts it unlocks.
alter table public.profiles
  add column if not exists streak int not null default 0,
  add column if not exists best_streak int not null default 0,
  add column if not exists bonus_questions int not null default 0,
  add column if not exists gift_specials int not null default 0;
