/* Testes do rastreio do pedido (site.js, tela "Acompanhe seu pedido") com o código novo e com o limite de tentativas.
   Rodar:  node tests/rastreio-limites.test.js     (precisa do Playwright global e do Chromium; o banco é simulado) */
const { chromium } = require(require('child_process').execSync('readlink -f $(npm root -g)/playwright').toString().trim());
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..'), PORT = 8796;
const TIPOS = { html: 'text/html', js: 'text/javascript', css: 'text/css', webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png', json: 'application/json' };
const srv = http.createServer((q, r) => {
  let f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!fs.existsSync(f)) { r.writeHead(404); return r.end('nf'); }
  r.writeHead(200, { 'content-type': TIPOS[f.split('.').pop()] || 'application/octet-stream' }); r.end(fs.readFileSync(f));
}).listen(PORT);
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const CODIGO = 'TQR-0038-K7M2';

async function abre(browser, resposta) {
  const ctx = await browser.newContext({ viewport: { width: 420, height: 800 } });
  await ctx.addInitScript(c => { try { localStorage.setItem('tqr_last', JSON.stringify({ c, w: '86999990001', t: Date.now() })); } catch (e) {} }, CODIGO);
  const page = await ctx.newPage(); const calls = [], errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.route(/^(?!http:\/\/localhost:8796).*/, async r => {
    const u = r.request().url();
    if (u.includes('/rest/v1/rpc/')) {
      const fn = u.split('/rpc/')[1]; calls.push({ fn, a: JSON.parse(r.request().postData() || '{}') });
      const h = { 'access-control-allow-origin': '*' };
      if (fn === 'acompanhar_pedido') return r.fulfill({ status: resposta.status, contentType: 'application/json', headers: h, body: JSON.stringify(resposta.body) });
      return r.fulfill({ status: 200, contentType: 'application/json', headers: h, body: 'null' });
    }
    r.abort();
  });
  await page.goto('http://localhost:' + PORT + '/pedido.html?acompanhar=' + CODIGO); await page.waitForTimeout(1200);
  return { page, ctx, calls, errs };
}

(async () => {
  const b = await chromium.launch();
  // 1) banco responde "muitas tentativas": o cliente vê um aviso claro, não o de falta de conexão
  let s = await abre(b, { status: 400, body: { code: 'P0001', message: 'muitas_tentativas' } });
  const msg = (await s.page.locator('#trkMsg').textContent()) || '';
  ok(/Muitas tentativas/.test(msg) && !/conexão/.test(msg), 'limite: mostra "Muitas tentativas… aguarde" e não "conexão" (' + msg.trim().slice(0, 50) + ')');
  ok(s.calls.some(c => c.fn === 'acompanhar_pedido' && c.a.p_codigo === CODIGO), 'limite: o código novo (com sufixo) vai inteiro para o banco');
  ok(s.errs.length === 0, 'limite: sem erro de JavaScript'); await s.ctx.close();

  // 2) outro erro qualquer continua com a mensagem de conexão
  s = await abre(b, { status: 500, body: { message: 'falhou' } });
  ok(/conexão/.test((await s.page.locator('#trkMsg').textContent()) || ''), 'erro comum: continua avisando de conexão');
  await s.ctx.close();

  // 3) pedido com código novo encontrado: aparece a etapa e nenhuma mensagem de erro
  s = await abre(b, { status: 200, body: { encontrado: true, codigo: CODIGO, status: 'preparando', retirada: false, forma_pagamento: 'pix', total: 33.98, criado_em: new Date().toISOString(), eventos: [{ status: 'pendente', em: new Date().toISOString() }] } });
  const m3 = (await s.page.locator('#trkMsg').textContent()) || '';
  ok(/Atualiza sozinho/.test(m3) && !/conexão|Não encontramos|Muitas/.test(m3), 'código novo: pedido encontrado, sem mensagem de erro (' + m3.trim().slice(0, 40) + ')');
  ok(await s.page.locator('#trkList li').count() === 4, 'código novo: mostra as 4 etapas do pedido');
  ok((await s.page.locator('#confCod').textContent()).includes(CODIGO), 'código novo: o código aparece na tela');
  ok(s.errs.length === 0, 'código novo: sem erro de JavaScript'); await s.ctx.close();

  await b.close(); srv.close();
  console.log(fails ? fails + ' FALHA(S)' : 'TUDO CERTO'); process.exit(fails ? 1 : 0);
})();
