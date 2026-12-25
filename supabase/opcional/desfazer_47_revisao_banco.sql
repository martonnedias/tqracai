-- Desfaz a migração 47. Rode no SQL Editor. (Os índices novos são inofensivos; só saem se você quiser.)
-- (a) devolve ao anon o que ele tinha (não é necessário para o site, que só usa funções)
grant all on all tables in schema public to anon;
grant all on all sequences in schema public to anon;
alter default privileges in schema public grant all on tables to anon;
alter default privileges in schema public grant all on sequences to anon;
-- (b)
grant truncate, references, trigger on all tables in schema public to authenticated;
alter default privileges in schema public grant truncate, references, trigger on tables to authenticated;
-- (c)
grant execute on all functions in schema app_private to public, anon, authenticated;
-- (d)(e) índices
drop index if exists public.compras_insumo_lancamento_idx, public.enderecos_cliente_bairro_idx, public.historico_custo_insumo_compra_idx,
  public.instancia_plano_plano_idx, public.lancamentos_categoria_idx, public.lancamentos_forma_pagamento_idx, public.movimentos_estoque_compra_idx,
  public.movimentos_pronto_opcao_idx, public.opcao_receitas_insumo_idx, public.pagamento_eventos_pagamento_idx, public.pagamentos_metodo_idx,
  public.pedidos_bairro_idx, public.pedidos_forma_pagamento_idx, public.pedidos_promocao_idx, public.plano_modulos_modulo_idx,
  public.produto_receitas_insumo_idx, public.produtos_categoria_idx, public.tarefas_crm_cliente_idx, public.tentativas_acesso_criado_idx;
-- (f)
alter table public.clientes drop constraint if exists clientes_nome_tamanho, drop constraint if exists clientes_email_tamanho;
alter table public.pedidos drop constraint if exists pedidos_endereco_tamanho, drop constraint if exists pedidos_bairro_tamanho,
  drop constraint if exists pedidos_observacao_tamanho, drop constraint if exists pedidos_cupom_tamanho;
