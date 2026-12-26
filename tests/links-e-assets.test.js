/* Links e arquivos das páginas geradas: todo href/src interno aponta para um arquivo que existe e toda âncora (#id) existe.
   Sem rede e sem navegador. Também confere os caminhos "img/..." citados dentro do CSS e do JS do site.
   Âncora que a página inicial manda para outra página (mapa do script de redirecionamento) conta como válida.
   Rodar:  node tests/links-e-assets.test.js */
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };

function paginas() {
  const l = fs.readdirSync(ROOT).filter(f => f.endsWith('.html'));
  ['blog', 'politicas'].forEach(d => fs.readdirSync(path.join(ROOT, d)).filter(f => f.endsWith('.html')).forEach(f => l.push(d + '/' + f)));
  return l;
}
const cache = {};
function lerPag(rel) { return cache[rel] || (cache[rel] = fs.readFileSync(path.join(ROOT, rel), 'utf8')); }
function ids(rel) { const s = new Set(); lerPag(rel).replace(/\sid=["']([^"']+)["']/g, (_, i) => s.add(i)); return s; }
// âncoras que a home redireciona (ex.: "#pontos" -> pontos.html)
function redirecionadas(rel) {
  const m = /<script>\(function\(\)\{var m=(\{.*?\}),d=m\[location\.hash\]/.exec(lerPag(rel));
  return m ? Object.keys(JSON.parse(m[1])) : [];
}
const EXTERNO = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;
function referencias(html) {
  const out = [], semScript = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, m => /^<script\b[^>]*\bsrc=/i.test(m) ? m.replace(/>[\s\S]*<\/script>/i, '></script>') : '');
  semScript.replace(/<(a|link|script|img|source|iframe|video|audio)\b([^>]*)>/gi, (_, tag, attrs) => {
    const g = n => { const r = new RegExp('\\s' + n + '=(?:"([^"]*)"|\'([^\']*)\')', 'i').exec(' ' + attrs); return r ? (r[1] != null ? r[1] : r[2]) : null; };
    const t = tag.toLowerCase();
    if (t === 'a' || t === 'link') { const h = g('href'); if (h != null) out.push(h); }
    ['src', 'poster'].forEach(n => { const v = g(n); if (v != null) out.push(v); });
    const ss = g('srcset'); if (ss) ss.split(',').forEach(p => { const u = p.trim().split(/\s+/)[0]; if (u) out.push(u); });
  });
  return out;
}

const pags = paginas();
ok(pags.length >= 10, 'achou as páginas geradas (' + pags.length + ')');
const quebrados = [], ancoras = [];
pags.forEach(rel => {
  const dir = path.dirname(rel);
  referencias(lerPag(rel)).forEach(ref => {
    ref = ref.trim();
    if (!ref || EXTERNO.test(ref)) return;
    const [semHash, ...h] = ref.split('#'), hash = h.join('#');
    const arq = semHash.split('?')[0];
    let alvo = rel;
    if (arq) {
      const cam = path.normalize(path.join(dir, decodeURIComponent(arq)));
      if (cam.startsWith('..') || !fs.existsSync(path.join(ROOT, cam))) { quebrados.push(rel + ' -> ' + ref); return; }
      if (fs.statSync(path.join(ROOT, cam)).isDirectory()) alvo = path.join(cam, 'index.html'); else alvo = cam;
    }
    if (hash && /\.html$/.test(alvo) && fs.existsSync(path.join(ROOT, alvo))) {
      if (!ids(alvo).has(hash) && redirecionadas(alvo).indexOf('#' + hash) < 0) ancoras.push(rel + ' -> ' + ref);
    }
  });
});
ok(quebrados.length === 0, 'todo href/src interno aponta para um arquivo que existe' + (quebrados.length ? ': ' + [...new Set(quebrados)].join(' | ') : ''));
ok(ancoras.length === 0, 'toda âncora #id existe na página de destino' + (ancoras.length ? ': ' + [...new Set(ancoras)].join(' | ') : ''));

// ids repetidos na mesma página quebram âncora e leitor de tela
const dups = [];
pags.forEach(rel => { const v = {}; lerPag(rel).replace(/\sid=["']([^"']+)["']/g, (_, i) => { v[i] = (v[i] || 0) + 1; }); Object.keys(v).forEach(i => { if (v[i] > 1) dups.push(rel + '#' + i); }); });
ok(dups.length === 0, 'nenhum id repetido na mesma página' + (dups.length ? ': ' + dups.join(' | ') : ''));

// arquivos citados dentro do CSS (url(...)) e do JS ('img/arquivo.ext')
const ausentes = [];
['site.css', 'tema.css', 'blog/blog.css'].filter(f => fs.existsSync(path.join(ROOT, f))).forEach(f => {
  fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/url\(\s*["']?([^"')]+)["']?\s*\)/g, (_, u) => {
    if (EXTERNO.test(u) || u.startsWith('data:')) return;
    if (!fs.existsSync(path.join(ROOT, path.dirname(f), u.split('?')[0].split('#')[0]))) ausentes.push(f + ' -> ' + u);
  });
});
['site.js', 'popup-site.js', 'prova-social.js', 'marca-site.js', 'tema.js', 'efeitos.js'].filter(f => fs.existsSync(path.join(ROOT, f))).forEach(f => {
  fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/['"`]((?:img|vendor|fonts)\/[\w.\-\/]+\.\w+)(?:\?[\w=]*)?['"`]/g, (_, u) => {
    if (!fs.existsSync(path.join(ROOT, u))) ausentes.push(f + ' -> ' + u);
  });
});
ok(ausentes.length === 0, 'arquivos citados no CSS e no JS existem' + (ausentes.length ? ': ' + [...new Set(ausentes)].join(' | ') : ''));

// o mapa de páginas do sitemap aponta para páginas que existem
const sm = fs.existsSync(path.join(ROOT, 'sitemap.xml')) ? fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8') : '';
const semPag = [];
sm.replace(/<loc>([^<]+)<\/loc>/g, (_, u) => {
  const p = u.replace(/^https?:\/\/[^\/]+(\/[^\/]+\/)?/, '').replace(/\/$/, '');
  const rel = p === '' ? 'index.html' : p;
  if (!fs.existsSync(path.join(ROOT, rel)) && !fs.existsSync(path.join(ROOT, rel, 'index.html'))) semPag.push(u);
});
ok(semPag.length === 0, 'cada endereço do sitemap.xml existe como página' + (semPag.length ? ': ' + semPag.join(' | ') : ''));

console.log(fails ? '\n' + fails + ' FALHA(S)' : '\nTUDO OK');
process.exit(fails ? 1 : 0);
