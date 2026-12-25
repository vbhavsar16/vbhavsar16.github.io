-- One-time setup for the private backend (Supabase SQL editor: paste, Run).
-- The last result shows a setup key. Use it once on the page to choose the code.
-- Nothing in the tables is reachable directly; the page can only call the functions below.

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create schema if not exists study;
revoke all on schema study from public;

create table if not exists study.settings (
  id int primary key default 1 check (id = 1),
  setup_key text, pin_hash text, name text
);
create table if not exists study.guards (          -- wrong-code counters
  id text primary key, fails int not null default 0, locked_until timestamptz
);
create table if not exists study.sessions (token_hash text primary key, expires_at timestamptz not null);
create table if not exists study.tests (id text primary key, summary jsonb not null, body jsonb not null, created_at timestamptz not null default now());
create table if not exists study.attempts (id text primary key, summary jsonb not null, body jsonb not null, updated_at timestamptz not null default now());

create table if not exists study.recordings (       -- spoken answers, as base64 text
  attempt text not null, key text not null, type text not null, data text not null, created_at timestamptz not null default now(),
  primary key (attempt, key)
);

alter table study.recordings enable row level security;
alter table study.settings enable row level security;
alter table study.guards   enable row level security;
alter table study.sessions enable row level security;
alter table study.tests    enable row level security;
alter table study.attempts enable row level security;

insert into study.settings (id, setup_key) values (1, encode(extensions.gen_random_bytes(8), 'hex')) on conflict do nothing;
insert into study.guards (id) values ('shared'), ('setup') on conflict do nothing;

create or replace function study.hash(t text) returns text language sql immutable set search_path = '' as
$$ select pg_catalog.encode(extensions.digest(t, 'sha256'), 'hex') $$;

create or replace function study.valid_pin(p text) returns text language sql immutable set search_path = '' as
$$ select case when p is null or p !~ '^[0-9]{4}$' then 'bad_pin'
               when p ~ '^(.)\1{3}$' or p in ('1234', '4321', '0123', '1212') then 'weak_pin' end $$;

create or replace function study.open_session() returns text language plpgsql set search_path = '' as $$
declare t text := pg_catalog.encode(extensions.gen_random_bytes(32), 'hex');
begin
  delete from study.sessions where expires_at < now();
  insert into study.sessions values (study.hash(t), now() + interval '12 hours');
  return t;
end $$;

-- Each use extends the session, so a long test day never signs out mid-section.
create or replace function study.authed(t text) returns boolean language plpgsql set search_path = '' as $$
begin
  update study.sessions set expires_at = now() + interval '12 hours' where token_hash = study.hash(coalesce(t, '')) and expires_at > now();
  return found;
end $$;

-- After 5 misses, each further miss locks for 15 minutes, doubling up to a day.
-- Results are returned, never raised: raising would roll the counter back.
create or replace function study.miss(g text, err text) returns jsonb language plpgsql set search_path = '' as $$
declare n int; secs int;
begin
  update study.guards set fails = fails + 1 where id = g returning fails into n;
  if n >= 5 then
    secs := least(86400, 900 * power(2, least(n - 5, 7)))::int;
    update study.guards set locked_until = now() + make_interval(secs => secs) where id = g;
    return jsonb_build_object('ok', false, 'error', 'locked', 'wait', secs);
  end if;
  return jsonb_build_object('ok', false, 'error', err);
end $$;

create or replace function study.wait_for(g text) returns int language plpgsql set search_path = '' as $$
declare u timestamptz;
begin
  select locked_until into u from study.guards where id = g for update;
  return case when u > now() then ceil(extract(epoch from u - now()))::int else 0 end;
end $$;

create or replace function study.new_device() returns text language plpgsql set search_path = '' as $$
declare d text := pg_catalog.encode(extensions.gen_random_bytes(24), 'hex');
begin insert into study.guards (id) values (study.hash(d)); return d; end $$;

create or replace function public.portal_status() returns jsonb language sql security definer set search_path = '' as
$$ select jsonb_build_object('ok', true, 'ready', pin_hash is not null) from study.settings $$;

