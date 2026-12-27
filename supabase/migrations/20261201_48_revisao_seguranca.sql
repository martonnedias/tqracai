-- 48 · Revisão de segurança (NÃO aplicada: o dono aplica depois de ler supabase/LEIA-ME.md, seção 48)
-- Desfazer: supabase/opcional/desfazer_48_revisao_seguranca.sql
-- Testes:   tests/revisao-seguranca.sh  (num Postgres descartável, nunca na loja)
--
-- O que faz, em ordem:
--  1. Tira do "anon" (visitante sem login) todo acesso direto a tabelas e sequências. O site só usa funções (rpc); as tabelas
--     já estavam protegidas por RLS, mas o anon ainda tinha o privilégio de escrita (inclusive TRUNCATE) em 12 delas.
--     Também tira TRUNCATE/REFERENCES/TRIGGER do "authenticated" e faz tabelas e funções NOVAS nascerem fechadas para o anon.
--  2. Fecha a função cadastrar_cliente (ninguém no site ou no painel a chama; deixava qualquer pessoa gravar cliente sem limite).
--  3. A verificação em duas etapas passa a valer também na API: quem cadastrou o autenticador só enxerga dados do painel
--     com a sessão "aal2" (senha + código). Antes só a tela do painel pedia o código; com a senha roubada dava para chamar a API direto.
--     Quem NÃO cadastrou autenticador continua entrando como hoje (use supabase/opcional/exigir_mfa_no_painel.sql para obrigar todos).
--  4. Limites de tamanho de texto (nome, e-mail, endereço, bairro, observação) em gatilho que só olha quando o campo é gravado.
--  5. Freio de pedidos pelo site: no máximo 30 por IP e 150 no total a cada 10 min (o limite de 5 por hora por WhatsApp continua).
--  6. Cupom: tentar muitos códigos diferentes (adivinhar cupom) passa a ser limitado (30 códigos diferentes por IP em 10 min).
--  7. entrar_com_codigo: o teto geral de 300 tentativas passa a contar só as tentativas de entrada (antes qualquer consulta
--     falha de rastreio podia travar a entrada por código de todo mundo).
--  8. Limpeza diária (pg_cron) de tentativas antigas e de sessões de cliente vencidas.

-- ===== 1. Privilégios =====
revoke all on all tables    in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke truncate, references, trigger on all tables in schema public from authenticated;

-- objetos criados daqui para frente (pelo mesmo usuário que roda as migrações) já nascem fechados para o anon;
-- as migrações que precisam de função pública continuam dando "grant execute ... to anon" de forma explícita.
alter default privileges in schema public revoke all on tables    from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke all on functions from anon;
alter default privileges revoke execute on functions from public;

-- ===== 2. cadastrar_cliente fechada =====
revoke all on function public.cadastrar_cliente(text, text, date, text, boolean) from public, anon, authenticated;

-- ===== 3. Verificação em duas etapas valendo na API =====
-- true = a pessoa tem autenticador cadastrado e a sessão ainda é só de senha (aal1).
-- Se a tabela de fatores não puder ser lida, devolve false (mantém o comportamento de antes, nunca trava o painel);
-- o bloco DO logo abaixo confere isso na hora de aplicar.
create function app_private.mfa_pendente() returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce((select auth.jwt() ->> 'aal'), 'aal1') = 'aal2' then return false; end if;
  return exists (select 1 from auth.mfa_factors f where f.user_id = (select auth.uid()) and f.status = 'verified');
exception when others then
  return false;
end $$;
revoke all on function app_private.mfa_pendente() from public, anon, authenticated;

do $$
begin
  perform 1 from auth.mfa_factors limit 1;   -- se isto falhar, a migração para aqui e nada é aplicado
end $$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = (select auth.uid()) and ativo)
     and not app_private.mfa_pendente()
$$;

create or replace function public.minhas_permissoes() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((select jsonb_build_object('perfil', a.perfil_id, 'nome', coalesce(a.nome, ''),
                     'permissoes', to_jsonb(f.permissoes), 'modulos', public.meus_modulos())
                    from public.admins a join public.perfis f on f.id = a.perfil_id
                    where a.user_id = (select auth.uid()) and a.ativo and public.is_admin()), 'null'::jsonb)
$$;

