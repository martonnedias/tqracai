-- Teste da migração 47 (revisão do banco) num Postgres DESCARTÁVEL (nunca no banco da loja).
-- Uso:  psql -X -f tests/revisao-banco.test.sql   (num banco vazio, como superusuário)
-- Monta o banco "de verdade" aplicando as migrações 01 a 46 (com pedaços do Supabase simulados), depois aplica a 47 e confere o efeito.
-- A migração 37 (licença) precisa de extensões que não existem num Postgres comum; os erros dela são esperados e ignorados.

\set ON_ERROR_STOP off
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create schema storage; create schema extensions; create schema cron;
create table auth.users(id uuid primary key default gen_random_uuid(), email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(id uuid default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
create type extensions.http_header as (field text, value text);
create type extensions.http_request as (method text, uri text, headers extensions.http_header[], content_type text, content text);
create type extensions.http_response as (status int, content_type text, headers extensions.http_header[], content text);
create function extensions.http_header(text,text) returns extensions.http_header language sql as $$ select row($1,$2)::extensions.http_header $$;
create function extensions.http_set_curlopt(text,text) returns boolean language sql as $$ select true $$;
create function extensions.http(extensions.http_request) returns extensions.http_response language sql as $$ select null::extensions.http_response $$;
create function cron.schedule(text,text,text) returns bigint language sql as $$ select 1::bigint $$;
create function cron.unschedule(text) returns boolean language sql as $$ select true $$;
-- o Supabase dá estes privilégios padrão; a migração 01 só tira do anon o que existia naquela hora
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;

\i supabase/migrations/20261010_01_schema_fase1.sql
\i supabase/migrations/20261010_02_funcoes_fase1.sql
\i supabase/migrations/20261011_03_obter_precos.sql
\i supabase/migrations/20261012_04_fundacao_painel.sql
\i supabase/migrations/20261013_05_produtos_promocoes_motor.sql
\i supabase/migrations/20261014_06_verificacao_enderecos.sql
\i supabase/migrations/20261015_07_pontos_financeiro.sql
\i supabase/migrations/20261016_08_config_publica_pontos.sql
\i supabase/migrations/20261017_09_dados_ficticios.sql
\i supabase/migrations/20261017_10_clientes_pedidos_ficticios.sql
\i supabase/migrations/20261018_11_cliente_nascimento_resgate.sql
\i supabase/migrations/20261019_12_custos_estoque.sql
\i supabase/migrations/20261020_13_custos_ficticios.sql
\i supabase/migrations/20261021_14_visoes_seguras.sql
\i supabase/migrations/20261022_15_personalizacao.sql
\i supabase/migrations/20261023_16_personalizacao_ficticia.sql
\i supabase/migrations/20261024_17_crm.sql
\i supabase/migrations/20261025_18_impressao.sql
\i supabase/migrations/20261026_19_pagamentos.sql
\i supabase/migrations/20261027_20_nota_fiscal.sql
\i supabase/migrations/20261028_21_relatorios.sql
\i supabase/migrations/20261029_22_modulos_planos.sql
\i supabase/migrations/20261030_23_marca_painel.sql
\i supabase/migrations/20261031_24_cancelar_pedido.sql
\i supabase/migrations/20261101_25_prova_social.sql
\i supabase/migrations/20261102_26_novidades.sql
\i supabase/migrations/20261103_27_acompanhar_pedido.sql
\i supabase/migrations/20261104_28_codigo_entrega.sql
\i supabase/migrations/20261105_29_pix_com_valor.sql
\i supabase/migrations/20261106_30_pix_publico.sql
\i supabase/migrations/20261107_31_whatsapp_55.sql
\i supabase/migrations/20261108_32_confirmar_pagamento.sql
\i supabase/migrations/20261109_33_aparelho_reconhecido.sql
\i supabase/migrations/20261110_34_cardapio_configuravel.sql
\i supabase/migrations/20261111_35_modo_cardapio.sql
\i supabase/migrations/20261112_36_marca_site.sql
\i supabase/migrations/20261113_37_licenca.sql
\i supabase/migrations/20261114_38_upsell_exclusoes.sql
\i supabase/migrations/20261115_39_sabores.sql
\i supabase/migrations/20261116_40_estoque_pronto.sql
\i supabase/migrations/20261117_41_venda_balcao.sql
\i supabase/migrations/20261118_42_familia_sabores.sql
\i supabase/migrations/20261119_43_sugestao_fora_do_site.sql
\i supabase/migrations/20261120_44_popup_site.sql
\i supabase/migrations/20261121_45_desligar_funcoes_antigas_de_pedido.sql
\i supabase/migrations/20261122_46_limites_e_codigos_de_pedido.sql

\set ON_ERROR_STOP on

-- ajudante do teste: chaves estrangeiras SEM índice
create function pg_temp.fk_sem_indice() returns bigint language sql as $$
  select count(*) from pg_constraint c where c.contype = 'f' and c.connamespace = 'public'::regnamespace
   and not exists (select 1 from pg_index i where i.indrelid = c.conrelid and (i.indkey::int2[])[0:array_length(c.conkey,1)-1] = c.conkey) $$;
create function pg_temp.anon_com_tabela() returns bigint language sql as $$
  select count(*) from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','p','v')
   and (has_table_privilege('anon', c.oid, 'select,insert,update,delete')) $$;

-- ===== ANTES: prova de que o problema existe =====
do $t$ begin
  assert pg_temp.fk_sem_indice() = 18, 'antes: esperava 18 FKs sem índice, achei ' || pg_temp.fk_sem_indice();
  assert pg_temp.anon_com_tabela() >= 12, 'antes: anon deveria ter permissão em tabelas';
  assert has_table_privilege('anon', 'public.popup_site', 'insert'), 'antes: anon tinha insert em popup_site';
  assert has_table_privilege('authenticated', 'public.pedidos', 'truncate'), 'antes: authenticated tinha truncate';
  assert has_function_privilege('anon', 'app_private.criar_pedido_core(text,jsonb,text,date,text,boolean,text,text,text,uuid,text,text,text,text,jsonb)', 'execute'), 'antes: anon executava função interna';
  raise notice 'ANTES OK (problemas confirmados)';
end $t$;

-- dados para o teste de limites
insert into public.clientes (whatsapp, nome, email) values ('5586999990001', 'Cliente Teste', 'a@b.co');

\i supabase/migrations/20261201_47_revisao_banco.sql
-- rodar de novo não pode dar erro (idempotente)
\i supabase/migrations/20261201_47_revisao_banco.sql

-- ===== DEPOIS =====
do $t$
declare falhou boolean;
begin
  -- a) anon: nenhuma tabela, nenhuma sequência; funções públicas do site continuam executáveis
  assert pg_temp.anon_com_tabela() = 0, 'anon ainda tem permissão em tabela';
  assert not exists (select 1 from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'S'
                      and case when c.relkind = 'S' then has_sequence_privilege('anon', c.oid, 'usage,select,update') end), 'anon ainda tem sequência';
  assert has_function_privilege('anon', 'public.obter_vitrine()', 'execute'), 'site perdeu obter_vitrine';
  assert has_function_privilege('anon', 'public.acompanhar_pedido(text,text)', 'execute'), 'site perdeu acompanhar_pedido';
  assert has_function_privilege('anon', 'public.registrar_popup_evento(integer,text)', 'execute'), 'site perdeu registrar_popup_evento';
  -- tabela criada DEPOIS também nasce fechada para o anon
  create table public.zz_futura (id int);
  assert not has_table_privilege('anon', 'public.zz_futura', 'select'), 'tabela futura nasceu aberta para anon';
  assert has_table_privilege('authenticated', 'public.zz_futura', 'select,insert,update,delete'), 'tabela futura: authenticated perdeu o básico';
  assert not has_table_privilege('authenticated', 'public.zz_futura', 'truncate'), 'tabela futura: authenticated com truncate';
  drop table public.zz_futura;

  -- b) authenticated: o básico continua, truncate/references/trigger saíram
  assert has_table_privilege('authenticated', 'public.pedidos', 'select,insert,update,delete'), 'authenticated perdeu o básico em pedidos';
  assert has_table_privilege('authenticated', 'public.produtos', 'select,insert,update,delete'), 'authenticated perdeu o básico em produtos';
  assert not has_table_privilege('authenticated', 'public.pedidos', 'truncate'), 'authenticated ainda tem truncate';
  assert not has_table_privilege('authenticated', 'public.pedidos', 'references'), 'authenticated ainda tem references';
  assert not has_table_privilege('authenticated', 'public.pedidos', 'trigger'), 'authenticated ainda tem trigger';
  -- service_role (funções de borda) não foi tocado
  assert has_table_privilege('service_role', 'public.pedidos', 'select,insert,update,delete'), 'service_role mexido';

  -- c) funções internas fechadas; funções públicas do painel intactas
  assert not exists (select 1 from pg_proc p where p.pronamespace = 'app_private'::regnamespace
                      and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))),
         'ainda há função interna executável';
  assert has_function_privilege('authenticated', 'public.minhas_permissoes()', 'execute'), 'painel perdeu minhas_permissoes';

  -- d) e) índices
  assert pg_temp.fk_sem_indice() = 0, 'ainda há FK sem índice: ' || pg_temp.fk_sem_indice();
  assert exists (select 1 from pg_indexes where indexname = 'tentativas_acesso_criado_idx'), 'falta índice por data em tentativas_acesso';

  -- f) limites de tamanho: linha normal passa, linha enorme não
  assert (select count(*) from pg_constraint where conname in ('clientes_nome_tamanho','clientes_email_tamanho','pedidos_endereco_tamanho',
          'pedidos_bairro_tamanho','pedidos_observacao_tamanho','pedidos_cupom_tamanho')) = 6, 'faltam limites de tamanho';
  falhou := false;
  begin insert into public.clientes (whatsapp, nome) values ('5586999990002', repeat('a', 121)); exception when check_violation then falhou := true; end;
  assert falhou, 'nome gigante deveria ser recusado';
  falhou := false;
  begin insert into public.clientes (whatsapp, nome, email) values ('5586999990003', 'Fulano', repeat('a', 250) || '@b.co'); exception when check_violation then falhou := true; end;
  assert falhou, 'e-mail gigante deveria ser recusado';
  insert into public.clientes (whatsapp, nome, email) values ('5586999990004', repeat('a', 120), 'ok@b.co');   -- no limite: passa
  falhou := false;
  begin
    insert into public.pedidos (codigo, cliente_id, total, forma_pagamento, endereco, bairro, observacao)
      select 'T-1', id, 10, 'pix', repeat('x', 601), 'Centro', 'ok' from public.clientes where whatsapp = '5586999990001';
  exception when check_violation then falhou := true; end;
  assert falhou, 'endereço gigante deveria ser recusado';
  falhou := false;
  begin
    insert into public.pedidos (codigo, cliente_id, total, forma_pagamento, endereco, bairro, observacao)
      select 'T-2', id, 10, 'pix', 'Rua A', 'Centro', repeat('o', 1001) from public.clientes where whatsapp = '5586999990001';
  exception when check_violation then falhou := true; end;
  assert falhou, 'observação gigante deveria ser recusada';
  raise notice 'DEPOIS OK';
