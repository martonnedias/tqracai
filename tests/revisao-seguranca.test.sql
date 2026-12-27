-- Teste da migração 48 (revisão de segurança) num Postgres DESCARTÁVEL. Rode com: bash tests/revisao-seguranca.sh
-- Sem a migração 48 (SEM48=1) este teste TEM que falhar; com ela, tudo passa. Nenhum dado real de cliente.

-- ===== 1. anon sem acesso direto a tabelas; funções públicas do site continuam funcionando =====
do $t$
declare n int; f text; falta text := '';
begin
  select count(*) into n from pg_class c join pg_namespace s on s.oid = c.relnamespace
   where s.nspname = 'public' and c.relkind in ('r', 'v', 'p')
     and (has_table_privilege('anon', c.oid, 'SELECT') or has_table_privilege('anon', c.oid, 'INSERT') or has_table_privilege('anon', c.oid, 'UPDATE')
          or has_table_privilege('anon', c.oid, 'DELETE') or has_table_privilege('anon', c.oid, 'TRUNCATE'));
  assert n = 0, 'o anon ainda tem privilégio direto em ' || n || ' tabela(s)';
  select count(*) into n from pg_class c join pg_namespace s on s.oid = c.relnamespace
   where s.nspname = 'public' and c.relkind = 'r' and (has_table_privilege('authenticated', c.oid, 'TRUNCATE') or has_table_privilege('authenticated', c.oid, 'TRIGGER'));
  assert n = 0, 'authenticated ainda tem TRUNCATE/TRIGGER em ' || n || ' tabela(s)';
  assert not has_function_privilege('anon', 'public.cadastrar_cliente(text,text,date,text,boolean)', 'EXECUTE'), 'cadastrar_cliente ainda aberta para o anon';
  assert not has_function_privilege('authenticated', 'public.cadastrar_cliente(text,text,date,text,boolean)', 'EXECUTE'), 'cadastrar_cliente ainda aberta para authenticated';
  -- o que o site usa tem que continuar aberto
  foreach f in array array[
    'public.obter_vitrine()', 'public.obter_config_publica()', 'public.obter_contador()', 'public.obter_marca()', 'public.obter_pix_publico()',
    'public.obter_popup_site()', 'public.obter_prova_social()', 'public.registrar_popup_evento(integer,text)', 'public.cliente_cadastrado(text)',
    'public.acompanhar_pedido(text,text)', 'public.pagamento_publico(text,text,boolean)', 'public.consultar_saldo(text,text)',
    'public.entrar_com_codigo(text,text)', 'public.registrar_aparelho(text,text)', 'public.listar_enderecos(text,text)',
    'public.salvar_endereco(text,text,text,text,text,text,text,uuid,boolean)', 'public.apagar_endereco(text,text,uuid)',
    'public.simular_pedido(jsonb,text,text,uuid,text,text)', 'public.simular_pedido_v3(jsonb,text,text,uuid,text,text,jsonb)',
    'public.criar_pedido_v2(text,jsonb,text,date,text,boolean,text,text,text,uuid,text,text,text)',
    'public.criar_pedido_v3(text,jsonb,text,date,text,boolean,text,text,text,uuid,text,text,text,jsonb)'] loop
    if not has_function_privilege('anon', f, 'EXECUTE') then falta := falta || ' ' || f; end if;
  end loop;
  assert falta = '', 'funções do site que o anon perdeu:' || falta;
end $t$;

-- ===== 2. objetos novos já nascem fechados para o anon (tudo dentro de uma transação desfeita) =====
begin;
create table public.zz_tabela_nova (id int);
create function public.zz_funcao_nova() returns int language sql as $$ select 1 $$;
do $t$
begin
  assert not has_table_privilege('anon', 'public.zz_tabela_nova', 'SELECT'), 'tabela nova nasceu aberta para o anon';
  assert not has_function_privilege('anon', 'public.zz_funcao_nova()', 'EXECUTE'), 'função nova nasceu aberta para o anon';