-- ===== 4. Limites de tamanho de texto =====
-- Gatilho (e não CHECK) para não travar pedidos antigos: só olha quando o campo é inserido ou alterado.
create function app_private.limita_tamanhos() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_table_name = 'clientes' then
    if length(coalesce(new.nome, '')) > 120 or length(coalesce(new.email, '')) > 200 then
      raise exception 'texto_longo' using errcode = '22023';
    end if;
  elsif tg_table_name = 'pedidos' then
    if length(coalesce(new.endereco, '')) > 400 or length(coalesce(new.bairro, '')) > 120 or length(coalesce(new.observacao, '')) > 1000 then
      raise exception 'texto_longo' using errcode = '22023';
    end if;
  end if;
  return new;
end $$;
revoke all on function app_private.limita_tamanhos() from public, anon, authenticated;

create trigger clientes_limita_tamanhos before insert or update of nome, email on public.clientes
  for each row execute function app_private.limita_tamanhos();
create trigger pedidos_limita_tamanhos before insert or update of endereco, bairro, observacao on public.pedidos
  for each row execute function app_private.limita_tamanhos();

-- ===== 5. Freio de pedidos pelo site =====
-- Conta só pedidos que deram certo (se o pedido falhar mais adiante, a linha de contagem some junto).
-- Sem IP conhecido ('sem-ip', ex.: chamada direta do servidor) só vale o teto geral.
create function app_private.freio_pedidos_site() returns trigger
language plpgsql security definer set search_path = '' as $$
declare ip text := app_private.ip_cliente(); ki text;
begin
  if new.origem is distinct from 'site' then return new; end if;
  ki := 'o:i:' || ip;
  if (ip <> 'sem-ip' and app_private.tentativas_excedidas(ki, 30, interval '10 minutes'))
     or (select count(*) from public.pedidos where origem = 'site' and criado_em > now() - interval '10 minutes') >= 150 then
    raise exception 'muitos_pedidos' using errcode = 'P0001';
  end if;
  if ip <> 'sem-ip' then perform app_private.registrar_tentativa(ki); end if;
  return new;
end $$;
revoke all on function app_private.freio_pedidos_site() from public, anon, authenticated;

create trigger pedidos_freio_site before insert on public.pedidos
  for each row execute function app_private.freio_pedidos_site();

-- ===== 6. Cupom: limite para quem tenta adivinhar códigos =====
-- Repetir o MESMO código errado não conta (a tela recalcula o total várias vezes); só conta código diferente.
-- Passado o limite a resposta vira "invalido" sem nem consultar o cupom.
create or replace function public.simular_pedido(p_itens jsonb, p_cupom text default null, p_modalidade text default 'entrega_app',
  p_bairro_id uuid default null, p_forma text default null, p_whatsapp text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare cid uuid; r jsonb; ki text := 'k:i:' || app_private.ip_cliente();
        kc text := 'k:c:' || app_private.ip_cliente() || ':' || left(md5(lower(btrim(coalesce(p_cupom, '')))), 10);
        bloqueado boolean;
begin
  if p_whatsapp is not null then
    begin
      select id into cid from public.clientes where whatsapp = public.normalizar_whatsapp(p_whatsapp);
    exception when others then cid := null;
    end;
  end if;
  bloqueado := nullif(btrim(coalesce(p_cupom, '')), '') is not null
    and (app_private.tentativas_excedidas(ki, 30, interval '10 minutes') or app_private.tentativas_excedidas('k:g', 600, interval '10 minutes'));
  r := app_private.motor_pedido(p_itens, case when bloqueado then null else p_cupom end, p_modalidade, p_bairro_id, nullif(trim(p_forma), ''), cid, false);
  if bloqueado then return r || jsonb_build_object('cupom_status', 'invalido'); end if;
  if r ->> 'cupom_status' = 'invalido' and not app_private.tentativas_excedidas(kc, 1, interval '10 minutes') then
    perform app_private.registrar_tentativa(kc); perform app_private.registrar_tentativa(ki); perform app_private.registrar_tentativa('k:g');
  end if;
  return r;
end $$;

-- ===== 7. entrar_com_codigo: teto geral só das tentativas de entrada =====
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
    insert into public.tentativas_acesso (chave) values (k);     -- sem exceção: ela desfaria a contagem
    return null;
  end if;
  tok := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.sessoes_cliente (token_hash, cliente_id, expira_em)
  values (encode(sha256(convert_to(tok, 'UTF8')), 'hex'), cid, now() + interval '90 days');
  return tok;
end $$;

-- ===== 8. Limpeza diária =====
do $$
begin
  if to_regnamespace('cron') is not null then
    perform cron.schedule('limpar_acessos', '17 3 * * *',
      $job$delete from public.tentativas_acesso where criado_em < now() - interval '2 days';
           delete from public.sessoes_cliente where expira_em < now() - interval '7 days';
           delete from public.codigos_verificacao where expira_em < now() - interval '2 days'$job$);
  end if;
end $$;
