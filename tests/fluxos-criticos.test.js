/* Fluxos críticos do pedido no site (pedido.html): sacola, combo, frete, cupom, rastreio e falha de rede.
   Tudo simulado: as chamadas /rest/v1/rpc/ são respondidas aqui (page.route); nenhum pedido de verdade é criado.
   Preços de teste (os mesmos do site): 1 un R$ 16,99 · combo 3 por R$ 45 · a partir de 5, R$ 14 cada com entrega grátis.
   Rodar:  node tests/fluxos-criticos.test.js     (Playwright global) */
const { chromium } = require(require('child_process').execSync('readlink -f $(npm root -g)/playwright').toString().trim());
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..'), PORT = 8798, BASE = 'http://localhost:' + PORT;
const TIPOS = { html: 'text/html', js: 'text/javascript', css: 'text/css', webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png' };
const srv = http.createServer((q, r) => {
  const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end('nf'); }
  r.writeHead(200, { 'content-type': TIPOS[f.split('.').pop()] || 'application/octet-stream' }); r.end(fs.readFileSync(f));
}).listen(PORT);
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };

const A = '11111111-1111-1111-1111-111111111111';
const VIT = {
  categorias: [], personalizacao: [], estoque: [],
  produtos: [{ id: A, nome: 'Açaí tradicional 300 ml', preco: 16.99, no_site: true }],
  promocoes: [
    { id: 'c3', tipo: 'combo', nome: 'Combo 3', regra: { itens: [{ produto_id: A, qtd: 3 }], preco: 45 } },
    { id: 'f5', tipo: 'faixa_quantidade', nome: 'Kit 5+', frete_gratis: true, regra: { produto_id: A, min: 5, preco_unit: 14 } }
  ]
};
const CFG = { modo_cardapio: 'garrafa', pontos_por_real: 1, pontos_por_brinde: 170, whatsapp: '5586994144709', horario_abre: '00:00', horario_fecha: '23:59', pedido_min: 1, pedido_max: 99, contador: 10,
  formas_pagamento: [{ id: 'pix', nome: 'Pix', ativo: true }, { id: 'cartao', nome: 'Cartão', ativo: true }] };
const H = { 'access-control-allow-origin': '*' };
const json = (b, status) => ({ status: status || 200, body: b });

// Cálculo do "servidor" simulado (mesma regra do site; o oficial fica no banco)
function simServidor(a, cupom) {
  const q = a.p_itens.reduce((s, i) => s + i.quantidade, 0);
  let total = q >= 5 ? q * 14 : Math.floor(q / 3) * 45 + (q % 3) * 16.99;
  total = Math.round(total * 100) / 100;
  const sub = Math.round(q * 16.99 * 100) / 100;
  let desc = Math.round((sub - total) * 100) / 100, promo = q >= 5 ? { nome: 'Kit 5+' } : q >= 3 ? { nome: 'Combo 3' } : null, st = null;
  if (a.p_cupom) {
    if (cupom && a.p_cupom.toUpperCase() === cupom.codigo) { st = 'aplicado'; promo = { nome: cupom.nome, codigo: cupom.codigo }; desc = Math.round((desc + cupom.valor) * 100) / 100; total = Math.round((total - cupom.valor) * 100) / 100; }
    else st = 'invalido';
  }
  return { subtotal: sub, desconto: desc, extras: 0, total, taxa_entrega: 0, frete_gratis: q >= 5, modalidade: a.p_modalidade, promocao: promo, cupom_status: st, brindes: [], montagens: [],
    itens: a.p_itens.map(i => ({ nome: 'Açaí tradicional 300 ml', quantidade: i.quantidade, preco: 16.99 })) };
}

