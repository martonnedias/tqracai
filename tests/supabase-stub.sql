-- Peças mínimas do Supabase para montar um banco DESCARTÁVEL de teste (nunca use na loja).
-- Usado por tests/revisao-seguranca.sh: roles, schemas auth/storage/vault/cron, auth.uid()/auth.jwt() lendo request.jwt.claims,
-- auth.mfa_factors e os privilégios padrão que o Supabase dá ao anon/authenticated em tabelas e funções novas.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  end if;
end $$;
create schema extensions; create schema auth; create schema storage; create schema vault; create schema cron;
create table auth.users (id uuid primary key default gen_random_uuid(), email text);
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
create type auth.factor_status as enum ('unverified', 'verified');
create table auth.mfa_factors (id uuid primary key default gen_random_uuid(), user_id uuid not null, status auth.factor_status not null default 'unverified');
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text, owner uuid);
alter table storage.objects enable row level security;
create table vault.secrets (id uuid primary key default gen_random_uuid(), name text, secret text);
create view vault.decrypted_secrets as select id, name, secret as decrypted_secret from vault.secrets;
create function vault.create_secret(a text, b text, c text) returns uuid language sql as $$ select gen_random_uuid() $$;
create function vault.update_secret(a uuid, b text) returns void language sql as $$ select $$;
create table cron.job (jobname text primary key, schedule text, command text);
create function cron.schedule(n text, s text, c text) returns bigint language sql as
  $$ insert into cron.job values (n, s, c) on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning 1::bigint $$;
create type extensions.http_header as (field text, value text);
create type extensions.http_response as (status int, content_type text, headers extensions.http_header[], content text);
create function extensions.http_get(text) returns extensions.http_response language sql as $$ select null::extensions.http_response $$;
create function extensions.http(text) returns extensions.http_response language sql as $$ select null::extensions.http_response $$;
grant usage on schema public, auth, extensions to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
