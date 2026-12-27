/* Desempenho do site (sem rede, sem navegador): lê os arquivos gerados e confere regras que protegem a velocidade no celular.
   Rodar:  node tests/desempenho.test.js */
const fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');
const RAIZ = path.resolve(__dirname, '..');
let falhas = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) falhas++; };
const ler = (p) => fs.readFileSync(path.join(RAIZ, p));
const tam = (p) => fs.statSync(path.join(RAIZ, p)).size;
const gz = (p) => zlib.gzipSync(ler(p)).length;

const paginas = ['index.html', 'pedido.html', 'sobre.html', 'pontos.html', 'revenda.html']
  .concat(fs.readdirSync(path.join(RAIZ, 'blog')).filter((f) => f.endsWith('.html')).map((f) => 'blog/' + f))
  .concat(fs.readdirSync(path.join(RAIZ, 'politicas')).filter((f) => f.endsWith('.html')).map((f) => 'politicas/' + f));

const attr = (tag, nome) => { const m = tag.match(new RegExp('\\s' + nome + '(?:=("([^"]*)"|\'([^\']*)\'|[^\\s>]+))?(?=[\\s>/])', 'i')); return m ? (m[2] ?? m[3] ?? m[1] ?? '') : null; };

for (const p of paginas) {
  const html = ler(p).toString('utf8');
  const imgs = html.match(/<img\b[^>]*>/gi) || [];
  const semDim = imgs.filter((t) => !(attr(t, 'width') && attr(t, 'height')));
  ok(semDim.length === 0, `${p}: toda <img> tem width e height (reserva o espaço, sem pulo de layout)` + (semDim.length ? ' -> ' + semDim[0].slice(0, 80) : ''));
  const semAlt = imgs.filter((t) => attr(t, 'alt') === null);
  ok(semAlt.length === 0, `${p}: toda <img> tem alt`);
  // sem lazy só: logo do cabeçalho, imagem principal (fetchpriority=high), QR escondido, produto do topo do pedido
  const eager = imgs.filter((t) => attr(t, 'loading') !== 'lazy' && attr(t, 'fetchpriority') !== 'high' && attr(t, 'hidden') === null);
  const indevidas = eager.filter((t) => !/\/rotulo-128\.webp/.test(t) && !(p === 'pedido.html' && /hero-solta/.test(t)));
  ok(indevidas.length === 0, `${p}: só o logo e a imagem principal carregam sem lazy` + (indevidas.length ? ' -> ' + indevidas[0].slice(0, 90) : ''));
  ok(imgs.filter((t) => attr(t, 'fetchpriority') === 'high').length <= 1, `${p}: no máximo uma imagem com fetchpriority=high`);
  ok(!imgs.some((t) => attr(t, 'fetchpriority') === 'high' && attr(t, 'loading') === 'lazy'), `${p}: a imagem principal não é lazy`);
  // scripts do <head>: só o tema.js (600 bytes, evita piscar de tema) pode bloquear; o resto defer/async/inline/JSON
  const head = (html.match(/<head[\s\S]*?<\/head>/i) || [''])[0];
  const bloqueantes = (head.match(/<script\b[^>]*\ssrc=[^>]*>/gi) || []).filter((t) => attr(t, 'defer') === null && attr(t, 'async') === null && !/tema\.js/.test(attr(t, 'src')));
  ok(bloqueantes.length === 0, `${p}: nenhum script externo bloqueante no head (além do tema.js)`);
  ok(tam(p) <= 60 * 1024, `${p}: HTML até 60 KB (${(tam(p) / 1024).toFixed(1)} KB)`);
  // referências locais existem; ?v= dos .css/.js confere com o conteúdo (cache longo sem arquivo velho)
  const base = path.dirname(p);
  const refs = [...html.matchAll(/\s(?:src|href)="((?!https?:|#|mailto:|tel:|data:)[^"]+)"/g)].map((m) => m[1]);
  const faltam = refs.filter((r) => { const f = path.normalize(path.join(RAIZ, base, r.split(/[?#]/)[0])); return r.split(/[?#]/)[0] && !r.startsWith('index.html') && !/\.html$/.test(r.split(/[?#]/)[0]) && !fs.existsSync(f); });
  ok(faltam.length === 0, `${p}: arquivos locais referenciados existem` + (faltam.length ? ' -> ' + faltam[0] : ''));
  const velhos = refs.filter((r) => /\.(css|js)\?v=[0-9a-f]{8}$/.test(r)).filter((r) => {
    const f = path.normalize(path.join(RAIZ, base, r.split('?')[0]));
    return fs.existsSync(f) && crypto.createHash('md5').update(fs.readFileSync(f)).digest('hex').slice(0, 8) !== r.split('=')[1];
  });
  ok(velhos.length === 0, `${p}: versão (?v=) dos css/js bate com o conteúdo` + (velhos.length ? ' -> ' + velhos[0] : ''));
}

// logo do cabeçalho é a versão pequena, não o rótulo de 512 px
ok(!/class="brand"[^>]*><img src="[^"]*\/?rotulo\.webp/.test(ler('index.html').toString()), 'index.html: cabeçalho usa o logo pequeno (rotulo-128)');

// orçamento de bytes
const kb = (n) => (n / 1024).toFixed(1) + ' KB';
ok(tam('site.css') <= 100 * 1024 && gz('site.css') <= 24 * 1024, `site.css: até 100 KB (24 KB gzip): ${kb(tam('site.css'))} / ${kb(gz('site.css'))} gzip`);
ok(tam('site.js') <= 125 * 1024 && gz('site.js') <= 38 * 1024, `site.js: até 125 KB (38 KB gzip): ${kb(tam('site.js'))} / ${kb(gz('site.js'))} gzip`);
for (const j of ['marca-site.js', 'efeitos.js', 'prova-social.js', 'popup-site.js', 'tema.js']) ok(tam(j) <= 25 * 1024, `${j}: até 25 KB (${kb(tam(j))})`);
ok(tam('tema.js') <= 2048, 'tema.js (único script bloqueante): até 2 KB');
const grandes = fs.readdirSync(path.join(RAIZ, 'img')).filter((f) => f !== 'og-image.jpg' && tam('img/' + f) > 170 * 1024);
ok(grandes.length === 0, 'nenhuma imagem do site passa de 170 KB (og-image.jpg fica de fora: é a prévia das redes)' + (grandes.length ? ' -> ' + grandes[0] : ''));
ok(tam('img/hero-solta-roxa-otim.webp') <= 120 * 1024, `imagem principal otimizada até 120 KB (${kb(tam('img/hero-solta-roxa-otim.webp'))})`);
ok(tam('img/rotulo-128.webp') <= 8 * 1024, `logo pequeno até 8 KB (${kb(tam('img/rotulo-128.webp'))})`);
ok(tam('img/hero-mask.webp') <= 30 * 1024, `máscara do brilho do herói até 30 KB (${kb(tam('img/hero-mask.webp'))})`);
const css = ler('site.css').toString();
ok(!/mask:url\(img\/hero-solta-roxa(-otim)?\.webp\)/.test(css), 'brilho do herói usa a máscara pequena, não baixa a foto grande de novo');
ok(/font-display:swap/.test(css) && /Kaushan-latin\.woff2/.test(css), 'fonte local com font-display:swap e versão woff2 recortada');
ok(tam('fonts/Kaushan-latin.woff2') <= 40 * 1024, `fonte Kaushan recortada até 40 KB (${kb(tam('fonts/Kaushan-latin.woff2'))})`);
// só as páginas de pedido/institucionais carregam js do site; o blog não carrega o site.js grande
ok(!/\/site\.js/.test(ler('blog/index.html').toString()), 'blog não carrega o site.js (grande)');
// Google Fonts: preconnect presente e display=swap
const idx = ler('index.html').toString();
ok(/rel="preconnect" href="https:\/\/fonts\.googleapis\.com"/.test(idx) && /rel="preconnect" href="https:\/\/fonts\.gstatic\.com" crossorigin/.test(idx), 'index.html: preconnect às fontes');
ok(/fonts\.googleapis\.com\/css2\?[^"]*display=swap/.test(idx), 'index.html: fontes com display=swap');
ok(!/Kaushan\+Script/.test(idx), 'index.html: não pede a Kaushan ao Google (já é local)');
console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTUDO OK');
process.exit(falhas ? 1 : 0);