end $t$;
rollback;

-- ===== 3. verificação em duas etapas valendo na API =====
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'dono@teste.invalid');
insert into public.admins (user_id, perfil_id, nome) values ('00000000-0000-0000-0000-0000000000a1', 'dono', 'Dono Teste');
create function public.zz_como(p_aal text) returns void language sql as
  $$ select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000000a1', 'aal', p_aal, 'role', 'authenticated')::text, true) $$;
grant execute on function public.zz_como(text) to public;
begin;
  set local role authenticated;
  select public.zz_como('aal1');
  do $t$ begin
    assert public.is_admin(), 'sem autenticador cadastrado, aal1 deve continuar entrando';
    assert public.minhas_permissoes() is distinct from 'null'::jsonb, 'minhas_permissoes sem autenticador deve funcionar';
  end $t$;
rollback;
insert into auth.mfa_factors (user_id, status) values ('00000000-0000-0000-0000-0000000000a1', 'unverified');
begin;
  set local role authenticated;
  select public.zz_como('aal1');
  do $t$ begin assert public.is_admin(), 'autenticador ainda não verificado não deve travar'; end $t$;
rollback;
update auth.mfa_factors set status = 'verified' where user_id = '00000000-0000-0000-0000-0000000000a1';
begin;
  set local role authenticated;
  select public.zz_como('aal1');
  do $t$ begin
    assert not public.is_admin(), 'com autenticador cadastrado, sessão só de senha (aal1) NÃO pode ser admin';
    assert not public.tem_permissao('pedidos.ver'), 'aal1 com autenticador não pode ter permissão';
    assert public.minhas_permissoes() = 'null'::jsonb, 'aal1 com autenticador não pode ler minhas_permissoes';
  end $t$;
rollback;
begin;
  set local role authenticated;
  select public.zz_como('aal2');
  do $t$ begin
    assert public.is_admin() and public.tem_permissao('pedidos.ver'), 'aal2 deve entrar normalmente';
    assert public.minhas_permissoes() ->> 'perfil' = 'dono', 'aal2 deve ler minhas_permissoes';
  end $t$;
rollback;

-- ===== 4. limites de tamanho (só quando o campo é gravado) =====
do $t$
declare ok boolean;
begin
  begin insert into public.clientes (whatsapp, nome) values ('5586999990011', repeat('a', 121)); ok := true;
  exception when sqlstate '22023' then ok := false; end;
  assert not ok, 'nome com 121 letras deveria ser recusado';
  insert into public.clientes (whatsapp, nome) values ('5586999990011', repeat('a', 120));
  begin update public.clientes set email = repeat('a', 210) || '@b.co' where whatsapp = '5586999990011'; ok := true;
  exception when sqlstate '22023' then ok := false; end;
  assert not ok, 'e-mail gigante deveria ser recusado';
  begin insert into public.pedidos (codigo, cliente_id, total, origem, modalidade, observacao)
    select 'TQR-9001', id, 10, 'manual', 'retirada', repeat('x', 1001) from public.clientes where whatsapp = '5586999990011'; ok := true;
  exception when sqlstate '22023' then ok := false; end;
  assert not ok, 'observação com 1001 caracteres deveria ser recusada';
  -- pedido antigo com texto longo continua podendo mudar (o gatilho só olha os campos de texto)
  alter table public.pedidos disable trigger pedidos_limita_tamanhos;
  insert into public.pedidos (codigo, cliente_id, total, origem, modalidade, observacao)
    select 'TQR-9002', id, 10, 'manual', 'retirada', repeat('x', 5000) from public.clientes where whatsapp = '5586999990011';
  alter table public.pedidos enable trigger pedidos_limita_tamanhos;
  update public.pedidos set total = 11 where codigo = 'TQR-9002';
  assert (select total from public.pedidos where codigo = 'TQR-9002') = 11, 'pedido antigo não pôde ser atualizado';
end $t$;

