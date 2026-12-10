-- How the person wants to be addressed in readings: 'f' feminine, 'm' masculine, 'n' neutral. Null = not asked (treated as neutral).
-- Optional and backward compatible: old clients and old functions never read or write it.
alter table public.profiles add column if not exists address_pref text check (address_pref in ('f', 'm', 'n'));
