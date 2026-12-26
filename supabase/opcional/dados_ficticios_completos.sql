-- TQR Açaí · dados FICTÍCIOS COMPLETOS para testar o sistema "cheio" (2 a 3 meses de movimento).
-- Complementa as migrações 09, 10 e 13 (que já trazem alguns exemplos): não apaga nem muda nada que já existe, só ACRESCENTA.
-- Pode rodar mais de uma vez (idempotente). NÃO está em supabase/migrations de propósito: só roda quando o dono mandar.
--
-- Como achar o que é fictício (a limpeza supabase/opcional/remover_dados_ficticios.sql já apaga tudo isto):
--   clientes: observacoes = '[EXEMPLO]', WhatsApp 55869991000NN e e-mail ...@exemplo.com
--   pedidos: observacao = '[EXEMPLO]'     lançamentos: descricao começando com '[EXEMPLO]'
--   pagamentos: gateway 'teste' e provider_id 'EXEMPLO-...' (saem junto com o pedido)
--   CRM (conversas e tarefas): ligados aos clientes de exemplo (saem junto com eles)
-- Nada aqui dispara WhatsApp, e-mail ou cobrança: são só linhas gravadas no banco (o gateway é o "teste", sem chamar ninguém).
-- Os preços vêm do que está cadastrado no painel (produtos e promoções), nada escrito à mão.
do $$
declare
  tr uuid; un numeric; c_q int; c_p numeric; f_min int; f_p numeric;
  cid uuid; bid uuid; pid uuid; cod text;
  n int; ci int; dias int; qtd int; modal text; bnome text; forma text; st text;
  sub numeric; tot numeric; tx numeric; qtd_total int := 0;
  nbairros int; nomes text[] := array['Gabriela','Henrique','Isabela','João','Karina','Lucas','Marina','Nelson','Olívia','Paulo','Quésia','Rafael','Sabrina','Tiago'];
