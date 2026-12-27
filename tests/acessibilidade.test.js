/* Testes de acessibilidade do site: rótulos, nomes de botões, alt, foco visível, alvos de toque de 44px,
   menu do celular pelo teclado, "pular para o conteúdo" e contraste do tema claro no blog.
   Rodar:  node tests/acessibilidade.test.js     (precisa do Playwright global e do Chromium; sem rede) */
const { chromium } = require(require('child_process').execSync('readlink -f $(npm root -g)/playwright').toString().trim());
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..'), PORT = 8821;
const TIPOS = { html: 'text/html', js: 'text/javascript', css: 'text/css', webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png', json: 'application/json', svg: 'image/svg+xml' };
const srv = http.createServer((q, r) => {
  let f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!fs.existsSync(f)) { r.writeHead(404); return r.end('nf'); }
  r.writeHead(200, { 'content-type': TIPOS[f.split('.').pop()] || 'application/octet-stream' }); r.end(fs.readFileSync(f));
}).listen(PORT);
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const PAGINAS = ['index.html', 'pedido.html', 'sobre.html', 'pontos.html', 'revenda.html', 'blog/index.html', 'blog/acai-no-pos-treino.html', 'politicas/termos.html'];

async function abre(browser, url, w, claro) {
  const page = await browser.newPage({ viewport: { width: w, height: 844 } });
  await page.route(/^(?!http:\/\/localhost:8821).*/, r => r.abort());
  if (claro) await page.addInitScript(() => { try { localStorage.setItem('tqr_tema', 'claro'); } catch (e) {} });
  await page.goto('http://localhost:' + PORT + '/' + url); await page.waitForTimeout(600);
  return page;
}

