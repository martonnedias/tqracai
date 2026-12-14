/* Envio do pedido no site: quais funções do banco são chamadas.
   Garante que o site NÃO usa mais as funções antigas (criar_pedido v1) e que, sem vitrine, o WhatsApp abre do mesmo jeito.
   Rodar:  node tests/pedido-funcoes.test.js     (Playwright global; tudo simulado, não cria pedido de verdade) */
const { chromium } = require(require('child_process').execSync('readlink -f $(npm root -g)/playwright').toString().trim());
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..'), PORT = 8797;
const TIPOS = { html: 'text/html', js: 'text/javascript', css: 'text/css', webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png' };
const srv = http.createServer((q, r) => {
  let f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end('nf'); }
  r.writeHead(200, { 'content-type': TIPOS[f.split('.').pop()] || 'application/octet-stream' }); r.end(fs.readFileSync(f));
}).listen(PORT);
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const A = '11111111-1111-1111-1111-111111111111';
const VIT = { categorias: [], produtos: [{ id: A, nome: 'Açaí tradicional 300 ml', preco: 16.99, no_site: true }], promocoes: [], personalizacao: [], estoque: [] };
const CFG = { modo_cardapio: 'garrafa', pontos_por_real: 1, pontos_por_brinde: 170, whatsapp: '5586994144709', horario_abre: '00:00', horario_fecha: '23:59', pedido_min: 1, pedido_max: 99, contador: 10, formas_pagamento: [{ id: 'pix', nome: 'Pix', ativo: true }, { id: 'cartao', nome: 'Cartão', ativo: true }] };

async function enviaPedido(browser, vitrineOk) {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 } }); const page = await ctx.newPage(); const calls = [], errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await ctx.addInitScript(() => { window.__open = []; window.open = function (u) { window.__open.push(u); return null; }; });
  await page.route(/^(?!http:\/\/localhost:8797).*/, async r => {
    const u = r.request().url();
    if (!u.includes('/rest/v1/rpc/')) return r.abort();
    const fn = u.split('/rpc/')[1], a = JSON.parse(r.request().postData() || '{}'); calls.push({ fn, a });
    const h = { 'access-control-allow-origin': '*' };
    if (fn === 'obter_vitrine') return vitrineOk ? r.fulfill({ status: 200, contentType: 'application/json', headers: h, body: JSON.stringify(VIT) }) : r.fulfill({ status: 500, contentType: 'application/json', headers: h, body: '{"message":"indisponivel"}' });
    const corpo = fn === 'obter_config_publica' ? CFG : fn === 'criar_pedido_v2' || fn === 'criar_pedido_v3' ? [{ pedido_codigo: 'TQR-0001-ABCD', pedido_total: 50.97 }] : fn === 'cliente_cadastrado' ? false : null;
    return r.fulfill({ status: 200, contentType: 'application/json', headers: h, body: JSON.stringify(corpo) });
  });
  await page.goto('http://localhost:' + PORT + '/pedido.html'); await page.waitForTimeout(1300);
  await page.evaluate(() => { // os campos ficam nas etapas 3 e 4 (escondidas): preenche direto, como o navegador faria
    const set = (sel, v) => { const e = document.querySelector(sel); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); };
    set('#whats', '86999990000'); set('[name=nome]', 'Ana Teste'); set('[name=rua]', 'Rua A, 10'); set('[name=bairro]', 'Jóquei');
  });
  await page.evaluate(() => document.getElementById('orderForm').requestSubmit()); await page.waitForTimeout(1500);
  const abriu = await page.evaluate(() => window.__open.slice());
  await ctx.close(); return { calls, abriu, errs };
}

(async () => {
  const b = await chromium.launch();
  let r = await enviaPedido(b, true);
  ok(r.calls.some(c => c.fn === 'criar_pedido_v2' && Array.isArray(c.a.p_itens) && c.a.p_itens[0].produto_id === A), 'com vitrine: o pedido é criado pela criar_pedido_v2, com os itens');
  ok(!r.calls.some(c => c.fn === 'criar_pedido'), 'com vitrine: a função antiga criar_pedido (v1) não é chamada');
  ok(r.abriu.length === 1 && /wa\.me|whatsapp/.test(r.abriu[0]) && r.abriu[0].includes('TQR-0001-ABCD'), 'com vitrine: o WhatsApp abre com o código do pedido');
  ok(r.errs.length === 0, 'com vitrine: sem erro de JavaScript ' + r.errs.join('|'));
  r = await enviaPedido(b, false);
  ok(!r.calls.some(c => c.fn === 'criar_pedido' || c.fn === 'criar_pedido_v2' || c.fn === 'criar_pedido_v3'), 'sem vitrine: nenhuma função de criação é chamada (a antiga foi desligada)');
  ok(r.abriu.length === 1 && /wa\.me|whatsapp/.test(r.abriu[0]) && !r.abriu[0].includes('TQR-0001'), 'sem vitrine: o WhatsApp abre do mesmo jeito, sem código de pedido');
  ok(r.errs.length === 0, 'sem vitrine: sem erro de JavaScript ' + r.errs.join('|'));
  await b.close(); srv.close();
  console.log(fails ? 'FALHOU ' + fails : 'TUDO OK'); process.exit(fails ? 1 : 0);
})();