create or replace function public.portal_setup(p_key text, p_pin text, p_name text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare s study.settings; w int; bad text;
begin
  w := study.wait_for('setup');
  if w > 0 then return jsonb_build_object('ok', false, 'error', 'locked', 'wait', w); end if;
  select * into s from study.settings for update;
  if s.pin_hash is not null then return jsonb_build_object('ok', false, 'error', 'already_set'); end if;
  if s.setup_key is distinct from p_key then return study.miss('setup', 'bad_key'); end if;
  bad := study.valid_pin(p_pin);
  if bad is not null then return jsonb_build_object('ok', false, 'error', bad); end if;
  update study.settings set pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf', 10)), setup_key = null, name = left(p_name, 60) where id = 1;
  return jsonb_build_object('ok', true, 'token', study.open_session(), 'device', study.new_device(), 'name', left(p_name, 60));
end $$;

-- Browsers that signed in before have their own counter, so a stranger's guesses cannot lock them out.
create or replace function public.portal_login(p_pin text, p_device text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare s study.settings; g text := study.hash(coalesce(p_device, '')); w int; known boolean;
begin
  select exists (select 1 from study.guards where id = g) into known;
  if not known then g := 'shared'; end if;
  w := study.wait_for(g);
  if w > 0 then return jsonb_build_object('ok', false, 'error', 'locked', 'wait', w); end if;
  select * into s from study.settings;
  if s.pin_hash is null or extensions.crypt(coalesce(p_pin, ''), s.pin_hash) <> s.pin_hash then return study.miss(g, 'wrong_pin'); end if;
  update study.guards set fails = 0, locked_until = null where id = g;
  return jsonb_build_object('ok', true, 'token', study.open_session(), 'device', case when known then p_device else study.new_device() end, 'name', s.name);
end $$;

create or replace function public.portal_whoami(p_token text) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not study.authed(p_token) then return '{"ok":false,"error":"signed_out"}'; end if;
  return (select jsonb_build_object('ok', true, 'name', name) from study.settings);
end $$;

create or replace function public.portal_logout(p_token text) returns jsonb language plpgsql security definer set search_path = '' as $$
begin delete from study.sessions where token_hash = study.hash(coalesce(p_token, '')); return '{"ok":true}'; end $$;

create or replace function public.portal_change_pin(p_token text, p_old text, p_new text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare s study.settings; w int; bad text;
begin
  if not study.authed(p_token) then return '{"ok":false,"error":"signed_out"}'; end if;
  w := study.wait_for('setup');
  if w > 0 then return jsonb_build_object('ok', false, 'error', 'locked', 'wait', w); end if;
  select * into s from study.settings for update;
  if extensions.crypt(coalesce(p_old, ''), s.pin_hash) <> s.pin_hash then return study.miss('setup', 'wrong_pin'); end if;
  bad := study.valid_pin(p_new);
  if bad is not null then return jsonb_build_object('ok', false, 'error', bad); end if;
  update study.settings set pin_hash = extensions.crypt(p_new, extensions.gen_salt('bf', 10)) where id = 1;
  update study.guards set fails = 0, locked_until = null where id = 'setup';
  delete from study.sessions where token_hash <> study.hash(p_token);
  return '{"ok":true}';
end $$;

create or replace function public.portal_tests(p_token text) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not study.authed(p_token) then return '{"ok":false,"error":"signed_out"}'; end if;
  return jsonb_build_object('ok', true, 'tests', (select coalesce(jsonb_agg(summary order by created_at), '[]') from study.tests));
end $$;

create or replace function public.portal_test(p_token text, p_id text) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not study.authed(p_token) then return '{"ok":false,"error":"signed_out"}'; end if;
  return coalesce((select jsonb_build_object('ok', true, 'test', body) from study.tests where id = p_id), '{"ok":false,"error":"not_found"}');
end $$;

create or replace function public.portal_import_test(p_token text, p_test jsonb, p_summary jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not study.authed(p_token) then return '{"ok":false,"error":"signed_out"}'; end if;
  if p_test->>'id' is null or not (coalesce(jsonb_typeof(p_test->'sections') = 'array', false) or coalesce(jsonb_typeof(p_test->'modules') = 'object', false)) then return '{"ok":false,"error":"bad_test"}'; end if;
  -- Attempts are graded against the stored test, so one that has been started never changes.
  if exists (select 1 from study.attempts where body->>'testId' = p_test->>'id') then return '{"ok":false,"error":"test_in_use"}'; end if;
  insert into study.tests (id, summary, body) values (p_test->>'id', p_summary, p_test)
    on conflict (id) do update set summary = excluded.summary, body = excluded.body;
  return '{"ok":true}';
end $$;

create or replace function public.portal_attempts(p_token text) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not study.authed(p_token) then return '{"ok":false,"error":"signed_out"}'; end if;
  return jsonb_build_object('ok', true, 'attempts', (select coalesce(jsonb_agg(summary order by updated_at desc), '[]') from study.attempts));
end $$;

create or replace function public.portal_attempt(p_token text, p_id text) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not study.authed(p_token) then return '{"ok":false,"error":"signed_out"}'; end if;
  return coalesce((select jsonb_build_object('ok', true, 'attempt', body) from study.attempts where id = p_id), '{"ok":true,"attempt":null}');
end $$;

create or replace function public.portal_save_attempt(p_token text, p_attempt jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not study.authed(p_token) then return '{"ok":false,"error":"signed_out"}'; end if;
  insert into study.attempts (id, summary, body, updated_at) values (p_attempt->>'id', p_attempt - 'answers' - 'marks', p_attempt, now())
    on conflict (id) do update set summary = excluded.summary, body = excluded.body, updated_at = now()
    where excluded.body->>'updatedAt' >= study.attempts.body->>'updatedAt';  -- ignore a late, older save
  return '{"ok":true}';
end $$;

create or replace function public.portal_save_recording(p_token text, p_attempt text, p_key text, p_type text, p_data text) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not study.authed(p_token) then return '{"ok":false,"error":"signed_out"}'; end if;
  if p_type !~ '^audio/[a-z0-9]+$' or length(p_data) > 8000000 then return '{"ok":false,"error":"bad_recording"}'; end if;
  insert into study.recordings (attempt, key, type, data) values (p_attempt, p_key, p_type, p_data)
    on conflict (attempt, key) do update set type = excluded.type, data = excluded.data, created_at = now();
  return '{"ok":true}';
end $$;

create or replace function public.portal_recording(p_token text, p_attempt text, p_key text) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not study.authed(p_token) then return '{"ok":false,"error":"signed_out"}'; end if;
  return coalesce((select jsonb_build_object('ok', true, 'type', type, 'data', data) from study.recordings where attempt = p_attempt and key = p_key), '{"ok":true}');
end $$;

revoke execute on all functions in schema study from public;
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'portal\_%' loop
    execute format('revoke execute on function %s from public', f);
    execute format('grant execute on function %s to anon', f);
  end loop;
end $$;

select coalesce(setup_key, 'The code is already set') as setup_key from study.settings;
