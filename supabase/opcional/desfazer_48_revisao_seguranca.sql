-- Desfaz a migração 48 (20261201_48_revisao_seguranca.sql). Só use se algo do site ou do painel parar por causa dela.
-- Atenção: isto REABRE as brechas que a 48 fechou (anon com privilégio de escrita em 12 tabelas, etc.).

-- 8. limpeza diária
do $$ begin
  if to_regnamespace('cron') is not null then perform cron.unschedule('limpar_acessos'); end if;
exception when others then null;
end $$;

-- 7. entrar_com_codigo como na migração 33
create or replace function public.entrar_com_codigo(p_whatsapp text, p_acesso text) returns text
language plpgsql security definer set search_path = '' as $$
declare w text := public.normalizar_whatsapp(p_whatsapp); k text := 'e:' || public.normalizar_whatsapp(p_whatsapp);
        a text := upper(regexp_replace(coalesce(p_acesso, ''), '[^A-Za-z0-9]', '', 'g')); cid uuid; tok text;
begin
  if (select count(*) from public.tentativas_acesso where chave = k and criado_em > now() - interval '30 minutes') >= 5
     or (select count(*) from public.tentativas_acesso where criado_em > now() - interval '10 minutes') >= 300 then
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

-- 6. simular_pedido sem limite de cupom
create or replace function public.simular_pedido(p_itens jsonb, p_cupom text default null, p_modalidade text default 'entrega_app',
  p_bairro_id uuid default null, p_forma text default null, p_whatsapp text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare cid uuid;
begin
  if p_whatsapp is not null then
    begin
      select id into cid from public.clientes where whatsapp = public.normalizar_whatsapp(p_whatsapp);
    exception when others then cid := null;
    end;
  end if;
  return app_private.motor_pedido(p_itens, p_cupom, p_modalidade, p_bairro_id, nullif(trim(p_forma), ''), cid, false);
end $$;

-- 5 e 4. gatilhos
drop trigger if exists pedidos_freio_site on public.pedidos;
drop trigger if exists pedidos_limita_tamanhos on public.pedidos;
drop trigger if exists clientes_limita_tamanhos on public.clientes;
drop function if exists app_private.freio_pedidos_site();
drop function if exists app_private.limita_tamanhos();

-- 3. duas etapas só na tela (como antes)
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = (select auth.uid()) and ativo)
$$;
create or replace function public.minhas_permissoes() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((select jsonb_build_object('perfil', a.perfil_id, 'nome', coalesce(a.nome, ''),
                     'permissoes', to_jsonb(f.permissoes), 'modulos', public.meus_modulos())
                    from public.admins a join public.perfis f on f.id = a.perfil_id
                    where a.user_id = (select auth.uid()) and a.ativo), 'null'::jsonb)
$$;
drop function if exists app_private.mfa_pendente();

-- 2. cadastrar_cliente aberta de novo
grant execute on function public.cadastrar_cliente(text, text, date, text, boolean) to anon, authenticated;

-- 1. privilégios como estavam antes da 48
alter default privileges in schema public grant all on tables    to anon;
alter default privileges in schema public grant all on sequences to anon;
alter default privileges in schema public grant all on functions to anon;
alter default privileges grant execute on functions to public;
grant truncate, references, trigger on all tables in schema public to authenticated;
grant all on all sequences in schema public to anon;
grant all on public.instancia_modulos, public.instancia_plano, public.marca_painel, public.modulos, public.notas_fiscais,
  public.pagamento_eventos, public.pagamentos, public.plano_modulos, public.planos, public.popup_metricas, public.popup_site,
  public.prova_social to anon;
