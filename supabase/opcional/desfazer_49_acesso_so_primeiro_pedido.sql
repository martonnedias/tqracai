-- Desfaz a migração 49 (20261202_49_acesso_so_primeiro_pedido.sql). Só use se algo do site parar por causa dela.
-- Atenção: isto REABRE a brecha: quem fizer um pedido com o WhatsApp de um cliente volta a ganhar acesso à conta dele (180 dias).
-- Devolve registrar_aparelho como na migração 33 e entrar_com_codigo como na migração 48, e tira a coluna acesso_liberado.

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
  tok := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.sessoes_cliente (token_hash, cliente_id, expira_em)
  values (encode(sha256(convert_to(tok, 'UTF8')), 'hex'), ped.cliente_id, now() + interval '180 days');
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
   where c.whatsapp = w and p.origem = 'site' and replace(p.codigo, '-', '') || p.chave_acesso = a limit 1;
  if cid is null then
    insert into public.tentativas_acesso (chave) values (k);
    return null;
  end if;
  tok := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.sessoes_cliente (token_hash, cliente_id, expira_em)
  values (encode(sha256(convert_to(tok, 'UTF8')), 'hex'), cid, now() + interval '90 days');
  return tok;
end $$;

alter table public.pedidos drop column if exists acesso_liberado;
revoke all on function public.registrar_aparelho(text, text), public.entrar_com_codigo(text, text) from public, anon, authenticated;
grant execute on function public.registrar_aparelho(text, text), public.entrar_com_codigo(text, text) to anon, authenticated;
