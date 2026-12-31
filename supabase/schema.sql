create schema private;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null default 'Player' check (char_length(name) between 1 and 24),
  ign text not null default '' check (char_length(ign) <= 24),
  game_uid text not null default '' check (game_uid ~ '^([0-9]{6,12})?$'),
  team_name text not null default '' check (char_length(team_name) <= 30),
  team_members text not null default '' check (char_length(team_members) <= 200),
  created_at timestamptz not null default now()
);

create table public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create table public.matches (
  id bigint generated always as identity (start with 1001) primary key,
  category text not null check (category in ('SOLO BR','CLASH SQUAD','SOLO PER KILL','DUO PER KILL','LONE WOLF')),
  title text not null check (char_length(title) between 1 and 30),
  prize int not null default 0 check (prize between 0 and 100000),
  per_kill int not null default 0 check (per_kill between 0 and 10000),
  slots int not null check (slots between 2 and 100),
  filled int not null default 0 check (filled >= 0 and filled <= slots),
  starts_at timestamptz not null,
  map text not null default 'BERMUDA',
  status text not null default 'upcoming' check (status in ('upcoming','live','done','cancelled')),
  is_private boolean not null default false,
  finished_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.match_secrets (
  match_id bigint primary key references public.matches(id) on delete cascade,
  code text unique check (code ~ '^[A-Z0-9]{6,12}$'),
  room_id text not null default '' check (char_length(room_id) <= 40),
  room_pass text not null default '' check (char_length(room_pass) <= 40)
);

create table public.entries (
  id bigint generated always as identity primary key,
  match_id bigint not null references public.matches(id) on delete restrict,
  user_id uuid not null references public.profiles(id) on delete cascade,
  ign text not null check (char_length(ign) between 2 and 24),
  game_uid text not null check (game_uid ~ '^[0-9]{6,12}$'),
  kills int not null default 0 check (kills between 0 and 200),
  prize int not null default 0 check (prize between 0 and 100000),
  created_at timestamptz not null default now(),
  unique (match_id, user_id),
  unique (match_id, game_uid)
);
create index entries_user_idx on public.entries(user_id);

create table public.tickets (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  subject text not null check (char_length(subject) between 1 and 60),
  message text not null check (char_length(message) between 1 and 500),
  reply text not null default '' check (char_length(reply) <= 500),
  created_at timestamptz not null default now()
);
create index tickets_user_idx on public.tickets(user_id);

create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins a where a.user_id = (select auth.uid()));
$$;

create function private.has_entry(p_match bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.entries e where e.match_id = p_match and e.user_id = (select auth.uid()));
$$;

create function private.new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, name)
  values (new.id, coalesce(nullif(btrim(left(btrim(new.raw_user_meta_data->>'name'), 24)), ''), 'Player'));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.new_user();

create function private.count_entry() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    update public.matches set filled = filled + 1 where id = new.match_id;
    return new;
  end if;
  update public.matches set filled = greatest(filled - 1, 0) where id = old.match_id;
  return old;
end $$;
create trigger entries_count after insert or delete on public.entries
  for each row execute function private.count_entry();

create function private.limit_tickets() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.tickets t where t.user_id = new.user_id and t.reply = '') >= 5 then
    raise exception 'You already have 5 open tickets. Wait for a reply.';
  end if;
  return new;
end $$;
create trigger tickets_limit before insert on public.tickets
  for each row execute function private.limit_tickets();

alter table public.profiles enable row level security;
alter table public.admins enable row level security;
alter table public.matches enable row level security;
alter table public.match_secrets enable row level security;
alter table public.entries enable row level security;
alter table public.tickets enable row level security;

create policy profiles_read on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()));
create policy profiles_edit on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy admins_self on public.admins for select to authenticated
  using (user_id = (select auth.uid()));

create policy matches_read on public.matches for select to authenticated
  using (not is_private or (select private.is_admin()) or private.has_entry(id));
create policy matches_add on public.matches for insert to authenticated
  with check ((select private.is_admin()));
create policy matches_change on public.matches for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy matches_delete on public.matches for delete to authenticated
  using ((select private.is_admin()));

create policy secrets_read on public.match_secrets for select to authenticated
  using ((select private.is_admin()) or private.has_entry(match_id));
create policy secrets_add on public.match_secrets for insert to authenticated
  with check ((select private.is_admin()));
create policy secrets_change on public.match_secrets for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

create policy entries_read on public.entries for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));
create policy entries_change on public.entries for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

create policy tickets_read on public.tickets for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));
create policy tickets_add on public.tickets for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy tickets_change on public.tickets for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

revoke all on public.profiles, public.admins, public.matches, public.match_secrets, public.entries, public.tickets from anon, authenticated;
grant select on public.profiles, public.admins, public.matches, public.match_secrets, public.entries, public.tickets to authenticated;
grant update (name, ign, game_uid, team_name, team_members) on public.profiles to authenticated;
grant insert (category, title, prize, per_kill, slots, starts_at, is_private) on public.matches to authenticated;
grant update (status, finished_at) on public.matches to authenticated;
grant delete on public.matches to authenticated;
grant insert (match_id, code) on public.match_secrets to authenticated;
grant update (room_id, room_pass) on public.match_secrets to authenticated;
grant update (kills, prize) on public.entries to authenticated;
grant insert (subject, message) on public.tickets to authenticated;
grant update (reply) on public.tickets to authenticated;

