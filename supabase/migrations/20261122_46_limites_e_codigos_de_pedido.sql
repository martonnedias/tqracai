-- Segurança (item 3 da revisão): consultas públicas sem limite e códigos de pedido previsíveis.
-- (a) acompanhar_pedido, pagamento_publico e cliente_cadastrado passam a limitar tentativas (tabela tentativas_acesso, a mesma de entrar_com_codigo).
--     * acompanhar_pedido e pagamento_publico: contam só as tentativas que FALHAM (pedido não encontrado). Por número: 10 em 30 min. Por IP: 40 em 10 min. Total: 400 em 10 min.
--       Quem consulta um pedido que existe (acompanhar ou conferir o Pix) nunca é contado.
--     * cliente_cadastrado: conta toda chamada (ela só diz "sim" ou "não" para um número). Por IP: 30 em 10 min. Total: 600 em 10 min.
--     Ao passar do limite as funções respondem o erro 'muitas_tentativas'.
-- (b) Pedidos NOVOS ganham sufixo aleatório: TQR-0038-K7M2 (4 caracteres de um conjunto de 31, gerados por gen_random_uuid). Pedidos antigos continuam como estão.
-- Para DESFAZER: rode supabase/opcional/desfazer_46_limites_e_codigos_de_pedido.sql.
-- Obs.: a tabela tentativas_acesso só cresce; uma limpeza periódica (ex.: pg_cron apagando linhas com mais de 2 dias) fica como melhoria futura.

-- ===== ajudantes (só o banco usa; ninguém de fora executa) =====
-- IP de quem chamou. O proxy do Supabase manda cf-connecting-ip (não dá para falsificar); sem ele, vale o ÚLTIMO item de x-forwarded-for.
create function app_private.ip_cliente() returns text
language sql stable set search_path = '' as $$
  select coalesce(
    nullif(btrim(nullif(current_setting('request.headers', true), '')::json ->> 'cf-connecting-ip'), ''),
    nullif(btrim((string_to_array(nullif(current_setting('request.headers', true), '')::json ->> 'x-forwarded-for', ','))[
      array_length(string_to_array(nullif(current_setting('request.headers', true), '')::json ->> 'x-forwarded-for', ','), 1)]), ''),
    'sem-ip')
$$;

create function app_private.tentativas_excedidas(p_chave text, p_max int, p_janela interval) returns boolean
language sql stable security definer set search_path = '' as $$
  select count(*) >= p_max from public.tentativas_acesso where chave = p_chave and criado_em > now() - p_janela
$$;

create function app_private.registrar_tentativa(p_chave text) returns void
language sql volatile security definer set search_path = '' as $$
  insert into public.tentativas_acesso (chave) values (left(p_chave, 80))
$$;

-- n caracteres aleatórios do alfabeto sem 0, O, 1, I e L, com gen_random_uuid (aleatório de verdade)
create function app_private.sufixo_aleatorio(p_n int) returns text
language sql volatile set search_path = '' as $$
  select string_agg(substr('23456789ABCDEFGHJKMNPQRSTUVWXYZ', 1 + (get_byte(decode(replace(gen_random_uuid()::text, '-', ''), 'hex'), 0) % 31), 1), '')
    from generate_series(1, p_n)
$$;

create function app_private.novo_codigo_pedido() returns text
language sql volatile set search_path = '' as $$
  select 'TQR-' || lpad(nextval('public.pedido_codigo_seq')::text, 4, '0') || '-' || app_private.sufixo_aleatorio(4)
$$;
revoke all on function app_private.ip_cliente(), app_private.tentativas_excedidas(text, int, interval),
  app_private.registrar_tentativa(text), app_private.sufixo_aleatorio(int), app_private.novo_codigo_pedido() from public, anon, authenticated;

-- ===== (b) código do pedido: troca só o trecho que monta o código, nas duas versões de criar_pedido_core =====
do $m$
declare f record; def text; velho constant text := $v$'TQR-' || lpad(nextval('public.pedido_codigo_seq')::text, 4, '0')$v$;
begin
  for f in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'app_private' and p.proname = 'criar_pedido_core' loop
    def := pg_get_functiondef(f.oid);
    if position(velho in def) = 0 then raise exception 'trecho do código do pedido não encontrado'; end if;
    execute replace(def, velho, 'app_private.novo_codigo_pedido()');
  end loop;
end $m$;

