/* Preços: quem manda é o painel.
   1) Nenhuma fonte (templates, blocos, geradores, JS) tem preço escrito à mão: a única cópia é o bloco "precos" de temas/acai/tema.json.
   2) Todo preço das páginas geradas é derivado dessa reserva (nada de R$ 42 perdido num artigo).
   3) Com o banco respondendo valores DIFERENTES, home, blog, Termos e mensagens de WhatsApp mostram os do painel; sem resposta, a reserva.
   Rodar:  node tests/precos.test.js     (Playwright global; tudo simulado, sem rede) */
const { chromium } = require(require('child_process').execSync('readlink -f $(npm root -g)/playwright').toString().trim());
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..'), PORT = 8830;
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const ler = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

/* ===== 1) fontes sem preço escrito à mão ===== */
const lista = d => fs.readdirSync(path.join(ROOT, d)).map(f => d + '/' + f);
const FONTES = [...lista('temas/acai/blocos'), ...lista('temas/_comum/blocos'), ...lista('temas/base'), 'temas/acai/tema.json', 'temas/gerar_site.py',
  'blog/gerar_blog.py', 'politicas/gerar_politicas.py', 'site.js', 'popup-site.js', 'prova-social.js', 'precos-site.js', 'efeitos.js', 'marca-site.js']
  .filter(f => fs.existsSync(path.join(ROOT, f)) && fs.statSync(path.join(ROOT, f)).isFile());
// "a cada R$ 1" em pontos.html é a regra de pontos (configurada em outro lugar), não um preço de produto
const SEM_PRECO = /R\$\s?\d|\b16[.,]99\b/;
const achados = [];
FONTES.filter(f => !/\/pontos\.html$/.test(f)).forEach(f => ler(f).split('\n').forEach((l, i) => { if (SEM_PRECO.test(l) && !/^\s*"precos":/.test(l)) achados.push(f + ':' + (i + 1)); })); // a linha "precos" de tema.json é a reserva única
ok(achados.length === 0, 'nenhuma fonte tem preço escrito à mão' + (achados.length ? ' (achei: ' + achados.slice(0, 6).join(', ') + ')' : ''));
const P = JSON.parse(ler('temas/acai/tema.json')).precos;
ok(P && P.combo === 45 && P.combo_q === 3, 'a reserva única (temas/acai/tema.json > precos) tem o combo de 3 a R$ 45');

