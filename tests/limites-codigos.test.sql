-- Teste da migração 46 num Postgres DESCARTÁVEL (nunca no banco da loja).
-- Uso:  psql -v ON_ERROR_STOP=1 -f tests/limites-codigos.test.sql   (num banco vazio, como superusuário)
-- Monta uma cópia mínima das tabelas/funções que a migração mexe, aplica a migração e confere o comportamento.

create role anon nologin; create role authenticated nologin;
create schema app_private;
create sequence public.pedido_codigo_seq;
create table public.clientes (id serial primary key, whatsapp text unique);
create table public.pedidos (id serial primary key, codigo text, cliente_id int references public.clientes(id), status text, endereco text,
  forma_pagamento text, total numeric, criado_em timestamptz default now(), codigo_entrega text, entrega_codigo_ok boolean);
create table public.pedido_eventos (pedido_id int, status text, em timestamptz default now());
create table public.pagamentos (id serial primary key, pedido_id int, status text, valor numeric, pix_copia_cola text, pix_qr text, link_pagamento text,
  expira_em timestamptz, gateway text, criado_em timestamptz default now(), atualizado_em timestamptz);
create table public.tentativas_acesso (id bigint generated always as identity primary key, chave text, criado_em timestamptz default now());
create function app_private.gateway_ativo() returns text language sql as $$ select 'nenhum' $$;
create function app_private.pagamento_teste_criar(int, text) returns void language sql as $$ select $$;
create function public.normalizar_whatsapp(t text) returns text language plpgsql as $$
declare d text := regexp_replace(coalesce(t,''),'\D','','g');
begin if length(d) not between 10 and 13 then raise exception 'whatsapp_invalido'; end if;
  return (case when length(d) <= 11 then '55' else '' end) || d; end $$;
-- versão antiga de cliente_cadastrado (a migração a recria)
create function public.cliente_cadastrado(p_whatsapp text) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.clientes where whatsapp = public.normalizar_whatsapp(p_whatsapp)) $$;
-- as duas versões de criar_pedido_core (só o trecho do código importa)
create function app_private.criar_pedido_core(a int, b int, c int, d int, e int, f int, g int, h int, i int, j int, k int, l int, m int, n int) returns text
language plpgsql as $$ begin return 'TQR-' || lpad(nextval('public.pedido_codigo_seq')::text, 4, '0'); end $$;
create function app_private.criar_pedido_core(a int, b int, c int, d int, e int, f int, g int, h int, i int, j int, k int, l int, m int, n int, o jsonb) returns text
language plpgsql as $$ begin return 'TQR-' || lpad(nextval('public.pedido_codigo_seq')::text, 4, '0'); end $$;
grant usage on schema public to anon;

-- um pedido antigo (código sem sufixo) para provar que continua valendo
insert into public.clientes (whatsapp) values ('5586999990001'), ('5586999990002');
insert into public.pedidos (codigo, cliente_id, status, endereco, forma_pagamento, total, codigo_entrega)
  values ('TQR-0001', 1, 'saiu_entrega', 'Rua A', 'pix', 20, '1234');

\i supabase/migrations/20261122_46_limites_e_codigos_de_pedido.sql