-- ===== (a) acompanhar_pedido =====
create or replace function public.acompanhar_pedido(p_codigo text, p_whatsapp text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare ped public.pedidos; dg text := regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g'); kf text; ki text := 'a:i:' || app_private.ip_cliente();
begin
  dg := (case when length(dg) <= 11 then '55' else '' end) || dg;
  kf := 'a:f:' || left(dg, 15);
  if app_private.tentativas_excedidas(kf, 10, interval '30 minutes') or app_private.tentativas_excedidas(ki, 40, interval '10 minutes')
     or app_private.tentativas_excedidas('a:g', 400, interval '10 minutes') then
    raise exception 'muitas_tentativas' using errcode = 'P0001';
  end if;
  select p.* into ped from public.pedidos p join public.clientes c on c.id = p.cliente_id
   where p.codigo = upper(trim(coalesce(p_codigo, ''))) and c.whatsapp = dg;
  if not found then
    perform app_private.registrar_tentativa(kf); perform app_private.registrar_tentativa(ki); perform app_private.registrar_tentativa('a:g');
    return jsonb_build_object('encontrado', false);
  end if;
  return jsonb_build_object(
    'encontrado', true, 'codigo', ped.codigo, 'status', ped.status,
    'retirada', nullif(btrim(coalesce(ped.endereco, '')), '') is null,
    'forma_pagamento', ped.forma_pagamento, 'total', ped.total, 'criado_em', ped.criado_em,
    'codigo_entrega', case when ped.status = 'saiu_entrega' then ped.codigo_entrega end,
    'codigo_conferido', ped.entrega_codigo_ok,
    'eventos', coalesce((select jsonb_agg(jsonb_build_object('status', e.status, 'em', e.em) order by e.em) from public.pedido_eventos e where e.pedido_id = ped.id), '[]'::jsonb));
end $$;

-- ===== (a) pagamento_publico =====
create or replace function public.pagamento_publico(p_codigo text, p_whatsapp text, p_criar boolean default true) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare ped public.pedidos; pg public.pagamentos; gw text := app_private.gateway_ativo();
  dg text := regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g'); kf text; ki text := 'p:i:' || app_private.ip_cliente();
begin
  dg := (case when length(dg) <= 11 then '55' else '' end) || dg;
  kf := 'p:f:' || left(dg, 15);
  if app_private.tentativas_excedidas(kf, 10, interval '30 minutes') or app_private.tentativas_excedidas(ki, 40, interval '10 minutes')
     or app_private.tentativas_excedidas('p:g', 400, interval '10 minutes') then
    raise exception 'muitas_tentativas' using errcode = 'P0001';
  end if;
  select p.* into ped from public.pedidos p join public.clientes c on c.id = p.cliente_id
   where p.codigo = upper(trim(coalesce(p_codigo, ''))) and c.whatsapp = dg;
  if not found then
    perform app_private.registrar_tentativa(kf); perform app_private.registrar_tentativa(ki); perform app_private.registrar_tentativa('p:g');
    return jsonb_build_object('disponivel', false);
  end if;
  if gw = 'nenhum' then return jsonb_build_object('disponivel', false, 'gateway', gw); end if;
  if gw = 'teste' and p_criar and ped.status = 'pendente' and ped.forma_pagamento = 'pix' then
    perform app_private.pagamento_teste_criar(ped.id, 'pix');
  end if;
  select * into pg from public.pagamentos where pedido_id = ped.id order by criado_em desc limit 1;
  if not found then return jsonb_build_object('disponivel', gw <> 'teste', 'gateway', gw, 'pedido_status', ped.status); end if;
  if pg.status = 'pendente' and pg.expira_em < now() then
    update public.pagamentos set status = 'expirado', atualizado_em = now() where id = pg.id; pg.status := 'expirado';
  end if;
  return jsonb_build_object('disponivel', true, 'gateway', gw, 'status', pg.status, 'pedido_status', ped.status, 'valor', pg.valor,
    'pix_copia_cola', pg.pix_copia_cola, 'pix_qr', pg.pix_qr, 'link', pg.link_pagamento, 'expira_em', pg.expira_em, 'teste', pg.gateway = 'teste');
end $$;

-- ===== (a) cliente_cadastrado (agora volátil: registra cada consulta) =====
create or replace function public.cliente_cadastrado(p_whatsapp text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare ki text := 'c:i:' || app_private.ip_cliente();
begin
  if app_private.tentativas_excedidas(ki, 30, interval '10 minutes') or app_private.tentativas_excedidas('c:g', 600, interval '10 minutes') then
    raise exception 'muitas_tentativas' using errcode = 'P0001';
  end if;
  perform app_private.registrar_tentativa(ki); perform app_private.registrar_tentativa('c:g');
  return exists (select 1 from public.clientes where whatsapp = public.normalizar_whatsapp(p_whatsapp));
end $$;