-- ===== 5. freio de pedidos pelo site (30 por IP em 10 min) =====
create function public.zz_pedir(p_n int) returns text language plpgsql security definer as $f$
declare pid uuid := (select id from public.produtos where ativo and preco is not null order by nome limit 1);
begin
  perform public.criar_pedido_v2('5586988' || lpad(p_n::text, 6, '0'), jsonb_build_array(jsonb_build_object('produto_id', pid, 'quantidade', 1)),
    'Cliente Teste ' || p_n, null, null, true, 'pix', null, null, null, 'retirada', null, null);
  return 'ok';
exception when others then return sqlerrm;
end $f$;
grant execute on function public.zz_pedir(int) to public;
begin;
  set local role anon;
  select set_config('request.headers', '{"cf-connecting-ip":"203.0.113.7"}', true);
  do $t$
  declare i int; r text;
  begin
    for i in 1..30 loop
      r := public.zz_pedir(i);
      assert r = 'ok', 'pedido ' || i || ' deveria passar: ' || r;
    end loop;
    r := public.zz_pedir(31);
    assert r = 'muitos_pedidos', 'o pedido 31 do mesmo IP deveria ser barrado, veio: ' || r;
  end $t$;
  select set_config('request.headers', '{"cf-connecting-ip":"203.0.113.8"}', true);
  do $t$ begin assert public.zz_pedir(100) = 'ok', 'outro IP deveria continuar pedindo'; end $t$;
commit;

-- ===== 6. cupom: adivinhar códigos é limitado; repetir o mesmo código errado não conta =====
reset role;
insert into public.promocoes (nome, tipo, regra, codigo, publica) values ('Cupom de teste', 'desconto_percentual', '{"percentual": 10}', 'TESTE10', false);
create function public.zz_simula(p_cupom text) returns text language sql security definer as
  $$ select public.simular_pedido(jsonb_build_array(jsonb_build_object('produto_id', (select id from public.produtos where ativo and preco is not null order by nome limit 1), 'quantidade', 1)),
       p_cupom, 'retirada', null, 'pix', null) ->> 'cupom_status' $$;
grant execute on function public.zz_simula(text) to public;
begin;
  set local role anon;
  select set_config('request.headers', '{"cf-connecting-ip":"198.51.100.5"}', true);
  do $t$
  declare i int;
  begin
    assert public.zz_simula('TESTE10') = 'aplicado', 'cupom válido deveria aplicar';
    for i in 1..100 loop assert public.zz_simula('ERRADO') = 'invalido', 'cupom errado deveria dar invalido'; end loop;
    assert public.zz_simula('TESTE10') = 'aplicado', 'repetir o MESMO cupom errado não pode bloquear o IP';
    for i in 1..40 loop perform public.zz_simula('CHUTE' || i); end loop;
    assert public.zz_simula('TESTE10') = 'invalido', 'depois de 30 códigos diferentes o IP deveria ficar bloqueado para cupom';
  end $t$;
  select set_config('request.headers', '{"cf-connecting-ip":"198.51.100.6"}', true);
  do $t$ begin assert public.zz_simula('TESTE10') = 'aplicado', 'outro IP não pode ser afetado'; end $t$;
commit;

-- ===== 7. entrar_com_codigo não é travada por tentativas de outros tipos =====
reset role;
insert into public.tentativas_acesso (chave) select 'a:g' from generate_series(1, 400);
begin;
  set local role anon;
  do $t$
  declare r text;
  begin
    begin r := public.entrar_com_codigo('86999990099', 'ABCDEFGH'); exception when others then r := sqlerrm; end;
    assert r is null, 'entrar_com_codigo foi travada por tentativas de rastreio (a:g): ' || coalesce(r, 'null');
  end $t$;
commit;

-- ===== 8. limpeza diária agendada =====
reset role;
do $t$ begin assert exists (select 1 from cron.job where jobname = 'limpar_acessos'), 'limpeza diária não agendada'; end $t$;

\echo TUDO OK