end $t$;

-- ===== o desfazer devolve o estado antigo =====
\i supabase/opcional/desfazer_47_revisao_banco.sql
do $t$ begin
  assert pg_temp.anon_com_tabela() >= 12, 'desfazer: anon deveria recuperar permissão';
  assert has_table_privilege('authenticated', 'public.pedidos', 'truncate'), 'desfazer: truncate de volta';
  assert pg_temp.fk_sem_indice() = 18, 'desfazer: índices deveriam ter saído';
  assert not exists (select 1 from pg_constraint where conname like '%\_tamanho'), 'desfazer: limites deveriam ter saído';
  assert has_function_privilege('anon', 'app_private.criar_pedido_core(text,jsonb,text,date,text,boolean,text,text,text,uuid,text,text,text,text,jsonb)', 'execute'), 'desfazer: função interna';
  insert into public.clientes (whatsapp, nome) values ('5586999990005', repeat('b', 200));   -- agora existe um nome gigante
  raise notice 'DESFAZER OK';
end $t$;
-- ===== reaplicar: o limite é pulado (sem erro) quando já existe linha grande =====
\i supabase/migrations/20261201_47_revisao_banco.sql
do $t$ begin
  assert not exists (select 1 from pg_constraint where conname = 'clientes_nome_tamanho'), 'limite de nome deveria ter sido pulado (há linha grande)';
  assert exists (select 1 from pg_constraint where conname = 'clientes_email_tamanho'), 'os outros limites continuam sendo criados';
  assert pg_temp.fk_sem_indice() = 0 and pg_temp.anon_com_tabela() = 0, 'reaplicar 47 deveria fechar tudo de novo';
  raise notice 'REAPLICAR OK';
end $t$;

-- ===== limpeza opcional da tentativas_acesso =====
\i supabase/opcional/limpar_tentativas_acesso.sql
do $t$ begin
  insert into public.tentativas_acesso (chave, criado_em) values ('velha', now() - interval '3 days'), ('nova', now() - interval '1 hour');
  perform app_private.limpar_tentativas();
  assert (select count(*) from public.tentativas_acesso where chave = 'velha') = 0, 'limpeza não apagou a tentativa velha';
  assert (select count(*) from public.tentativas_acesso where chave = 'nova') = 1, 'limpeza apagou a tentativa recente';
  assert not has_function_privilege('anon', 'app_private.limpar_tentativas()', 'execute');
  raise notice 'LIMPEZA OK';
  raise notice 'TODOS OS TESTES PASSARAM';
end $t$;