/* opts: vit, simular ('servidor' | 'falha'), criar ('ok' | 'rede' | 'http500' | função), cupom, acompanhar (função), url */
async function abre(browser, opts) {
  opts = opts || {};
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 } }), page = await ctx.newPage();
  const calls = [], errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await ctx.addInitScript(() => { window.__open = []; window.open = function (u) { window.__open.push(u); return null; }; });
  await page.route(/^(?!http:\/\/localhost:8798).*/, async r => {
    const u = r.request().url();
    if (!u.includes('/rest/v1/rpc/')) return r.abort();
    const fn = u.split('/rpc/')[1], a = JSON.parse(r.request().postData() || '{}'); calls.push({ fn, a });
    const resp = b => r.fulfill({ status: b.status, contentType: 'application/json', headers: H, body: JSON.stringify(b.body) });
    if (fn === 'obter_vitrine') return resp(json(opts.vit || VIT));
    if (fn === 'obter_config_publica') return resp(json(CFG));
    if (fn === 'cliente_cadastrado') return resp(json(false));
    if (fn === 'simular_pedido' || fn === 'simular_pedido_v3') return opts.simular === 'falha' ? resp(json({ message: 'indisponivel' }, 500)) : resp(json(simServidor(a, opts.cupom)));
    if (fn === 'criar_pedido_v2' || fn === 'criar_pedido_v3') {
      if (opts.criar === 'rede') return r.abort();
      if (opts.criar === 'http500') return resp(json({ message: 'erro interno' }, 500));
      if (typeof opts.criar === 'function') return resp(opts.criar(a));
      const s = simServidor(a, opts.cupom);
      return resp(json([{ pedido_codigo: 'TQR-0042-ABCD', pedido_total: s.total, pedido_promocao: s.promocao && s.promocao.nome }]));
    }
    if (fn === 'acompanhar_pedido') return resp(opts.acompanhar ? opts.acompanhar(a) : json({ encontrado: false }));
    return resp(json(null));
  });
  await page.goto(BASE + (opts.url || '/pedido.html')); await page.waitForTimeout(1200);
  return { ctx, page, calls, errs };
}
const txt = (page, sel) => page.evaluate(s => (document.querySelector(s) || {}).textContent, sel);
const brl = s => (s || '').replace(/\u00a0/g, ' ').trim();
const aba2 = async page => { await page.click('#stp2'); await page.waitForTimeout(100); };  // o cupom fica na aba "Carrinho"
async function qtd(page, n) { await page.fill('#qty', String(n)); await page.waitForTimeout(80); }
async function dados(page, nome) {
  await page.evaluate(n => { const set = (sel, v) => { const e = document.querySelector(sel); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); };
    set('#whats', '86999990000'); set('[name=nome]', n || 'Ana Teste'); set('[name=rua]', 'Rua A, 10'); set('[name=bairro]', 'Jóquei'); }, nome);
}
const enviar = async page => { await page.evaluate(() => document.getElementById('orderForm').requestSubmit()); await page.waitForTimeout(1500); };

