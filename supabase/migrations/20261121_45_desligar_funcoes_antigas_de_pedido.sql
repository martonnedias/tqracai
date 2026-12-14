-- Item 1 do checklist de lançamento: desligar as funções antigas de pedido.
-- Só TIRA a permissão de executar (nada é apagado). Ninguém mais chama estas 4 funções:
--   * criar_pedido (versão 1, só quantidade) e admin_criar_pedido (versão 1): substituídas por criar_pedido_v2/v3 e admin_criar_pedido_v2/v3;
--   * calcular_total(qtd) e obter_precos(): substituídas por simular_pedido / obter_vitrine (preço e total vêm do motor do servidor).
-- O site (site.js) deixou de usar a reserva da criar_pedido v1: sem itens, o WhatsApp abre do mesmo jeito, sem código de pedido.
-- Não conflita com supabase/opcional/fechar_criar_pedido_anonimo.sql (que fecha a v1 e a v2 para o público só quando o Turnstile estiver no ar).
-- Para DESFAZER qualquer uma, devolva a permissão, por exemplo:
--   grant execute on function public.obter_precos() to anon, authenticated;
--   grant execute on function public.calcular_total(integer) to anon, authenticated;
--   grant execute on function public.criar_pedido(text, integer, text, date, text, boolean, text, text, text, text) to anon, authenticated;
--   grant execute on function public.admin_criar_pedido(text, integer, text, text, text, text, text) to authenticated;
revoke execute on function public.criar_pedido(text, integer, text, date, text, boolean, text, text, text, text) from public, anon, authenticated;
revoke execute on function public.admin_criar_pedido(text, integer, text, text, text, text, text) from public, anon, authenticated;
revoke execute on function public.calcular_total(integer) from public, anon, authenticated;
revoke execute on function public.obter_precos() from public, anon, authenticated;