(async () => {
  const browser = await chromium.launch();
  for (const p of PAGINAS) {
    const page = await abre(browser, p, 390);
    const r = await page.evaluate(() => {
      const vis = e => { const b = e.getBoundingClientRect(), s = getComputedStyle(e); return b.width > 0 && b.height > 0 && s.visibility !== 'hidden'; };
      const semRotulo = [...document.querySelectorAll('input:not([type=hidden]),select,textarea')]
        .filter(e => !(e.labels && e.labels.length) && !e.getAttribute('aria-label') && !e.getAttribute('aria-labelledby')).map(e => e.id || e.name || e.type);
      const semNome = [...document.querySelectorAll('button,[role=button]')].filter(vis)
        .filter(e => !(e.textContent || '').trim() && !e.getAttribute('aria-label') && !e.getAttribute('aria-labelledby') && !e.title).map(e => e.className || e.id);
      const linkSemNome = [...document.querySelectorAll('a[href]')].filter(vis)
        .filter(e => !(e.textContent || '').trim() && !e.getAttribute('aria-label') && !e.getAttribute('aria-labelledby') && !e.querySelector('img[alt]:not([alt=""])')).map(e => e.href);
      const semAlt = [...document.querySelectorAll('img')].filter(e => !e.hasAttribute('alt')).map(e => e.getAttribute('src'));
      const h1 = document.querySelectorAll('h1').length;
      const niveis = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].map(e => +e.tagName[1]);
      let pulo = 0; for (let i = 1; i < niveis.length; i++) if (niveis[i] - niveis[i - 1] > 1) pulo++;
      return { semRotulo, semNome, linkSemNome, semAlt, h1, pulo, main: document.querySelectorAll('main').length, lang: document.documentElement.lang,
        zoomBloqueado: /user-scalable\s*=\s*no|maximum-scale\s*=\s*1(\.0)?\b/.test(document.querySelector('meta[name=viewport]')?.content || ''),
        rolagemH: document.documentElement.scrollWidth > innerWidth };
    });
    ok(!r.semRotulo.length, p + ': todo campo tem rótulo' + (r.semRotulo.length ? ' (faltam: ' + r.semRotulo + ')' : ''));
    ok(!r.semNome.length, p + ': todo botão tem nome acessível' + (r.semNome.length ? ' (' + r.semNome + ')' : ''));
    ok(!r.linkSemNome.length, p + ': todo link visível tem nome' + (r.linkSemNome.length ? ' (' + r.linkSemNome + ')' : ''));
    ok(!r.semAlt.length, p + ': nenhuma imagem sem alt');
    ok(r.h1 === 1 && r.pulo === 0, p + ': um h1 e títulos sem pular nível');
    ok(r.main === 1 && r.lang === 'pt-BR', p + ': um <main> e lang pt-BR');
    ok(!r.zoomBloqueado, p + ': zoom liberado no viewport');
    ok(!r.rolagemH, p + ': sem rolagem horizontal no celular');
    await page.close();
  }

  // foco visível em tudo que recebe Tab (celular)
  for (const p of ['index.html', 'pedido.html', 'blog/index.html']) {
    const page = await abre(browser, p, 390);
    const ruins = await page.evaluate(() => {
      const els = [...document.querySelectorAll('a[href],button,input,select,textarea,summary')].filter(e => e.tabIndex >= 0 && !e.disabled && e.offsetParent !== null && !e.closest('details:not([open]) > :not(summary)'));
      return els.filter(e => { e.focus({ preventScroll: true }); const s = getComputedStyle(e); return !(s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) && s.boxShadow === 'none'; })
        .map(e => e.tagName + '.' + e.className);
    });
    ok(!ruins.length, p + ': todo item de teclado mostra o foco' + (ruins.length ? ' (' + ruins + ')' : ''));
    await page.close();
  }

  // alvos de toque de 44px no celular: tema, pontos, rodapé, caixas de marcar
  for (const [p, sel] of [['index.html', '.tema-btn.top:visible, .menu-btn, .top-pts, footer .foot-links a'], ['pedido.html', '.tema-btn.top:visible, label.check'], ['blog/index.html', '.tema-btn.top:visible, .top-pts, .menu-btn, footer .foot-links a'], ['politicas/termos.html', 'footer .foot-links a']]) {
    const page = await abre(browser, p, 390);
    const pequenos = [];
    for (const h of await page.locator(sel).elementHandles()) {
      const b = await h.boundingBox(); if (b && (b.height < 43.5 || b.width < 43.5)) pequenos.push(Math.round(b.width) + 'x' + Math.round(b.height));
    }
    ok(!pequenos.length, p + ': alvos de toque com 44px (' + (pequenos.join(',') || 'ok') + ')');
    await page.close();
  }

  // menu do celular pelo teclado: abre, foco vai ao 1º link, Esc fecha e devolve o foco ao botão
  for (const p of ['index.html', 'blog/index.html']) {
    const page = await abre(browser, p, 390);
    await page.locator('#menuBtn').focus(); await page.keyboard.press('Enter');
    ok(await page.locator('#menuBtn').getAttribute('aria-expanded') === 'true', p + ': menu abre com Enter (aria-expanded=true)');
    ok(await page.evaluate(() => !!document.activeElement.closest('#menuNav')), p + ': ao abrir pelo teclado o foco vai para dentro do menu');
    await page.keyboard.press('Escape');
    ok(await page.locator('#menuBtn').getAttribute('aria-expanded') === 'false' && await page.evaluate(() => document.activeElement.id === 'menuBtn'), p + ': Esc fecha o menu e devolve o foco ao botão');
    await page.close();
  }

  // "Ir para o conteúdo" no blog e nas políticas
  for (const p of ['blog/index.html', 'blog/acai-no-pos-treino.html', 'politicas/termos.html']) {
    const page = await abre(browser, p, 390);
    await page.keyboard.press('Tab');
    const f = await page.evaluate(() => { const a = document.activeElement; return { cls: a.className, href: a.getAttribute('href'), alvo: !!document.querySelector(a.getAttribute('href') || '#x') }; });
    ok(f.cls === 'skip' && f.href === '#conteudo' && f.alvo, p + ': primeiro Tab leva ao "Ir para o conteúdo", que aponta para o <main>');
    await page.close();
  }

  // tema claro: rótulos dourados do blog com contraste AA (4.5:1)
  const claro = await abre(browser, 'blog/index.html', 390, true);
  const cr = await claro.evaluate(() => {
    const lum = c => { const a = c.map(v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * a[0] + .7152 * a[1] + .0722 * a[2]; };
    const rgb = s => s.match(/[\d.]+/g).slice(0, 3).map(Number);
    return [...document.querySelectorAll('.tag')].map(e => { const f = lum(rgb(getComputedStyle(e).color)), b = lum(rgb(getComputedStyle(e.closest('.card') || document.body).backgroundColor)); return (Math.max(f, b) + .05) / (Math.min(f, b) + .05); });
  });
  ok(cr.length > 0 && cr.every(x => x >= 4.5), 'blog (tema claro): etiquetas dos cards com contraste >= 4.5 (' + cr.map(x => x.toFixed(2)) + ')');
  await claro.close();

  await browser.close(); srv.close();
  console.log(fails ? '\n' + fails + ' FALHA(S)' : '\nTUDO OK'); process.exit(fails ? 1 : 0);
})();