/* ===== 2) toda página gerada só usa valores derivados da reserva ===== */
const brl = (v, c) => { const s = 'R$ ' + v.toFixed(2).replace('.', ','); return c ? s : s.replace(',00', ''); };
const permitidos = new Set(['R$ 1']); // regra de pontos
const sub = P.un * P.combo_q;
[P.un, P.combo, P.combo / P.combo_q, sub, sub - P.combo, P.faixa, P.faixa_min * P.faixa].forEach(v => { permitidos.add(brl(v, true)); permitidos.add(brl(v, false)); });
permitidos.add('R$ ' + Math.floor(P.faixa)); permitidos.add('R$ ' + Math.ceil(P.un)); // faixa de preço "R$ 14–17" (o 17 não leva "R$")
const PAGINAS = [...fs.readdirSync(ROOT).filter(f => f.endsWith('.html')), ...lista('blog').filter(f => f.endsWith('.html')), ...lista('politicas').filter(f => f.endsWith('.html'))];
const fora = [];
PAGINAS.forEach(f => (ler(f).match(/R\$ ?\d[\d.,]*/g) || []).forEach(t => { t = t.replace(/[.,]+$/, '').replace('R$', 'R$ ').replace(/ +/, ' '); if (!permitidos.has(t)) fora.push(f + ' ' + t); }));
ok(fora.length === 0, 'páginas geradas: todo preço vem da reserva' + (fora.length ? ' (fora: ' + fora.slice(0, 5).join('; ') + ')' : ''));
ok(!PAGINAS.some(f => /R\$ ?42\b/.test(ler(f))), 'nenhuma página fala em R$ 42');
const semMarcador = PAGINAS.filter(f => /\[\[p\.|\{\{p\./.test(ler(f)));
ok(semMarcador.length === 0, 'nenhum marcador de preço ficou sem trocar' + (semMarcador.length ? ' em ' + semMarcador.join(', ') : ''));
['blog/acai-para-o-calor-de-teresina.html', 'politicas/termos.html'].forEach(f => ok(/data-v="combo-total"/.test(ler(f)) && /precos-site\.js\?v=/.test(ler(f)), f + ': preço do combo marcado e precos-site.js carregado'));

/* ===== 3) o painel manda (e a reserva vale sem banco) ===== */
const TIPOS = { html: 'text/html', js: 'text/javascript', css: 'text/css', webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png', woff2: 'font/woff2' };
const srv = http.createServer((q, r) => {
  const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end('nf'); }
  r.writeHead(200, { 'content-type': TIPOS[f.split('.').pop()] || 'application/octet-stream' }); r.end(fs.readFileSync(f));
}).listen(PORT);
const A = '11111111-1111-1111-1111-111111111111';
const VIT = { categorias: [], personalizacao: [], estoque: [], produtos: [{ id: A, nome: 'Açaí tradicional 300 ml', preco: 18.5, no_site: true }],
  promocoes: [{ id: 'c1', tipo: 'combo', nome: 'Combo 3', titulo: 'Combo 3', regra: { preco: 39.9, itens: [{ produto_id: A, qtd: 3 }] } },
    { id: 'f1', tipo: 'faixa_quantidade', nome: '5+', titulo: '5+', frete_gratis: true, regra: { produto_id: A, min: 5, preco_unit: 12 } }] };

async function abre(browser, url, vitrine) {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 } }), page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.route(/^(?!http:\/\/localhost:8830).*/, r => {
    const u = r.request().url();
    if (!u.includes('/rest/v1/rpc/')) return r.abort();
    const h = { 'access-control-allow-origin': '*' }, fn = u.split('/rpc/')[1];
    if (fn === 'obter_vitrine') return vitrine ? r.fulfill({ status: 200, contentType: 'application/json', headers: h, body: JSON.stringify(VIT) }) : r.fulfill({ status: 500, contentType: 'application/json', headers: h, body: '{}' });
    return r.fulfill({ status: 200, contentType: 'application/json', headers: h, body: fn === 'obter_config_publica' ? '{"whatsapp":"5586994144709"}' : 'null' });
  });
  await page.goto('http://localhost:' + PORT + '/' + url); await page.waitForTimeout(1200);
  const t = sel => page.evaluate(s => Array.from(document.querySelectorAll(s)).map(e => e.textContent.trim()), sel);
  return { page, ctx, errs, t };
}
(async () => {
  const b = await chromium.launch();
  for (const [vit, nome] of [[true, 'com o painel (valores diferentes da reserva)'], [false, 'sem banco (reserva)']]) {
    const esp = vit ? { combo: 'R$ 39,90', comboC: 'R$ 39,90', un: 'R$ 18,50', faixa: 'R$ 12', faixaTot: 'R$ 60,00', msg: 'Combo 3 por R$ 39,90', kit: 'R$ 12 cada' }
      : { combo: 'R$ 45', comboC: 'R$ 45,00', un: 'R$ 16,99', faixa: 'R$ 14', faixaTot: 'R$ 70,00', msg: 'Combo 3 por R$ 45', kit: 'R$ 14 cada' };
    // home
    let x = await abre(b, 'index.html', vit);
    const ct = await x.t('[data-v="combo-total"]');
    ok(ct.length > 0 && ct.every(v => v === esp.combo), nome + ' | home: combo = ' + esp.combo + ' (veio ' + ct.join(',') + ')');
    ok((await x.t('[data-v="faixa-un"]')).every(v => v === esp.faixa), nome + ' | home: preço da faixa = ' + esp.faixa);
    await x.page.evaluate(() => { ['combo', 'kit'].forEach(k => { const a = document.createElement('a'); a.dataset.wa = k; a.id = 'wa-' + k; document.body.appendChild(a); }); window.TQR_relink(); });
    const href = async k => decodeURIComponent(await x.page.getAttribute('#wa-' + k, 'href'));
    ok((await href('combo')).includes(esp.msg), nome + ' | WhatsApp do combo diz "' + esp.msg + '"');
    ok((await href('kit')).includes(esp.kit), nome + ' | WhatsApp do kit diz "' + esp.kit + '"');
    ok(x.errs.length === 0, nome + ' | home: sem erro de JavaScript ' + x.errs.join('|')); await x.ctx.close();
    // blog e Termos (não carregam o site.js: usam o precos-site.js)
    for (const pg of ['blog/acai-para-o-calor-de-teresina.html', 'blog/acai-no-pos-treino.html', 'politicas/termos.html']) {
      x = await abre(b, pg, vit);
      const todos = await x.page.evaluate(() => Array.from(document.querySelectorAll('[data-v]')).map(e => e.dataset.v + '=' + e.textContent.trim()));
      if (/calor-de-teresina|termos/.test(pg)) {
        ok(todos.includes('combo-total=' + esp.comboC), nome + ' | ' + pg + ': total do combo ' + esp.comboC);
        ok(todos.includes('un=' + esp.un), nome + ' | ' + pg + ': garrafa avulsa ' + esp.un);
        ok(todos.includes('faixa-un=' + (vit ? 'R$ 12,00' : 'R$ 14,00')), nome + ' | ' + pg + ': preço da faixa');
      }
      if (/calor-de-teresina/.test(pg)) ok(todos.includes('faixa-total=' + esp.faixaTot), nome + ' | ' + pg + ': total da faixa ' + esp.faixaTot);
      ok(x.errs.length === 0, nome + ' | ' + pg + ': sem erro de JavaScript ' + x.errs.join('|')); await x.ctx.close();
    }
  }
  await b.close(); srv.close();
  console.log(fails ? fails + ' FALHA(S)' : 'TUDO OK'); process.exit(fails ? 1 : 0);
})();
