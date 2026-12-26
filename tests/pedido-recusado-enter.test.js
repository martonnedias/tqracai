/* Dois defeitos do envio do pedido (pedido.html), achados na revisão de código:
   1) Pedido RECUSADO pelo banco (erro 4xx, ex.: cupom ou dado inválido) mostrava "pedido enviado" e abria o WhatsApp, mas nada entrava no painel.
      Agora: mostra o aviso, não abre o WhatsApp e deixa corrigir. Falha de rede ou erro 5xx continuam abrindo o WhatsApp (a venda não se perde).
   2) Apertar Enter no campo de cupom ou de quantidade enviava o pedido antes da etapa de pagamento. Agora o Enter só avança de etapa.
   Tudo simulado (as chamadas /rest/v1/rpc/ são respondidas aqui); nenhum pedido de verdade é criado.
   Rodar:  node tests/pedido-recusado-enter.test.js     (Playwright global) */
const { chromium } = require(require('child_process').execSync('readlink -f $(npm root -g)/playwright').toString().trim());
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..'), PORT = 8831, BASE = 'http://localhost:' + PORT;
const TIPOS = { html: 'text/html', js: 'text/javascript', css: 'text/css', webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png' };
const srv = http.createServer((q, r) => {
  const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end('nf'); }
  r.writeHead(200, { 'content-type': TIPOS[f.split('.').pop()] || 'application/octet-stream' }); r.end(fs.readFileSync(f));
}).listen(PORT);
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const A = '11111111-1111-1111-1111-111111111111';
const VIT = { categorias: [], personalizacao: [], estoque: [], produtos: [{ id: A, nome: 'Açaí tradicional 300 ml', preco: 16.99, no_site: true }], promocoes: [] };
const CFG = { modo_cardapio: 'garrafa', pontos_por_real: 1, pontos_por_brinde: 170, whatsapp: '5586994144709', horario_abre: '00:00', horario_fecha: '23:59', pedido_min: 1, pedido_max: 99, contador: 10,
  formas_pagamento: [{ id: 'pix', nome: 'Pix', ativo: true }, { id: 'cartao', nome: 'Cartão', ativo: true }] };
const H = { 'access-control-allow-origin': '*' };

async function abre(browser, criar) {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 } }), page = await ctx.newPage(), calls = [], errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await ctx.addInitScript(() => { window.__open = []; window.open = function (u) { window.__open.push(u); return null; }; });
  await page.route(/^(?!http:\/\/localhost:8831).*/, r => {
    const u = r.request().url();
    if (!u.includes('/rest/v1/rpc/')) return r.abort();
    const fn = u.split('/rpc/')[1], a = JSON.parse(r.request().postData() || '{}'); calls.push({ fn, a });
    const resp = (status, body) => r.fulfill({ status, contentType: 'application/json', headers: H, body: JSON.stringify(body) });
    if (fn === 'obter_vitrine') return resp(200, VIT);
    if (fn === 'obter_config_publica') return resp(200, CFG);
    if (fn === 'simular_pedido' || fn === 'simular_pedido_v3') return resp(500, { message: 'indisponivel' });
    if (fn === 'criar_pedido_v2' || fn === 'criar_pedido_v3') return criar === 'recusa' ? resp(400, { message: 'cupom_invalido' })
      : criar === 'limite' ? resp(400, { message: 'muitos_pedidos' }) : criar === 'http500' ? resp(500, { message: 'erro interno' })
      : resp(200, [{ pedido_codigo: 'TQR-0042-ABCD', pedido_total: 50.97 }]);
    return resp(200, null);
  });
  await page.goto(BASE + '/pedido.html'); await page.waitForTimeout(1200);
  return { ctx, page, calls, errs };
}
async function dados(page) {
  await page.evaluate(() => { const set = (sel, v) => { const e = document.querySelector(sel); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); };
    set('#whats', '86999990000'); set('[name=nome]', 'Ana Teste'); set('[name=rua]', 'Rua A, 10'); set('[name=bairro]', 'Jóquei'); });
}
const enviar = async page => { await page.evaluate(() => document.getElementById('orderForm').requestSubmit()); await page.waitForTimeout(1500); };
const criou = t => t.calls.some(c => /^criar_pedido/.test(c.fn));
const painelVisivel = (page, n) => page.evaluate(n => !document.getElementById('pnl' + n).hidden, n);

(async () => {
  const b = await chromium.launch();

  // ===== 1. Pedido recusado pelo banco =====
  for (const [modo, msg] of [['recusa', 'cupom recusado (400)'], ['limite', 'limite de pedidos (400)']]) {
    const t = await abre(b, modo);
    await dados(t.page); await enviar(t.page);
    const ab = await t.page.evaluate(() => window.__open.slice());
    ok(ab.length === 0, msg + ': NÃO abre o WhatsApp (o pedido não entrou no painel)');
    ok(await t.page.evaluate(() => document.getElementById('conf').hidden), msg + ': NÃO mostra a tela de pedido enviado');
    ok(await t.page.evaluate(() => { const m = document.getElementById('estqMsg'); return !!m && !m.hidden && m.textContent.trim().length > 10; }), msg + ': mostra um aviso para a pessoa');
    ok(await t.page.evaluate(() => !document.querySelector('#orderForm button[type=submit]').disabled), msg + ': o botão não fica travado');
    ok(t.errs.length === 0, msg + ': sem erro de JavaScript ' + t.errs.join('|')); await t.ctx.close();
  }
  { // erro interno do servidor (5xx): a venda não se perde, o WhatsApp abre
    const t = await abre(b, 'http500');
    await dados(t.page); await enviar(t.page);
    ok((await t.page.evaluate(() => window.__open.length)) === 1, 'erro 500: o WhatsApp abre do mesmo jeito');
    await t.ctx.close();
  }

  // ===== 2. Enter não envia o pedido antes do pagamento =====
  for (const campo of ['#qty', '#cupom']) {
    const t = await abre(b, 'ok');
    await dados(t.page);
    if (campo === '#cupom') { await t.page.click('#stp2'); await t.page.waitForTimeout(100); }
    await t.page.focus(campo); await t.page.keyboard.press('Enter'); await t.page.waitForTimeout(1200);
    ok(!criou(t), 'Enter em ' + campo + ': NÃO cria o pedido');
    ok((await t.page.evaluate(() => window.__open.length)) === 0, 'Enter em ' + campo + ': NÃO abre o WhatsApp');
    ok(await t.page.evaluate(() => document.getElementById('conf').hidden), 'Enter em ' + campo + ': NÃO mostra pedido enviado');
    ok(!(await painelVisivel(t.page, 4)), 'Enter em ' + campo + ': não pula direto para o pagamento');
    ok(t.errs.length === 0, 'Enter em ' + campo + ': sem erro de JavaScript ' + t.errs.join('|')); await t.ctx.close();
  }
  { // na última etapa (pagamento) o botão Finalizar continua enviando
    const t = await abre(b, 'ok');
    await dados(t.page);
    await t.page.click('#stp4'); await t.page.waitForTimeout(200);
    ok(await painelVisivel(t.page, 4), 'chega na etapa de pagamento pelas abas');
    await t.page.click('#orderForm button[type=submit]'); await t.page.waitForTimeout(1500);
    ok(criou(t) && (await t.page.evaluate(() => window.__open.length)) === 1, 'na etapa de pagamento: Finalizar cria o pedido e abre o WhatsApp');
    await t.ctx.close();
  }

  await b.close(); srv.close();
  console.log(fails ? fails + ' FALHA(S)' : 'TUDO OK'); process.exit(fails ? 1 : 0);
})();
