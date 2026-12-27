/* Crédito "Desenvolvido por MD Solution" nas páginas do site e no painel.
   Rodar:  node tests/credito-desenvolvedor.test.js     (lê os HTML do repositório; não precisa de navegador) */
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const le = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const CRED = /Desenvolvido por <b>MD Solution<\/b>/;
for (const f of ['index.html', 'sobre.html', 'pontos.html', 'revenda.html', 'pedido.html', 'blog/index.html', 'politicas/termos.html', 'politicas/privacidade.html', 'politicas/cookies.html', 'politicas/trocas-e-devolucoes.html']) {
  const h = le(f), rodape = h.slice(h.lastIndexOf('<footer'));
  ok(CRED.test(rodape) && (h.match(/MD Solution/g) || []).length === 1, f + ': crédito no rodapé (uma vez)');
}
for (const f of fs.readdirSync(path.join(ROOT, 'blog')).filter(n => n.endsWith('.html') && n !== 'index.html'))
  ok(CRED.test(le('blog/' + f)), 'blog/' + f + ': crédito no rodapé');
const admin = le('admin/index.html');
ok((admin.match(/Desenvolvido por <b>MD Solution<\/b>/g) || []).length === 2, 'painel: crédito na tela de login e no menu lateral');
ok(/\.dev-credit\{/.test(le('site.css')) && /\.dev-credit\{/.test(le('blog/blog.css')) && /\.dev-credit\{/.test(admin), 'o estilo discreto existe no site, no blog e no painel');
console.log(fails ? 'FALHOU ' + fails : 'TUDO OK'); process.exit(fails ? 1 : 0);
