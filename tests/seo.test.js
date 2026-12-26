/* Teste de SEO das páginas públicas (sem rede, sem navegador): title, description, canonical, JSON-LD, sitemap, robots, llms.txt.
   Rodar:  node tests/seo.test.js */
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const ler = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const BASE = JSON.parse(ler('loja.json')).url;

const PAGINAS = ['index.html', 'sobre.html', 'pontos.html', 'revenda.html', 'pedido.html', 'blog/index.html',
  ...fs.readdirSync(path.join(ROOT, 'blog')).filter(f => f.endsWith('.html') && f !== 'index.html').map(f => 'blog/' + f),
  ...fs.readdirSync(path.join(ROOT, 'politicas')).filter(f => f.endsWith('.html')).map(f => 'politicas/' + f)];
const urlDe = f => BASE + (f === 'index.html' ? '' : f === 'blog/index.html' ? 'blog/' : f);
const noindex = h => /<meta name="robots" content="[^"]*noindex/i.test(h);
const attr = (h, re) => (h.match(re) || [])[1];
const esc = t => t.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'");

const titulos = new Map(), descricoes = new Map();
for (const f of PAGINAS) {
  const h = ler(f);
  const t = esc(attr(h, /<title>(.*?)<\/title>/s) || ''), d = esc(attr(h, /<meta name="description" content="(.*?)">/s) || '');
  ok(t.length >= 15 && t.length <= 70, `${f}: title com 15 a 70 caracteres (${t.length})`);
  ok(d.length >= 50 && d.length <= 175, `${f}: description com 50 a 175 caracteres (${d.length})`);
  ok(!titulos.has(t), `${f}: title único`); titulos.set(t, f);
  ok(!descricoes.has(d), `${f}: description única`); descricoes.set(d, f);
  ok(attr(h, /<link rel="canonical" href="(.*?)"/) === urlDe(f), `${f}: canonical = ${urlDe(f)}`);
  ok(/<html lang="pt-BR"/.test(h), `${f}: lang pt-BR`);
  ok(new RegExp(`hreflang="pt-BR" href="${urlDe(f).replace(/[.\/]/g, '\\$&')}"`).test(h), `${f}: hreflang pt-BR aponta para si mesma`);
  ok((h.match(/<h1[\s>]/g) || []).length === 1, `${f}: um único h1`);
  ok(!/<img\b(?![^>]*\balt=)[^>]*>/.test(h), `${f}: toda imagem tem atributo alt`);
  ok(/<meta property="og:image" content="https:\/\//.test(h), `${f}: og:image absoluto`);
  ok(attr(h, /<meta property="og:url" content="(.*?)"/) === urlDe(f), `${f}: og:url igual ao canonical`);
  const blocos = [...h.matchAll(/<script type="application\/ld\+json">\s*(.*?)\s*<\/script>/gs)].map(m => m[1]);
  let validos = true; for (const b of blocos) { try { const j = JSON.parse(b); if (j['@context'] !== 'https://schema.org') validos = false; } catch (e) { validos = false; } }
  if (f !== 'pedido.html') ok(blocos.length >= 1 && validos, `${f}: JSON-LD presente, parseável e com @context schema.org`);
}

// pedido.html: noindex e fora do sitemap
ok(noindex(ler('pedido.html')), 'pedido.html: noindex');
for (const f of PAGINAS) if (f !== 'pedido.html') ok(!noindex(ler(f)), `${f}: indexável`);

// Sitemap: só páginas que existem, sem noindex, e todas as indexáveis estão nele
const sm = ler('sitemap.xml'); const locs = [...sm.matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1]);
ok(locs.length === new Set(locs).size, 'sitemap: sem URL repetida');
for (const u of locs) {
  ok(u.startsWith(BASE), `sitemap: ${u} usa o domínio da loja`);
  let rel = u.slice(BASE.length); if (rel === '' || rel.endsWith('/')) rel += 'index.html';
  ok(fs.existsSync(path.join(ROOT, rel)), `sitemap: ${rel} existe`);
  ok(!noindex(ler(rel)), `sitemap: ${rel} não é noindex`);
}
for (const f of PAGINAS.filter(f => f !== 'pedido.html')) ok(locs.includes(urlDe(f)), `sitemap lista ${f}`);

// robots.txt e llms.txt
const rb = ler('robots.txt');
ok(rb.includes('Sitemap: ' + BASE + 'sitemap.xml'), 'robots.txt aponta para o sitemap');
ok(/Disallow: \/admin\//.test(rb) && !/^Disallow: \/\s*$/m.test(rb), 'robots.txt bloqueia o painel e não bloqueia o site todo');
const llms = ler('llms.txt');
ok(/^# /.test(llms), 'llms.txt começa com título');
for (const m of llms.matchAll(/\]\((https?:\/\/[^)]+)\)/g)) {
  if (!m[1].startsWith(BASE)) continue;
  let rel = m[1].slice(BASE.length) || 'index.html'; if (rel.endsWith('/')) rel += 'index.html';
  ok(fs.existsSync(path.join(ROOT, rel)), `llms.txt: ${rel} existe`);
}

// Dados estruturados da página inicial: negócio, produto e FAQ coerentes com o que está visível
const home = ler('index.html');
const g = JSON.parse(home.match(/<script type="application\/ld\+json">\s*(.*?)\s*<\/script>/s)[1])['@graph'];
const tipo = t => g.find(x => [].concat(x['@type']).includes(t));
ok(tipo('FoodEstablishment') && tipo('FoodEstablishment').address.addressLocality === 'Teresina', 'home: negócio local em Teresina');
ok(!/streetAddress/.test(JSON.stringify(g)), 'home: sem endereço de rua inventado');
ok(!/aggregateRating|"review"/.test(JSON.stringify(g)), 'home: sem avaliações inventadas');
ok(tipo('Product') && tipo('Product').offers.priceCurrency === 'BRL' && home.includes('R$ ' + tipo('Product').offers.price.replace('.', ',')), 'home: preço do Product aparece na página');
ok(tipo('FAQPage') && tipo('FAQPage').mainEntity.length === (home.match(/<details>/g) || []).length, 'home: FAQPage com todas as perguntas visíveis');
for (const f of PAGINAS.filter(f => /^blog\/.+-.+\.html$/.test(f))) {
  const gg = JSON.parse(ler(f).match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1])['@graph'];
  ok(gg.some(x => x['@type'] === 'BlogPosting') && gg.some(x => x['@type'] === 'BreadcrumbList'), `${f}: BlogPosting e BreadcrumbList`);
}
console.log(fails ? `\n${fails} falha(s)` : '\nTudo certo');
process.exit(fails ? 1 : 0);