begin
  if exists (select 1 from public.clientes where whatsapp = '5586999100001') then return; end if;

  select id, preco into tr, un from public.produtos where nome = 'Açaí tradicional 300 ml' limit 1;
  if tr is null then raise exception 'produto "Açaí tradicional 300 ml" não encontrado: cadastre no painel antes'; end if;
  -- combo e faixa vêm das promoções ativas do painel (se não houver, vale só o preço da unidade)
  select (regra->'itens'->0->>'qtd')::int, (regra->>'preco')::numeric into c_q, c_p
    from public.promocoes where tipo = 'combo' and ativo and codigo is null order by prioridade desc limit 1;
  select (regra->>'min')::int, (regra->>'preco_unit')::numeric into f_min, f_p
    from public.promocoes where tipo = 'faixa_quantidade' and ativo and codigo is null order by prioridade desc limit 1;
  select count(*) into nbairros from public.bairros_entrega where ativo;

  -- ===== 14 clientes e endereços =====
  for n in 1 .. 14 loop
    insert into public.clientes (whatsapp, nome, data_nascimento, email, observacoes, aceite_lgpd_em, criado_em)
    values ('55869991000' || lpad(n::text, 2, '0'), nomes[n] || ' (exemplo)', date '1980-01-01' + (n * 613),
            lower(nomes[n]) || '@exemplo.com', '[EXEMPLO]', now(), now() - make_interval(days => 95 - n * 3));
  end loop;
  insert into public.enderecos_cliente (cliente_id, apelido, rua, complemento, bairro, bairro_id, referencia, padrao)
  select c.id, 'Casa', 'Rua Fictícia, ' || (c.rn * 17), case when c.rn % 3 = 0 then 'Apto ' || c.rn end,
         b.nome, b.id, 'Endereço de exemplo', true
  from (select id, row_number() over (order by whatsapp) rn from public.clientes where whatsapp like '55869991000%') c
  join (select id, nome, row_number() over (order by nome) rb from public.bairros_entrega where ativo) b on b.rb = 1 + (c.rn % greatest(nbairros, 1));

  -- ===== 48 pedidos nos últimos 90 dias, em vários status =====
  -- percorrem o fluxo real de status; os gatilhos geram o caixa, os pontos e a baixa de estoque
  for n in 1 .. 48 loop
    ci   := 1 + (n * 7) % 14;
    dias := case when n >= 45 then 48 - n else 90 - ((n - 1) * 88) / 44 end;   -- do mais antigo (90 dias) a hoje (0)
    qtd  := (array[1,2,3,3,4,5,6,3])[1 + n % 8];
    modal := (array['retirada','entrega_bairro','entrega_bairro','entrega_bairro','entrega_app'])[1 + n % 5];
    forma := (array['pix','pix','cartao'])[1 + n % 3];
    st := case when dias > 5 then (case when n % 11 = 0 then 'cancelado' else 'entregue' end)
              else (array['pendente','confirmado','pago','saiu_entrega','entregue'])[1 + n % 5] end;
    select id into cid from public.clientes where whatsapp = '55869991000' || lpad(ci::text, 2, '0');
    bid := null; tx := 0; bnome := null;
    if modal = 'entrega_bairro' then
      select b.id, b.nome, b.taxa into bid, bnome, tx from public.bairros_entrega b where b.ativo order by b.nome offset (n % greatest(nbairros, 1)) limit 1;
      if bid is null then modal := 'retirada'; tx := 0; end if;
    end if;
    sub := qtd * un;
    tot := case when f_min is not null and qtd >= f_min then qtd * f_p
                when c_q is not null and qtd >= c_q then (qtd / c_q) * c_p + (qtd % c_q) * un
                else sub end;
    if f_min is not null and qtd >= f_min then tx := 0; end if;
    cod := 'TQR-' || lpad(nextval('public.pedido_codigo_seq')::text, 4, '0');
    insert into public.pedidos (codigo, cliente_id, total, forma_pagamento, endereco, bairro, observacao, origem,
                                modalidade, bairro_id, subtotal, desconto, taxa_entrega, criado_em, atualizado_em)
    values (cod, cid, tot + tx, forma::public.forma_pagamento, case when modal = 'retirada' then null else 'Endereço de exemplo' end,
            bnome, '[EXEMPLO]', 'site', modal, bid, sub, sub - tot, tx,
            now() - make_interval(days => dias), now() - make_interval(days => dias))
    returning id into pid;
    insert into public.itens_pedido (pedido_id, produto_id, quantidade, subtotal, preco_unitario, nome_produto)
    values (pid, tr, qtd, tot, round(tot / qtd, 2), 'Açaí tradicional 300 ml');

    if st in ('confirmado','pago','saiu_entrega','entregue') then update public.pedidos set status = 'confirmado' where id = pid; end if;
    if st in ('pago','saiu_entrega','entregue') then update public.pedidos set status = 'pago' where id = pid; end if;
    if st in ('saiu_entrega','entregue') then update public.pedidos set status = 'saiu_entrega' where id = pid; end if;
    if st = 'entregue' then update public.pedidos set status = 'entregue' where id = pid; end if;
    if st = 'cancelado' then update public.pedidos set status = 'cancelado' where id = pid; end if;
    if st in ('pago','saiu_entrega','entregue') then qtd_total := qtd_total + qtd; end if;

    -- pagamento de teste (sem gateway de verdade) para os pedidos já pagos
    if st in ('pago','saiu_entrega','entregue') then
      insert into public.pagamentos (pedido_id, gateway, provider_id, metodo, status, valor, pago_em, payload, criado_em, atualizado_em)
      values (pid, 'teste', 'EXEMPLO-' || cod, case when forma = 'cartao' then 'cartao' else 'pix' end, 'aprovado', tot + tx,
              now() - make_interval(days => dias), '{"exemplo":true}'::jsonb, now() - make_interval(days => dias), now() - make_interval(days => dias));
    end if;

    -- as datas do caixa, do estoque e dos pontos acompanham a data do pedido
    update public.lancamentos set data = (now() - make_interval(days => dias))::date, criado_em = now() - make_interval(days => dias) where pedido_id = pid;
    update public.livro_pontos set criado_em = now() - make_interval(days => dias) where pedido_id = pid;
    update public.movimentos_estoque set criado_em = now() - make_interval(days => dias) where pedido_id = pid;
    update public.pedidos set atualizado_em = now() - make_interval(days => dias) where id = pid;
  end loop;

  -- ===== despesas extras (além das da migração 10) =====
  insert into public.lancamentos (tipo, categoria_id, descricao, valor, data, pago, pago_em)
  select 'saida', v.cat, '[EXEMPLO] ' || v.descr, v.valor, d.dia, true, d.dia
  from (values ('marketing','Impulsionar post de lançamento', 60.00), ('entrega','Pagamento do motoboy', 85.00), ('insumos','Reposição de granola e adoçante', 95.00)) as v(cat, descr, valor)
  cross join (select (date_trunc('month', now() at time zone 'America/Fortaleza') - make_interval(months => m) + interval '19 days')::date as dia from generate_series(0, 2) m) d
  where d.dia <= (now() at time zone 'America/Fortaleza')::date;

  -- ===== CRM: conversas e tarefas (só registradas; nada é enviado) =====
  insert into public.interacoes_crm (cliente_id, tipo, texto, criado_em)
  select c.id, (array['nota','whatsapp','ligacao'])[1 + c.rn % 3],
         (array['[EXEMPLO] Pediu combo para o fim de semana.','[EXEMPLO] Perguntou sobre sabores novos.','[EXEMPLO] Elogiou a entrega.','[EXEMPLO] Quer receber aviso de promoção.'])[1 + c.rn % 4],
         now() - make_interval(days => c.rn::int * 5)
  from (select id, row_number() over (order by whatsapp) rn from public.clientes where whatsapp like '55869991000%') c where c.rn <= 10;
  insert into public.tarefas_crm (cliente_id, titulo, vence_em, feita, feita_em)
  select c.id, '[EXEMPLO] ' || (array['Avisar da promoção do combo','Pedir avaliação do pedido','Convidar para o programa de pontos'])[1 + c.rn % 3],
         ((now() at time zone 'America/Fortaleza')::date + (c.rn::int - 5)), c.rn % 4 = 0, case when c.rn % 4 = 0 then now() end
  from (select id, row_number() over (order by whatsapp) rn from public.clientes where whatsapp like '55869991000%') c where c.rn <= 8;

  -- contador público: neutraliza as garrafas de exemplo (o número do site não pode inflar)
  update public.configuracoes set valor = (valor::int - qtd_total)::text where chave = 'contador_ajuste';
end $$;