do $t$
declare r jsonb; c text; i int; falhou boolean;
begin
  -- 1) código novo: TQR-NNNN-XXXX, sem caracteres ambíguos, e sufixos variados
  c := app_private.criar_pedido_core(1,1,1,1,1,1,1,1,1,1,1,1,1,1);
  assert c ~ '^TQR-0001-[2-9A-HJKMNP-Z]{4}$', 'formato do código (14 args): ' || c;
  c := app_private.criar_pedido_core(1,1,1,1,1,1,1,1,1,1,1,1,1,1,'[]'::jsonb);
  assert c ~ '^TQR-0002-[2-9A-HJKMNP-Z]{4}$', 'formato do código (15 args): ' || c;
  assert (select count(distinct app_private.sufixo_aleatorio(4)) from generate_series(1,200)) > 150, 'sufixo pouco aleatório';

  -- 2) pedido antigo continua sendo achado; sucesso não conta tentativa
  for i in 1..30 loop
    r := public.acompanhar_pedido('tqr-0001', '(86) 99999-0001');
    assert (r->>'encontrado')::boolean and r->>'codigo_entrega' = '1234', 'pedido antigo deveria ser achado';
  end loop;
  assert (select count(*) from public.tentativas_acesso) = 0, 'sucesso não pode contar';

  -- 3) 10 falhas no mesmo número bloqueiam; outro número ainda passa; formatos diferentes são o mesmo número
  for i in 1..10 loop
    r := public.acompanhar_pedido('TQR-9999', '86999990001');
    assert not (r->>'encontrado')::boolean;
  end loop;
  falhou := false;
  begin perform public.acompanhar_pedido('TQR-9999', '86999990001'); exception when others then falhou := sqlerrm = 'muitas_tentativas'; end;
  assert falhou, 'a 11ª falha no mesmo número deveria dar muitas_tentativas';
  r := public.acompanhar_pedido('TQR-9999', '86999990002');
  assert not (r->>'encontrado')::boolean, 'outro número ainda deve responder normal';
  falhou := false;
  begin perform public.acompanhar_pedido('X', '+55 (86) 99999-0001'); exception when others then falhou := sqlerrm = 'muitas_tentativas'; end;
  assert falhou, '+55 e sem 55 são o mesmo número';

  -- 4) pagamento_publico: limites próprios (prefixo p:), não misturam com os de acompanhar
  for i in 1..10 loop r := public.pagamento_publico('TQR-9999', '86999990002', false); assert not (r->>'disponivel')::boolean; end loop;
  falhou := false;
  begin perform public.pagamento_publico('TQR-9999', '86999990002', false); exception when others then falhou := sqlerrm = 'muitas_tentativas'; end;
  assert falhou, 'pagamento_publico deveria bloquear na 11ª falha';
  r := public.pagamento_publico('TQR-0001', '86999990001', false);
  assert not (r->>'disponivel')::boolean and r->>'gateway' = 'nenhum', 'número que nunca falhou no pagamento passa (gateway nenhum)';

  -- 5) limite por IP (40 em 10 min): números diferentes, mesmo IP
  truncate public.tentativas_acesso;
  perform set_config('request.headers', '{"cf-connecting-ip":"203.0.113.9","x-forwarded-for":"1.1.1.1, 2.2.2.2"}', true);
  assert app_private.ip_cliente() = '203.0.113.9', 'prefere cf-connecting-ip';
  perform set_config('request.headers', '{"x-forwarded-for":"6.6.6.6, 198.51.100.7"}', true);
  assert app_private.ip_cliente() = '198.51.100.7', 'usa o ÚLTIMO x-forwarded-for (o primeiro é falsificável)';
  for i in 1..40 loop perform public.acompanhar_pedido('Z', '8699' || lpad(i::text, 7, '0')); end loop;
  falhou := false;
  begin perform public.acompanhar_pedido('Z', '86990000099'); exception when others then falhou := sqlerrm = 'muitas_tentativas'; end;
  assert falhou, 'o 41º erro do mesmo IP deveria bloquear';
  perform set_config('request.headers', '{"x-forwarded-for":"198.51.100.8"}', true);
  r := public.acompanhar_pedido('Z', '86990000099');
  assert not (r->>'encontrado')::boolean, 'outro IP não é afetado';

  -- 6) bloqueio é temporário: tentativas velhas deixam de contar
  update public.tentativas_acesso set criado_em = now() - interval '2 hours';
  perform set_config('request.headers', '{"x-forwarded-for":"198.51.100.7"}', true);
  r := public.acompanhar_pedido('Z', '86990000098');
  assert not (r->>'encontrado')::boolean, 'depois da janela volta ao normal';

  -- 7) cliente_cadastrado: responde sim/não e limita por IP (30 em 10 min)
  truncate public.tentativas_acesso;
  perform set_config('request.headers', '{"cf-connecting-ip":"203.0.113.50"}', true);
  assert public.cliente_cadastrado('86999990001') is true and public.cliente_cadastrado('86999991111') is false;
  for i in 3..30 loop perform public.cliente_cadastrado('86999990001'); end loop;
  falhou := false;
  begin perform public.cliente_cadastrado('86999990001'); exception when others then falhou := sqlerrm = 'muitas_tentativas'; end;
  assert falhou, 'a 31ª consulta do mesmo IP deveria bloquear';

  -- 8) ajudantes não são executáveis por anon
  assert not has_function_privilege('anon', 'app_private.registrar_tentativa(text)', 'execute'), 'anon não pode registrar tentativas';
  assert not has_function_privilege('anon', 'app_private.novo_codigo_pedido()', 'execute');
  raise notice 'TODOS OS TESTES PASSARAM';
end $t$;

-- 9) o desfazer devolve tudo ao estado antigo
\i supabase/opcional/desfazer_46_limites_e_codigos_de_pedido.sql
do $t$
begin
  assert app_private.criar_pedido_core(1,1,1,1,1,1,1,1,1,1,1,1,1,1) ~ '^TQR-[0-9]{4}$', 'código volta ao formato antigo';
  assert (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'app_private' and p.proname in ('ip_cliente','novo_codigo_pedido','sufixo_aleatorio')) = 0;
  assert (public.acompanhar_pedido('TQR-0001','86999990001')->>'encontrado')::boolean;
  raise notice 'DESFAZER OK';
end $t$;
