-- Revisão do banco (item 47): fecha portas que não precisam estar abertas e adiciona índices e limites de tamanho que faltavam.
-- Nada aqui apaga dado nem muda o que o site ou o painel fazem hoje. Pode rodar mais de uma vez (idempotente).
--
-- (a) O site público (site.js, popup-site.js, prova-social.js, marca-site.js) só chama FUNÇÕES (/rest/v1/rpc/...), nunca lê tabela direto.
--     Mesmo assim, o papel "anon" (visitante sem login) tinha permissão total em 12 tabelas criadas depois da migração 01
--     (modulos, planos, plano_modulos, instancia_modulos, instancia_plano, marca_painel, notas_fiscais, pagamentos, pagamento_eventos,
--     popup_site, popup_metricas, prova_social). Só a RLS impedia o acesso. Aqui tiramos a permissão (cinto + suspensório) e fazemos
--     o mesmo nas sequências e nas tabelas futuras (quem precisar de leitura pública no futuro dá um "grant" explícito).
-- (b) O papel "authenticated" (quem tem login no painel) tinha TRUNCATE, REFERENCES e TRIGGER em todas as tabelas. O painel não usa nenhum
--     dos três (TRUNCATE esvazia uma tabela inteira sem passar pela RLS). Tiramos só esses três; select/insert/update/delete continuam iguais.
-- (c) As funções do esquema interno app_private já eram inalcançáveis (o esquema é fechado desde a migração 01), mas as funções em si
--     estavam marcadas como executáveis por anon/authenticated. Fechamos também (camada extra). Triggers e funções "security definer" continuam funcionando.
-- (d) 18 chaves estrangeiras sem índice ganham índice (alterar/remover o registro "pai" deixa de varrer a tabela inteira).
-- (e) tentativas_acesso: índice por data (a checagem "total geral" do entrar_com_codigo filtra só por data e varria a tabela toda, que só cresce).
-- (f) Limites de tamanho nos textos que o público digita (nome, e-mail, endereço, bairro, observação, cupom). Hoje o banco aceitava texto
--     de qualquer tamanho. São generosos (ninguém digita isso) e valem só para linhas novas ou alteradas (NOT VALID). Cada limite só é criado
--     se NENHUMA linha atual o viola; se alguma violar, a migração avisa e pula aquele limite em vez de falhar.
-- Para DESFAZER: supabase/opcional/desfazer_47_revisao_banco.sql.
-- Limpeza periódica da tentativas_acesso (opcional): supabase/opcional/limpar_tentativas_acesso.sql.

-- ===== (a) anon só usa funções =====
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;

-- ===== (b) authenticated sem TRUNCATE / REFERENCES / TRIGGER =====
revoke truncate, references, trigger on all tables in schema public from authenticated;
alter default privileges in schema public revoke truncate, references, trigger on tables from authenticated;

-- ===== (c) funções internas =====
revoke execute on all functions in schema app_private from public, anon, authenticated;

-- ===== (d) índices nas chaves estrangeiras =====
create index if not exists compras_insumo_lancamento_idx on public.compras_insumo (lancamento_id) where lancamento_id is not null;
create index if not exists enderecos_cliente_bairro_idx on public.enderecos_cliente (bairro_id) where bairro_id is not null;
create index if not exists historico_custo_insumo_compra_idx on public.historico_custo_insumo (compra_id) where compra_id is not null;
create index if not exists instancia_plano_plano_idx on public.instancia_plano (plano);
create index if not exists lancamentos_categoria_idx on public.lancamentos (categoria_id);
create index if not exists lancamentos_forma_pagamento_idx on public.lancamentos (forma_pagamento);
create index if not exists movimentos_estoque_compra_idx on public.movimentos_estoque (compra_id) where compra_id is not null;
create index if not exists movimentos_pronto_opcao_idx on public.movimentos_pronto (opcao_id) where opcao_id is not null;
create index if not exists opcao_receitas_insumo_idx on public.opcao_receitas (insumo_id);
create index if not exists pagamento_eventos_pagamento_idx on public.pagamento_eventos (pagamento_id);
create index if not exists pagamentos_metodo_idx on public.pagamentos (metodo);
create index if not exists pedidos_bairro_idx on public.pedidos (bairro_id) where bairro_id is not null;
create index if not exists pedidos_forma_pagamento_idx on public.pedidos (forma_pagamento);
create index if not exists pedidos_promocao_idx on public.pedidos (promocao_id) where promocao_id is not null;
create index if not exists plano_modulos_modulo_idx on public.plano_modulos (modulo);
create index if not exists produto_receitas_insumo_idx on public.produto_receitas (insumo_id);
create index if not exists produtos_categoria_idx on public.produtos (categoria_id) where categoria_id is not null;
create index if not exists tarefas_crm_cliente_idx on public.tarefas_crm (cliente_id);

-- ===== (e) tentativas_acesso por data =====
create index if not exists tentativas_acesso_criado_idx on public.tentativas_acesso (criado_em);

-- ===== (f) limites de tamanho (só linhas novas; pulam se alguma linha atual violar) =====
do $f$
declare
  viola bigint; i int; t text; c text; n int; cname text;
  lim text[][] := array[
    ['clientes','nome','120'], ['clientes','email','254'],
    ['pedidos','endereco','600'], ['pedidos','bairro','100'], ['pedidos','observacao','1000'], ['pedidos','cupom','60']];
begin
  for i in 1 .. array_length(lim, 1) loop
    t := lim[i][1]; c := lim[i][2]; n := lim[i][3]::int; cname := t || '_' || c || '_tamanho';
    if exists (select 1 from pg_constraint where conname = cname and conrelid = ('public.' || t)::regclass) then continue; end if;
    execute format('select count(*) from public.%I where length(%I) > %s', t, c, n) into viola;
    if viola = 0 then
      execute format('alter table public.%I add constraint %I check (%I is null or length(%I) <= %s) not valid', t, cname, c, c, n);
    else
      raise notice 'limite % pulado: % linha(s) já passam de % caracteres', cname, viola, n;
    end if;
  end loop;
end $f$;
