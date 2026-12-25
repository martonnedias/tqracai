/* Testes da revisão de segurança (parte do navegador): política de segurança (CSP), hash da biblioteca do painel, proteção contra
   moldura, limites de tamanho do formulário e entradas pela URL. Rodar:  node tests/revisao-seguranca.test.js
   (precisa do Playwright global e do Chromium; não toca no banco: tudo é simulado). TQR_RAIZ=<pasta> testa outra cópia do site. */
const { chromium } = require(require('child_process').execSync('readlink -f $(npm root -g)/playwright').toString().trim());
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = process.env.TQR_RAIZ ? path.resolve(process.env.TQR_RAIZ) : path.resolve(__dirname, '..'), PORT = 8796;
const TIPOS = { html: 'text/html', js: 'text/javascript', css: 'text/css', webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png', json: 'application/json' };
const srv = http.createServer((q, r) => {
  let f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!fs.existsSync(f)) { r.writeHead(404); return r.end('nf'); }
  r.writeHead(200, { 'content-type': TIPOS[f.split('.').pop()] || 'application/octet-stream' }); r.end(fs.readFileSync(f));
}).listen(PORT);
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const ler = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const csp = (html) => { const m = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)"/); return m ? m[1] : ''; };
const diretiva = (c, nome) => ((c.split(';').map(x => x.trim()).find(x => x.startsWith(nome + ' ')) || '').split(/\s+/).slice(1));
const SRI = 'sha384-dGnL7r9uccC9TdSdE05clTJ6esxMU42XBQ1/BWLzKQOBi7qR1aCMRIi0LzUmexIg';
const PUBLICAS = ['index.html', 'pedido.html', 'pontos.html', 'sobre.html', 'revenda.html', 'blog/index.html', 'blog/acai-no-pos-treino.html',
  'politicas/privacidade.html', 'politicas/termos.html', 'politicas/cookies.html', 'politicas/trocas-e-devolucoes.html'];