(async () => {
  const b = await chromium.launch();

  // ===== 1. Cálculo da sacola (prévia local: o servidor de simulação está fora do ar) =====
  let t = await abre(b, { simular: 'falha' });
  const tabela = [[1, 'R$ 16,99'], [2, 'R$ 33,98'], [3, 'R$ 45,00'], [4, 'R$ 61,99'], [5, 'R$ 70,00'], [6, 'R$ 84,00'], [10, 'R$ 140,00'], [99, 'R$ 1.386,00']];
  for (const [q, esperado] of tabela) { await qtd(t.page, q); ok(brl(await txt(t.page, '#sumTotal')) === esperado, 'sacola: ' + q + ' garrafa(s) = ' + esperado + ' (veio ' + brl(await txt(t.page, '#sumTotal')) + ')'); }
  await qtd(t.page, 3); ok(brl(await txt(t.page, '#sumSub')) === 'R$ 50,97' && /5,97/.test(await txt(t.page, '#sumDisc')), 'combo: 3 garrafas mostram subtotal R$ 50,97 e desconto R$ 5,97');
  await qtd(t.page, 4); ok(/R\$ 61,99/.test(await txt(t.page, '#sumTotal')) && /Leve 5/.test(await txt(t.page, '#qtyHint')), 'combo + 1 avulsa: 4 garrafas = R$ 61,99 e a dica convida a levar 5');
  await qtd(t.page, 100); ok((await t.page.inputValue('#qty')) === '99', 'quantidade acima do máximo (100) volta para 99');
  await qtd(t.page, 0); ok((await t.page.inputValue('#qty')) === '1', 'quantidade 0 volta para o mínimo (1)');
  ok(t.errs.length === 0, 'sacola: sem erro de JavaScript ' + t.errs.join('|')); await t.ctx.close();

  // ===== 2. Entrega grátis a partir de 5 (e só a partir de 5) =====
  t = await abre(b, { simular: 'falha' });
  await qtd(t.page, 4); ok(/taxa do app/.test(await txt(t.page, '#sumShip')), 'frete: com 4 garrafas a entrega NÃO é grátis');
  ok(/Faltam 1 garrafa para entrega grátis/.test(await txt(t.page, '#freTxt')), 'frete: com 4 garrafas avisa que falta 1 para a entrega grátis');
  await qtd(t.page, 5); ok(/gr[aá]tis/.test(await txt(t.page, '#sumShip')), 'frete: com 5 garrafas a entrega é grátis');
  ok(/Entrega grátis garantida/.test(await txt(t.page, '#freTxt')), 'frete: com 5 garrafas o aviso confirma a entrega grátis');
  await t.page.evaluate(() => { const r = document.querySelector('input[name=tipo][value=retirada]'); r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); }); await t.page.waitForTimeout(80);
  ok(/retirada/.test(await txt(t.page, '#sumShip')), 'frete: em retirada o resumo diz "retirada" (sem frete)');
  await t.ctx.close();

  // ===== 3. Total oficial do servidor aparece e o pedido segue com ele =====
  t = await abre(b, {});
  await qtd(t.page, 5); await t.page.waitForTimeout(600);
  ok(brl(await txt(t.page, '#sumTotal')) === 'R$ 70,00' && /gr[aá]tis/.test(await txt(t.page, '#sumShip')), 'servidor: 5 garrafas = R$ 70,00 com entrega grátis (total oficial)');
  ok(t.calls.some(c => c.fn === 'simular_pedido' && c.a.p_itens[0].quantidade === 5), 'servidor: a simulação recebe a quantidade 5');
  await t.ctx.close();

  // ===== 4. Cupom inválido e cupom válido =====
  t = await abre(b, {});
  await qtd(t.page, 2); await aba2(t.page);
  await t.page.fill('#cupom', 'NAOEXISTE'); await t.page.waitForTimeout(900);
  let vis = await t.page.evaluate(() => { const m = document.getElementById('cupomMsg'); return { hidden: m.hidden, t: m.textContent }; });
  ok(!vis.hidden && /inv[aá]lido|n[aã]o [eé] v[aá]lido/i.test(vis.t), 'cupom inválido: mostra aviso de cupom inválido ou expirado (veio "' + vis.t + '")');
  ok(brl(await txt(t.page, '#sumTotal')) === 'R$ 33,98', 'cupom inválido: o total não muda (R$ 33,98)');
  await t.page.fill('#cupom', ''); await t.page.waitForTimeout(900);
  ok(await t.page.evaluate(() => document.getElementById('cupomMsg').hidden), 'cupom apagado: a mensagem some');
  await t.ctx.close();
  t = await abre(b, { cupom: { codigo: 'BEMVINDO', nome: 'Boas-vindas', valor: 5 } });
  await qtd(t.page, 2); await aba2(t.page); await t.page.fill('#cupom', 'bemvindo'); await t.page.waitForTimeout(900);
  vis = await t.page.evaluate(() => { const m = document.getElementById('cupomMsg'); return { hidden: m.hidden, t: m.textContent }; });
  ok(!vis.hidden && /Cupom aplicado: Boas-vindas/.test(vis.t), 'cupom válido (minúsculas): mostra "Cupom aplicado"');
  ok(brl(await txt(t.page, '#sumTotal')) === 'R$ 28,98', 'cupom válido: total R$ 33,98 − R$ 5,00 = R$ 28,98 (veio ' + brl(await txt(t.page, '#sumTotal')) + ')');
  await t.ctx.close();
  t = await abre(b, { cupom: { codigo: 'BEMVINDO', nome: 'Boas-vindas', valor: 5 }, url: '/pedido.html?cupom=bemvindo' });
  ok((await t.page.inputValue('#cupom')) === 'BEMVINDO', 'link com ?cupom=bemvindo preenche o cupom em maiúsculas');
  await t.ctx.close();

  // ===== 5. Digitar a quantidade apagando o campo não pode virar "15" =====
  t = await abre(b, { simular: 'falha' });
  await t.page.click('#qty'); await t.page.keyboard.press('Control+A'); await t.page.keyboard.press('Backspace'); await t.page.keyboard.type('8'); await t.page.waitForTimeout(150);
  ok((await t.page.inputValue('#qty')) === '8', 'digitar: apagar o campo e digitar 8 resulta em 8 (veio ' + (await t.page.inputValue('#qty')) + ')');
  await t.ctx.close();

  // ===== 6. Rastreio =====
  t = await abre(b, { url: '/pedido.html?acompanhar=TQR-0000-XXXX', acompanhar: () => json({ encontrado: false }) });
  ok(await t.page.evaluate(() => !document.getElementById('trkAsk').hidden), 'rastreio: código desconhecido pede o WhatsApp do pedido');
  await t.page.fill('#trkZap', '86999990000'); await t.page.click('#trkAsk button[type=submit]'); await t.page.waitForTimeout(700);
  vis = await t.page.evaluate(() => ({ msg: document.getElementById('trkMsg').textContent, ask: !document.getElementById('trkAsk').hidden }));
  ok(/N[aã]o encontramos esse pedido/.test(vis.msg), 'rastreio: código/número errado mostra "Não encontramos esse pedido"');
  ok(vis.ask, 'rastreio: depois do erro o campo de WhatsApp volta para corrigir o número (sem recarregar a página)');
  ok(t.calls.filter(c => c.fn === 'acompanhar_pedido')[0].a.p_codigo === 'TQR-0000-XXXX', 'rastreio: o código vai em maiúsculas para a consulta');
  await t.ctx.close();
  t = await abre(b, { url: '/pedido.html?acompanhar=tqr-0042-abcd', acompanhar: a => a.p_whatsapp === '86999990000' ? json({ encontrado: true, status: 'confirmado', criado_em: new Date().toISOString(), eventos: [] }) : json({ encontrado: false }) });
  const rapido = { timeout: 2500 };
  await t.page.fill('#trkZap', '86111110000', rapido); await t.page.click('#trkAsk button[type=submit]', rapido); await t.page.waitForTimeout(600);
  await t.page.fill('#trkZap', '86999990000', rapido).catch(() => {}); await t.page.click('#trkAsk button[type=submit]', rapido).catch(() => {}); await t.page.waitForTimeout(700);
  const passos = await t.page.evaluate(() => [...document.querySelectorAll('#trkList li.on')].length);
  ok(passos === 2, 'rastreio: errou o número, corrigiu e o pedido "confirmado" aparece com 2 etapas marcadas (veio ' + passos + ')');
  await t.ctx.close();
  t = await abre(b, { url: '/pedido.html?acompanhar=TQR-0042-ABCD', acompanhar: () => ({ status: 400, body: { message: 'muitas_tentativas' } }) });
  await t.page.fill('#trkZap', '86999990000'); await t.page.click('#trkAsk button[type=submit]'); await t.page.waitForTimeout(700);
  ok(/Muitas tentativas/.test(await txt(t.page, '#trkMsg')), 'rastreio: limite de tentativas mostra "Muitas tentativas seguidas"');
  await t.ctx.close();
  t = await abre(b, { url: '/pedido.html?acompanhar=ab', acompanhar: () => json({ encontrado: false }) });
  ok(await t.page.evaluate(() => document.getElementById('conf').hidden), 'rastreio: código curto demais (ab) é ignorado e o formulário do pedido continua');
  await t.ctx.close();

  // ===== 7. Pedido: sucesso e falhas de rede =====
  t = await abre(b, {});
  await qtd(t.page, 5); await dados(t.page); await enviar(t.page);
  let ab = await t.page.evaluate(() => window.__open.slice());
  ok(ab.length === 1 && /wa\.me\/5586994144709/.test(ab[0]), 'pedido ok: abre o WhatsApp da loja');
  const msg = decodeURIComponent(ab[0].split('text=')[1] || '');
  ok(/Pedido:\* TQR-0042-ABCD/.test(msg) && /5× Açaí tradicional 300 ml/.test(msg) && /Total:\* R\$ 70,00/.test(msg) && /\(grátis\)/.test(msg), 'pedido ok: a mensagem leva código, itens, total R$ 70,00 e entrega grátis');
  const cr = t.calls.filter(c => c.fn === 'criar_pedido_v2')[0];
  ok(cr && cr.a.p_itens[0].quantidade === 5 && cr.a.p_whatsapp === '86999990000' && cr.a.p_aceite_lgpd === true && cr.a.p_modalidade === 'entrega_app', 'pedido ok: a criação leva itens, WhatsApp só com dígitos, aceite e modalidade');
  ok(await t.page.evaluate(() => !document.getElementById('conf').hidden && /TQR-0042-ABCD/.test(document.getElementById('confCod').textContent)), 'pedido ok: a tela de confirmação mostra o código');
  ok(t.errs.length === 0, 'pedido ok: sem erro de JavaScript ' + t.errs.join('|')); await t.ctx.close();

  for (const modo of ['rede', 'http500']) {
    t = await abre(b, { criar: modo });
    await qtd(t.page, 3); await dados(t.page); await enviar(t.page);
    ab = await t.page.evaluate(() => window.__open.slice());
    const m2 = decodeURIComponent((ab[0] || '').split('text=')[1] || '');
    ok(ab.length === 1 && /wa\.me/.test(ab[0]) && !/Pedido:\*/.test(m2) && /Total:\* R\$ 45,00/.test(m2), 'falha (' + modo + ') ao gravar: o WhatsApp abre do mesmo jeito, sem código, com o total certo (a venda não se perde)');
    ok(await t.page.evaluate(() => !document.getElementById('conf').hidden), 'falha (' + modo + ') ao gravar: a tela de confirmação aparece');
    ok(await t.page.evaluate(() => !document.querySelector('#orderForm button[type=submit]').disabled), 'falha (' + modo + ') ao gravar: o botão não fica travado');
    ok(t.errs.length === 0, 'falha (' + modo + ') ao gravar: sem erro de JavaScript ' + t.errs.join('|')); await t.ctx.close();
  }
  t = await abre(b, { simular: 'falha', criar: 'rede' });
  await qtd(t.page, 4); await dados(t.page); await enviar(t.page);
  ab = await t.page.evaluate(() => window.__open.slice());
  ok(ab.length === 1 && /Total:\* R\$ 61,99/.test(decodeURIComponent(ab[0].split('text=')[1] || '')), 'tudo fora do ar (simulação e criação): o WhatsApp abre com o total local R$ 61,99');
  await t.ctx.close();

  t = await abre(b, { criar: () => ({ status: 422, body: { message: 'estoque_insuficiente:Tropical:2' } }) });
  await qtd(t.page, 4); await dados(t.page); await enviar(t.page);
  ab = await t.page.evaluate(() => window.__open.slice());
  ok(ab.length === 0, 'estoque acabou no envio: nada é enviado ao WhatsApp');
  ok(/só temos 2 garrafas de Tropical/i.test(await txt(t.page, '#estqMsg')), 'estoque acabou no envio: avisa quanto sobrou');
  ok(await t.page.evaluate(() => !document.querySelector('#orderForm button[type=submit]').disabled), 'estoque acabou no envio: o botão volta a funcionar para ajustar');
  await t.ctx.close();

  // ===== 8. Campo-isca preenchido por robô: nada é gravado =====
  t = await abre(b, {});
  await dados(t.page); await t.page.evaluate(() => { document.querySelector('[name=site_url]').value = 'http://spam'; }); await enviar(t.page);
  ok(!t.calls.some(c => /^criar_pedido/.test(c.fn)), 'robô (campo-isca preenchido): nenhum pedido é gravado');
  await t.ctx.close();

  // ===== 9. Estoque de garrafas prontas (produto único com controle ligado): não deixa pedir mais do que existe =====
  t = await abre(b, { vit: { ...VIT, estoque: [{ produto_id: A, opcao_id: null, qtd: 2 }] }, simular: 'falha' });
  await qtd(t.page, 5);
  ok((await t.page.inputValue('#qty')) === '2', 'estoque: com 2 garrafas prontas, pedir 5 volta para 2 (veio ' + (await t.page.inputValue('#qty')) + ')');
  ok(/só temos 2 garrafas/i.test(await txt(t.page, '#estqMsg')), 'estoque: avisa "Só temos 2 garrafas prontas"');
  await t.ctx.close();

  await b.close(); srv.close();
  console.log(fails ? '\n' + fails + ' FALHA(S)' : '\nTUDO OK'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