create function public.join_match(p_match_id bigint, p_ign text, p_uid text, p_code text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  m public.matches%rowtype;
  v_ign text := btrim(coalesce(p_ign, ''));
  v_uid text := btrim(coalesce(p_uid, ''));
begin
  if me is null then raise exception 'Log in first'; end if;
  if char_length(v_ign) not between 2 and 24 then raise exception 'Enter your in-game name'; end if;
  if v_uid !~ '^[0-9]{6,12}$' then raise exception 'UID should be 6 to 12 digits'; end if;
  select * into m from public.matches where id = p_match_id for update;
  if not found then raise exception 'Match not found'; end if;
  if exists (select 1 from public.entries e where e.match_id = m.id and e.user_id = me) then raise exception 'You have already joined this match'; end if;
  if m.is_private and not exists (select 1 from public.match_secrets s where s.match_id = m.id and s.code = upper(btrim(coalesce(p_code, ''))))
    then raise exception 'Wrong tournament code'; end if;
  if m.status <> 'upcoming' then raise exception 'Joining is closed for this match'; end if;
  if m.filled >= m.slots then raise exception 'This match is full'; end if;
  if exists (select 1 from public.entries e where e.match_id = m.id and e.game_uid = v_uid) then raise exception 'That game UID is already in this match'; end if;
  insert into public.entries (match_id, user_id, ign, game_uid) values (m.id, me, v_ign, v_uid);
  update public.profiles set ign = v_ign, game_uid = v_uid where id = me;
end $$;

create function public.find_private(p_code text)
returns setof public.matches language sql stable security definer set search_path = '' as $$
  select m.* from public.matches m
  join public.match_secrets s on s.match_id = m.id
  where (select auth.uid()) is not null and m.is_private
    and s.code = upper(btrim(p_code)) and m.status in ('upcoming','live');
$$;

create function public.leaderboard(p_days int default null)
returns table (name text, prize bigint, kills bigint, is_you boolean)
language sql stable security definer set search_path = '' as $$
  select p.name, sum(e.prize)::bigint, sum(e.kills)::bigint, e.user_id = (select auth.uid())
  from public.entries e
  join public.matches m on m.id = e.match_id and m.status = 'done'
  join public.profiles p on p.id = e.user_id
  where (select auth.uid()) is not null
    and (p_days is null or m.finished_at >= now() - make_interval(days => p_days))
  group by e.user_id, p.name
  having sum(e.prize) > 0 or sum(e.kills) > 0
  order by 2 desc, 3 desc
  limit 50;
$$;

create function public.create_match(p_category text, p_title text, p_prize int, p_per_kill int, p_slots int, p_starts_at timestamptz, p_code text default '')
returns bigint language plpgsql security invoker set search_path = '' as $$
declare
  v_id bigint;
  v_code text := nullif(upper(btrim(coalesce(p_code, ''))), '');
begin
  if not private.is_admin() then raise exception 'Admins only'; end if;
  if p_category = 'CLASH SQUAD' and p_slots % 2 <> 0 then raise exception 'Clash Squad needs an even number of slots'; end if;
  if v_code is not null and v_code !~ '^[A-Z0-9]{6,12}$' then raise exception 'Private code must be 6 to 12 letters or digits'; end if;
  if v_code is not null and exists (select 1 from public.match_secrets s where s.code = v_code) then raise exception 'That code is already in use'; end if;
  insert into public.matches (category, title, prize, per_kill, slots, starts_at, is_private)
  values (p_category, upper(btrim(p_title)), p_prize, p_per_kill, p_slots, p_starts_at, v_code is not null)
  returning id into v_id;
  insert into public.match_secrets (match_id, code) values (v_id, v_code);
  return v_id;
end $$;

create function public.publish_result(p_match_id bigint, p_results jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  m public.matches%rowtype;
  r record;
  v_prize bigint;
  v_kills bigint;
begin
  if not private.is_admin() then raise exception 'Admins only'; end if;
  select * into m from public.matches where id = p_match_id for update;
  if not found or m.status <> 'live' then raise exception 'Start the match before publishing results'; end if;
  for r in select * from jsonb_to_recordset(coalesce(p_results, '[]'::jsonb)) as x(entry_id bigint, kills int, prize int) loop
    update public.entries set kills = coalesce(r.kills, 0), prize = coalesce(r.prize, 0)
    where id = r.entry_id and match_id = m.id;
  end loop;
  select coalesce(sum(e.prize), 0), coalesce(sum(e.kills), 0) into v_prize, v_kills from public.entries e where e.match_id = m.id;
  if v_prize > m.prize + m.per_kill * v_kills then raise exception 'Prizes add up to more than this match offers'; end if;
  update public.matches set status = 'done', finished_at = now() where id = m.id;
end $$;

revoke all on schema private from public;
grant usage on schema private to authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_admin(), private.has_entry(bigint) to authenticated;

revoke all on function public.join_match(bigint, text, text, text), public.find_private(text), public.leaderboard(int),
  public.create_match(text, text, int, int, int, timestamptz, text), public.publish_result(bigint, jsonb) from public, anon;
grant execute on function public.join_match(bigint, text, text, text), public.find_private(text), public.leaderboard(int),
  public.create_match(text, text, int, int, int, timestamptz, text), public.publish_result(bigint, jsonb) to authenticated;;

-- confirm_new_emails_automatically
create function private.confirm_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.email is not null and new.email_confirmed_at is null then
    new.email_confirmed_at := now();
  end if;
  return new;
end $$;
revoke all on function private.confirm_email() from public, anon, authenticated;
create trigger confirm_email_on_signup before insert on auth.users
  for each row execute function private.confirm_email();