// ===== 1. conferência dos arquivos =====
for (const pg of PUBLICAS) {
  const h = ler(pg), c = csp(h), sc = diretiva(c, 'script-src');
  ok(c !== '', pg + ': tem política de segurança (CSP)');
  ok(c.includes("object-src 'none'") && c.includes("base-uri 'self'") && c.includes("form-action 'self'") && c.includes("default-src 'self'"), pg + ': CSP fecha plugins, base, formulários e o padrão');
  ok(!sc.includes("'unsafe-inline'") && !sc.includes("'unsafe-eval'") && !sc.includes('*'), pg + ': script-src sem unsafe-inline/eval/curinga');
  // todo <script> inline (sem atributos) precisa ter o hash liberado
  const faltando = [...h.matchAll(/<script>([\s\S]*?)<\/script>/g)].filter(m => !sc.includes("'sha256-" + crypto.createHash('sha256').update(m[1], 'utf8').digest('base64') + "'"));
  ok(faltando.length === 0, pg + ': todo script inline tem o hash liberado na CSP');
  ok(/<meta name="referrer" content="strict-origin-when-cross-origin">/.test(h), pg + ': política de referência definida');
}
for (const pg of ['admin/index.html', 'mestre/index.html']) {
  const h = ler(pg), c = csp(h);
  ok(c.includes("object-src 'none'") && c.includes("frame-src 'none'") && c.includes("base-uri 'self'"), pg + ': CSP do painel fecha plugins, molduras e base');
  ok(!/connect-src[^;]*https:(?!\/)/.test(c) && !/connect-src[^;]*\*/.test(c), pg + ': o painel só conversa com o Supabase (connect-src fechado)');
  ok(/<meta name="referrer" content="no-referrer">/.test(h), pg + ': painel não envia referência');
  ok(/id="antiframe"/.test(h) && /top\.location=self\.location/.test(h), pg + ': painel se recusa a abrir dentro de moldura (anti-clickjacking)');
  const tag = (h.match(/<script src="https:\/\/cdn\.jsdelivr\.net[^>]*>/) || [''])[0];
  ok(/@supabase\/supabase-js@2\.45\.0\//.test(tag) && /integrity="sha384-[A-Za-z0-9+\/]{64}"/.test(tag) && /crossorigin="anonymous"/.test(tag), pg + ': biblioteca do Supabase fixada na versão e com hash (SRI)');
  ok(pg !== 'admin/index.html' || tag.includes(SRI), pg + ': hash da biblioteca confere com o conferido na jsDelivr e na unpkg');
  ok(diretiva(c, 'script-src').filter(x => x.startsWith('https://cdn.jsdelivr.net')).every(x => x.includes('@2.45.0/')), pg + ': a CSP libera só o arquivo exato da biblioteca, não o CDN inteiro');
}
{ const p = ler('pedido.html'), campo = (n) => ((p.match(new RegExp('<(?:input|textarea)[^>]*name="' + n + '"[^>]*>')) || [''])[0].match(/maxlength="(\d+)"/) || [])[1];
  const lim = { nome: 80, rua: 140, bairro: 60, comp: 60, ref: 100, email: 120, obs: 400, whats: 20 };
  for (const k in lim) ok(+campo(k) === lim[k], 'pedido: campo "' + k + '" limitado a ' + lim[k] + ' caracteres (veio ' + campo(k) + ')'); }
{ const u = ler('supabase/functions/admin-usuarios/index.ts');
  ok(/if \(!temMfa\) throw new Erro\("mfa_nao_cadastrado"/.test(u) && /jwtAal\(token\) !== "aal2"/.test(u), 'função admin-usuarios: exige verificação em duas etapas sempre');
  const g = ler('supabase/functions/pagamentos/index.ts');
  ok(/iguais\(req\.headers\.get\("asaas-access-token"\)/.test(g) && !/asaas-access-token"\) !== WH_TOKEN/.test(g), 'função pagamentos: token do webhook comparado em tempo constante');
  ok(/mfa_necessario/.test(g), 'função pagamentos: ações do painel exigem aal2 de quem tem autenticador'); }

// ===== 2. no navegador =====
async function abre(b, url, resp = {}) {
  const ctx = await b.newContext({ viewport: { width: 1100, height: 800 } }); const page = await ctx.newPage(); const viol = [], errs = [], alerts = [];
  await page.addInitScript(() => { window.__viol = []; document.addEventListener('securitypolicyviolation', e => window.__viol.push(e.violatedDirective + ' ' + e.blockedURI)); });
  page.on('pageerror', e => errs.push(e.message)); page.on('dialog', d => { alerts.push(d.message()); d.dismiss(); });
  await page.route(/^(?!http:\/\/localhost:8796).*/, async r => {
    const u = r.request().url();
    if (u.includes('/rest/v1/rpc/')) { const fn = u.split('/rpc/')[1]; return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(resp[fn] === undefined ? null : resp[fn]) }); }
    r.abort();
  });
  await page.goto('http://localhost:' + PORT + '/' + url); await page.waitForTimeout(900);
  return { page, ctx, errs, alerts, viol: () => page.evaluate(() => window.__viol) };
}
(async () => {
  const b = await chromium.launch();
  for (const pg of PUBLICAS) {
    const s = await abre(b, pg); const v = await s.viol();
    ok(v.length === 0, pg + ': abre sem nenhuma violação da CSP ' + v.join('|'));
    ok(s.errs.length === 0, pg + ': abre sem erro de JavaScript ' + s.errs.join('|'));
    await s.ctx.close();
  }
  // a CSP está mesmo valendo: script injetado e script de outro site são barrados
  let s = await abre(b, 'index.html');
  await s.page.evaluate(() => { const x = document.createElement('script'); x.textContent = 'window.__invadido = 1'; document.body.appendChild(x);
    const y = document.createElement('script'); y.src = 'https://evil.example/x.js'; document.body.appendChild(y);
    const f = document.createElement('iframe'); f.src = 'https://evil.example/'; document.body.appendChild(f); });
  await s.page.waitForTimeout(400);
  ok(!(await s.page.evaluate(() => window.__invadido)), 'CSP: script inline injetado não executa');
  const v = (await s.viol()).join('|');
  ok(/script-src/.test(v) && v.includes('evil.example/x.js'), 'CSP: script de outro site é barrado');
  ok(/frame-src|default-src/.test(v) && v.includes('evil.example/'), 'CSP: moldura de outro site é barrada');
  await s.ctx.close();
  // entradas pela URL não viram HTML nem código
  const xss = '<img src=x onerror=alert(1)>';
  s = await abre(b, 'pedido.html?acompanhar=' + encodeURIComponent(xss) + '&cupom=' + encodeURIComponent(xss) + '&q=' + encodeURIComponent(xss) + '&sabor=' + encodeURIComponent(xss) + '&popup=ver');
  ok(s.alerts.length === 0 && (await s.page.locator('img[src="x"]').count()) === 0, 'URL: parâmetros acompanhar/cupom/q/sabor com HTML não viram código nem imagem');
  ok(s.errs.length === 0, 'URL: sem erro de JavaScript com parâmetros malucos ' + s.errs.join('|'));
  await s.ctx.close();
  s = await abre(b, 'pedido.html?acompanhar=TQR-0001-ABCD');
  ok(s.errs.length === 0 && s.alerts.length === 0, 'URL: acompanhar com código válido continua funcionando');
  await s.ctx.close();
  // texto vindo do servidor (config, vitrine) com HTML aparece como texto
  s = await abre(b, 'index.html', { obter_config_publica: { whatsapp: '5586999990000', aviso: xss, formas_pagamento: [{ id: 'pix', nome: xss, instrucoes: xss }], bairros: [{ id: 'b1', nome: xss, taxa: 3 }], contador: 5 },
    obter_vitrine: { produtos: [{ id: 'p1', nome: xss, descricao: xss, preco: 10, foto_url: 'javascript:alert(2)', no_site: true }], promocoes: [], categorias: [], personalizacao: [], estoque: [] } });
  ok(s.alerts.length === 0 && (await s.page.locator('img[src="x"]').count()) === 0, 'servidor: HTML em aviso/produto/bairro/pagamento vira texto, sem executar');
  await s.ctx.close();
  await b.close(); srv.close();
  console.log(fails ? 'FALHOU ' + fails : 'TUDO OK'); process.exit(fails ? 1 : 0);
})();
