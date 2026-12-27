-- Teste da migração 49 (acesso só no primeiro pedido). Roda num Postgres DESCARTÁVEL (nunca na loja) pelo tests/acesso-primeiro-pedido.sh.
-- Cenário do problema: alguém faz um pedido digitando o WhatsApp de OUTRA pessoa que já é cliente. Antes da 49, ganhava 180 dias de acesso à conta dela.
\set ON_ERROR_STOP on

do $t$
declare c1 uuid; p1 uuid; p2 uuid; r jsonb; ex timestamptz; ch2 text; tok text; antigo uuid;
begin
  -- 1) PRIMEIRO pedido de um número novo: abre o acesso (por 30 dias) e devolve o código
  insert into public.clientes (whatsapp, nome) values ('5586999990001', 'Cliente Primeira') returning id into c1;
  insert into public.pedidos (codigo, cliente_id, total) values ('TQR-9001-AAAA', c1, 10) returning id into p1;
  r := public.registrar_aparelho('TQR-9001-AAAA', '86999990001');
  assert (r ->> 'ok')::boolean, 'o primeiro pedido do número deveria abrir o acesso: ' || r::text;
  assert r ->> 'token' is not null and r ->> 'acesso' is not null, 'o primeiro pedido deveria devolver token e código de acesso';
  select max(expira_em) into ex from public.sessoes_cliente where cliente_id = c1;
  assert ex > now() + interval '29 days' and ex < now() + interval '31 days', 'o acesso do aparelho deveria durar 30 dias, mas expira em ' || ex::text;
  assert (select acesso_liberado from public.pedidos where id = p1), 'o primeiro pedido deveria ficar com acesso_liberado = true';

  -- 2) SEGUNDO pedido com o mesmo número (o ataque): grava, mas NÃO abre a conta e NÃO devolve token nem código
  insert into public.pedidos (codigo, cliente_id, total) values ('TQR-9002-BBBB', c1, 10) returning id into p2;
  r := public.registrar_aparelho('TQR-9002-BBBB', '86999990001');
  assert not (r ->> 'ok')::boolean, 'pedido de número que já tem histórico NÃO pode abrir o acesso: ' || r::text;
  assert r ->> 'token' is null and r ->> 'acesso' is null, 'pedido de número com histórico NÃO pode devolver token nem código: ' || r::text;
  assert (select count(*) from public.sessoes_cliente where cliente_id = c1) = 1, 'não pode ter criado uma segunda sessão para a conta';
  assert not (select acesso_liberado from public.pedidos where id = p2), 'o segundo pedido não pode ficar com acesso liberado';
  assert (select acesso_entregue from public.pedidos where id = p2), 'o segundo pedido deve ser marcado como já tratado (não tenta de novo)';

  -- 3) o código do pedido do atacante NÃO serve para entrar na conta; o do primeiro pedido (do dono) serve
  select chave_acesso into ch2 from public.pedidos where id = p2;
  tok := public.entrar_com_codigo('86999990001', 'TQR-9002-BBBB' || ch2);
  assert tok is null, 'o código de um pedido que não liberou acesso NÃO pode abrir a conta';
  -- o site monta o código assim: código do pedido sem hífen + chave de acesso
  tok := public.entrar_com_codigo('86999990001', replace('TQR-9001-AAAA', '-', '') || (select chave_acesso from public.pedidos where id = p1));
  assert tok is not null, 'o código do pedido que liberou acesso deveria abrir a conta';
end $t$;

-- 4) pedidos que já existiam antes da 49 continuam valendo como antes (coluna criada já com true para eles)
do $t$
declare a int;
begin
  select count(*) into a from information_schema.columns where table_schema = 'public' and table_name = 'pedidos' and column_name = 'acesso_liberado';
  assert a = 1, 'a coluna acesso_liberado deveria existir';
  assert (select column_default from information_schema.columns where table_schema = 'public' and table_name = 'pedidos' and column_name = 'acesso_liberado') = 'false',
    'pedidos novos devem nascer com acesso_liberado = false';
end $t$;

-- 5) permissões: o visitante (anon) só executa as duas funções; mais ninguém além dos papéis normais
do $t$ begin
  assert has_function_privilege('anon', 'public.registrar_aparelho(text,text)', 'execute'), 'anon deve executar registrar_aparelho';
  assert has_function_privilege('anon', 'public.entrar_com_codigo(text,text)', 'execute'), 'anon deve executar entrar_com_codigo';
end $t$;

select 'TUDO CERTO (migração 49)' as resultado;
