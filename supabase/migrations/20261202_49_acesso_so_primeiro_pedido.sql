-- Migração 49 · fecha o acesso à conta de outra pessoa pelo número de WhatsApp.
--
-- O PROBLEMA (migração 33): quem fazia um pedido digitando o WhatsApp de um cliente ganhava, na hora, 180 dias de acesso à conta dele
-- (endereços salvos, pontos, pedidos), sem provar que o número era seu. Bastava saber o número.
--
-- O QUE MUDA:
--  1) registrar_aparelho só libera o acesso quando é o PRIMEIRO pedido daquele número (ainda não há conta com histórico para ver).
--     Número que já tem pedido antigo: o pedido é gravado normalmente, mas não abre a conta nem devolve código de acesso.
--  2) O acesso de aparelho passa de 180 para 30 dias.
--  3) entrar_com_codigo só aceita o código de um pedido que liberou acesso (coluna nova acesso_liberado). Antes, o código de QUALQUER
--     pedido feito com o número servia, inclusive um pedido feito por um desconhecido.
--  Pedidos que já existem continuam valendo como antes (acesso_liberado = true para eles).
--
-- LIMITE que continua: sem confirmar o número (código por WhatsApp/SMS) não dá para impedir que alguém faça o PRIMEIRO pedido com o
-- número de outra pessoa. Para fechar de vez, o próximo passo é confirmar o número com um código antes de abrir a conta.
--
-- Precisa da migração 48 aplicada antes (usa a entrar_com_codigo dela). Para DESFAZER: supabase/opcional/desfazer_49_acesso_so_primeiro_pedido.sql.
-- Pode rodar mais de uma vez.

do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'pedidos' and column_name = 'acesso_liberado') then
    alter table public.pedidos add column acesso_liberado boolean not null default false;
    update public.pedidos set acesso_liberado = true;       -- o que já existia continua valendo como antes
  end if;
end $$;

create or replace function public.registrar_aparelho(p_codigo text, p_whatsapp text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare ped public.pedidos; w text := public.normalizar_whatsapp(p_whatsapp); k text := 'r:' || public.normalizar_whatsapp(p_whatsapp); tok text;
begin
  if (select count(*) from public.tentativas_acesso where chave = k and criado_em > now() - interval '10 minutes') >= 20 then
    return jsonb_build_object('ok', false);
  end if;
  select p.* into ped from public.pedidos p join public.clientes c on c.id = p.cliente_id
   where p.codigo = upper(trim(coalesce(p_codigo, ''))) and c.whatsapp = w and p.origem = 'site'
     and not p.acesso_entregue and p.criado_em > now() - interval '5 minutes'
   for update of p;
  if not found then
    insert into public.tentativas_acesso (chave) values (k);
    return jsonb_build_object('ok', false);
  end if;
  update public.pedidos set acesso_entregue = true where id = ped.id;
  -- número que já tem pedido anterior: sem prova de que quem pediu é o dono, não abre a conta (nem mostra o código de acesso)
  if exists (select 1 from public.pedidos o where o.cliente_id = ped.cliente_id and o.id <> ped.id) then
    return jsonb_build_object('ok', false);
  end if;
  update public.pedidos set acesso_liberado = true where id = ped.id;
  tok := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.sessoes_cliente (token_hash, cliente_id, expira_em)
  values (encode(sha256(convert_to(tok, 'UTF8')), 'hex'), ped.cliente_id, now() + interval '30 days');
  return jsonb_build_object('ok', true, 'token', tok, 'acesso', ped.codigo || '-' || ped.chave_acesso);
end $$;

create or replace function public.entrar_com_codigo(p_whatsapp text, p_acesso text) returns text
language plpgsql security definer set search_path = '' as $$
declare w text := public.normalizar_whatsapp(p_whatsapp); k text := 'e:' || public.normalizar_whatsapp(p_whatsapp);
        a text := upper(regexp_replace(coalesce(p_acesso, ''), '[^A-Za-z0-9]', '', 'g')); cid uuid; tok text;
begin
  if (select count(*) from public.tentativas_acesso where chave = k and criado_em > now() - interval '30 minutes') >= 5
     or (select count(*) from public.tentativas_acesso where chave like 'e:%' and criado_em > now() - interval '10 minutes') >= 300 then
    raise exception 'muitas_tentativas' using errcode = 'P0001';
  end if;
  select c.id into cid from public.pedidos p join public.clientes c on c.id = p.cliente_id
   where c.whatsapp = w and p.origem = 'site' and p.acesso_liberado and replace(p.codigo, '-', '') || p.chave_acesso = a limit 1;
  if cid is null then
    insert into public.tentativas_acesso (chave) values (k);     -- sem exceção: ela desfaria a contagem
    return null;
  end if;
  tok := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.sessoes_cliente (token_hash, cliente_id, expira_em)
  values (encode(sha256(convert_to(tok, 'UTF8')), 'hex'), cid, now() + interval '90 days');
  return tok;
end $$;

-- create or replace mantém as permissões, mas reafirma (anon só executa; ninguém mais)
revoke all on function public.registrar_aparelho(text, text), public.entrar_com_codigo(text, text) from public, anon, authenticated;
grant execute on function public.registrar_aparelho(text, text), public.entrar_com_codigo(text, text) to anon, authenticated;
