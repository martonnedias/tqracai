/* Bloco "Sua sacola" da tela de pedido: cada item na sua linha (um embaixo do outro), com a quantidade.
   Rodar:  node tests/sacola-itens.test.js     (Playwright global; tudo simulado) */
const { chromium } = require(require('child_process').execSync('readlink -f $(npm root -g)/playwright').toString().trim());
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..'), PORT = 8798;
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

const VIT2 = { ...VIT, produtos: [...VIT.produtos, { id: '22222222-2222-2222-2222-222222222222', nome: 'Água mineral', preco: 3, no_site: false, sugerir_venda: true, sugerir: true }] };

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1100, height: 900 } }); const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.route(/^(?!http:\/\/localhost:8798).*/, async r => {
    const u = r.request().url();
    if (!u.includes('/rest/v1/rpc/')) return r.abort();
    const fn = u.split('/rpc/')[1], h = { 'access-control-allow-origin': '*' };
    const corpo = fn === 'obter_vitrine' ? VIT2 : fn === 'obter_config_publica' ? CFG : fn === 'cliente_cadastrado' ? false : null;
    return r.fulfill({ status: 200, contentType: 'application/json', headers: h, body: JSON.stringify(corpo) });
  });
  await page.goto('http://localhost:' + PORT + '/pedido.html'); await page.waitForTimeout(1300);
  await page.evaluate(() => { const q = document.getElementById('qty'); q.value = 3; q.dispatchEvent(new Event('input', { bubbles: true })); q.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForTimeout(400);
  ok(await page.evaluate(() => document.getElementById('sumQty').tagName) === 'UL', 'sacola: os itens ficam numa lista (um embaixo do outro)');
  const itens = await page.locator('#sumQty li').allTextContents();
  ok(itens.length >= 1 && itens.every(t => /×/.test(t) || /Nenhum/.test(t)), 'sacola: cada linha traz quantidade e nome (' + itens.join(' | ') + ')');
  ok(!itens.some(t => t.includes(' · ')), 'sacola: nenhuma linha junta vários itens com ponto');
  ok((await page.locator('#sumBox .sum-line span').allTextContents()).includes('Subtotal') && /R\$/.test(await page.locator('#sumSub').textContent()), 'sacola: o valor aparece na linha "Subtotal"');
  ok(await page.locator('#sumTotal').count() === 1 && await page.locator('#sumShip').count() === 1 && await page.locator('#sumDisc').count() === 1, 'sacola: desconto, entrega e total continuam');
  // vários itens: acrescenta uma sugestão e confere que viram duas linhas, uma embaixo da outra
  await page.locator('.up-add').first().evaluate(e => e.click()); await page.waitForTimeout(500);
  const dois = await page.locator('#sumQty li').allTextContents();
  ok(dois.length === 2 && /^3× /.test(dois[0]) && /^1× Água/.test(dois[1]), 'sacola: com 2 itens, 2 linhas separadas (' + dois.join(' | ') + ')');
  const ys = await page.locator('#sumQty li').evaluateAll(l => l.map(e => e.getBoundingClientRect().top));
  ok(ys.length === 2 && ys[1] > ys[0], 'sacola: o segundo item fica embaixo do primeiro');
  ok(errs.length === 0, 'sacola: sem erro de JavaScript ' + errs.join('|'));
  if (process.env.SHOT) await page.locator('#sumBox').screenshot({ path: process.env.SHOT });
  await b.close(); srv.close();
  console.log(fails ? 'FALHOU ' + fails : 'TUDO OK'); process.exit(fails ? 1 : 0);
})();
