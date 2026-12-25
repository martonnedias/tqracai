/* Testes do popup do site: o que o visitante vê (popup-site.js) e a aba "Popup do site" do painel.
   Rodar:  node tests/popup.test.js     (precisa do Playwright global e do Chromium; não toca no banco: tudo é simulado) */
const { chromium } = require(require('child_process').execSync('readlink -f $(npm root -g)/playwright').toString().trim());
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..'), PORT = 8795;
const TIPOS = { html: 'text/html', js: 'text/javascript', css: 'text/css', webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png', json: 'application/json' };
const srv = http.createServer((q, r) => {
  let f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!fs.existsSync(f)) { r.writeHead(404); return r.end('nf'); }
  r.writeHead(200, { 'content-type': TIPOS[f.split('.').pop()] || 'application/octet-stream' }); r.end(fs.readFileSync(f));
}).listen(PORT);
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const BASE = { ativo: true, versao: 7, tipo: 'promocao', formato: 'modal', tema: 'ouro', icone: 'raio', titulo: 'Combo 3 por R$ 45', texto: 'Garrafas geladas.', selo: 'SÓ HOJE', imagem: '', cupom: 'BEMVINDO10', botao_texto: 'Quero o combo', botao_acao: 'pedido', botao_link: '', contagem: false, gatilho: 'tempo', gatilho_valor: 0, frequencia: 'sessao', frequencia_dias: 3, locais: ['inicio'], dispositivos: ['desktop', 'mobile'], inicio: null, fim: null, dias_semana: [], hora_ini: '', hora_fim: '' };

async function paginaSite(browser, cfg, url, opts = {}) {
  const ctx = opts.ctx || await browser.newContext({ viewport: { width: opts.w || 1100, height: 800 } });
  const page = await ctx.newPage(); const calls = [], errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.route(/^(?!http:\/\/localhost:8795).*/, async r => {
    const u = r.request().url();
    if (u.includes('/rest/v1/rpc/')) {
      const fn = u.split('/rpc/')[1]; calls.push({ fn, a: JSON.parse(r.request().postData() || '{}') });
      return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(fn === 'obter_popup_site' ? cfg : null) });
    }
    r.abort();
  });
  await page.goto('http://localhost:' + PORT + url); await page.waitForTimeout(opts.espera || 900);
  return { page, ctx, calls, errs };
}

(async () => {
  const b = await chromium.launch();
  // ===== visitante =====
  let s = await paginaSite(b, BASE, '/index.html');
  ok(await s.page.locator('.pp-ov [role=dialog]').count() === 1, 'site: o popup (janela) aparece na página inicial');
  ok((await s.page.locator('.pp-tit').textContent()) === 'Combo 3 por R$ 45' && await s.page.locator('.pp-selo').textContent() === 'SÓ HOJE', 'site: mostra título e selo');
  ok(await s.page.locator('.pp-cupom b').textContent() === 'BEMVINDO10', 'site: mostra o cupom para copiar');
  ok((await s.page.locator('a.pp-btn').getAttribute('href')).endsWith('pedido.html?cupom=BEMVINDO10'), 'site: botão leva ao pedido já com o cupom');
  ok(s.calls.some(c => c.fn === 'registrar_popup_evento' && c.a.p_evento === 'view' && c.a.p_versao === 7), 'site: registra a exibição (view) com a versão');
  ok(await s.page.evaluate(() => document.activeElement.className.includes('pp-btn')), 'site: o foco vai para o botão do popup');
  await s.page.keyboard.press('Escape'); await s.page.waitForTimeout(500);
  ok(await s.page.locator('.pp-ov').count() === 0, 'site: Esc fecha o popup');
  ok(s.calls.some(c => c.fn === 'registrar_popup_evento' && c.a.p_evento === 'close'), 'site: registra o fechamento (close)');
  await s.page.reload(); await s.page.waitForTimeout(900);
  ok(await s.page.locator('.pp-ov').count() === 0, 'site: frequência "uma vez por visita": não volta ao recarregar na mesma sessão');
  await s.page.goto('http://localhost:' + PORT + '/index.html?popup=ver'); await s.page.waitForTimeout(1200);
  ok(await s.page.locator('.pp-ov').count() === 1, 'site: ?popup=ver ignora a frequência (para testar)');
  ok(s.errs.length === 0, 'site: sem erro de JavaScript'); await s.ctx.close();

  s = await paginaSite(b, BASE, '/index.html?popup=off'); ok(await s.page.locator('.pp-ov').count() === 0, 'site: ?popup=off desliga na visita'); await s.ctx.close();
  s = await paginaSite(b, BASE, '/sobre.html'); ok(await s.page.locator('.pp-ov').count() === 0, 'site: página não marcada (sobre) não mostra'); await s.ctx.close();
  s = await paginaSite(b, Object.assign({}, BASE, { locais: ['institucional'] }), '/sobre.html'); ok(await s.page.locator('.pp-ov').count() === 1, 'site: "institucional" cobre sobre/pontos/revenda'); await s.ctx.close();
  s = await paginaSite(b, Object.assign({}, BASE, { locais: ['blog'] }), '/blog/index.html'); ok(await s.page.locator('.pp-ov').count() === 1, 'site: funciona no blog'); await s.ctx.close();
  s = await paginaSite(b, Object.assign({}, BASE, { locais: ['politicas'] }), '/politicas/termos.html'); ok(await s.page.locator('.pp-ov').count() === 1, 'site: funciona nas políticas'); await s.ctx.close();
  s = await paginaSite(b, Object.assign({}, BASE, { locais: ['pedido'] }), '/pedido.html'); ok(await s.page.locator('.pp-ov').count() === 1, 'site: funciona na tela de pedido quando marcada'); await s.ctx.close();
  s = await paginaSite(b, Object.assign({}, BASE, { dispositivos: ['mobile'] }), '/index.html'); ok(await s.page.locator('.pp-ov').count() === 0, 'site: só celular não aparece no computador'); await s.ctx.close();
  s = await paginaSite(b, Object.assign({}, BASE, { dispositivos: ['mobile'] }), '/index.html', { w: 390 }); ok(await s.page.locator('.pp-ov').count() === 1, 'site: só celular aparece no celular'); await s.ctx.close();
  s = await paginaSite(b, null, '/index.html'); ok(await s.page.locator('.pp-ov,.pp-canto,.pp-faixa').count() === 0, 'site: servidor sem popup ativo (null) não mostra nada'); await s.ctx.close();
  s = await paginaSite(b, Object.assign({}, BASE, { formato: 'faixa', gatilho_valor: 0 }), '/index.html');
  ok(await s.page.locator('body > .pp-faixa').count() === 1, 'site: formato faixa entra no topo da página'); await s.ctx.close();
  s = await paginaSite(b, Object.assign({}, BASE, { formato: 'canto' }), '/index.html');
  ok(await s.page.locator('.pp-canto .pp-card').count() === 1, 'site: formato canto mostra o cartão discreto'); await s.ctx.close();
  s = await paginaSite(b, Object.assign({}, BASE, { titulo: '<img src=x onerror=window.__xss=1>', texto: '<b>oi</b>', botao_acao: 'link', botao_link: 'javascript:alert(1)', imagem: 'javascript:alert(2)' }), '/index.html');
  ok(await s.page.evaluate(() => !window.__xss) && await s.page.locator('.pp-tit img').count() === 0 && (await s.page.locator('.pp-tit').textContent()).includes('<img'), 'site: texto do popup é sempre texto puro (sem injeção de HTML)');
  ok(await s.page.locator('a.pp-btn').getAttribute('href') === '#' && await s.page.locator('img.pp-img').count() === 0, 'site: link e imagem perigosos são descartados'); await s.ctx.close();
  s = await paginaSite(b, Object.assign({}, BASE, { cupom: 'ABC123', botao_acao: 'cupom', botao_texto: 'Copiar cupom' }), '/index.html');
  await s.ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://localhost:' + PORT }).catch(() => {});
  await s.page.click('button.pp-btn'); await s.page.waitForTimeout(600);
  ok(/copiado/i.test(await s.page.locator('button.pp-btn').textContent()), 'site: botão "copiar cupom" confirma a cópia');
  ok(s.calls.some(c => c.a.p_evento === 'click') && s.calls.some(c => c.a.p_evento === 'cupom'), 'site: registra clique e cupom copiado'); await s.ctx.close();
  const fimFuturo = new Date(Date.now() + 3 * 3600e3 + 5000).toISOString();
  s = await paginaSite(b, Object.assign({}, BASE, { contagem: true, fim: fimFuturo }), '/index.html');
  ok(/^Termina em \d\d:\d\d:\d\d$/.test((await s.page.locator('.pp-cont').textContent()).trim()), 'site: contagem regressiva até o fim'); await s.ctx.close();
  s = await paginaSite(b, Object.assign({}, BASE, { gatilho: 'rolagem', gatilho_valor: 30 }), '/index.html');
  ok(await s.page.locator('.pp-ov').count() === 0, 'site: gatilho de rolagem espera a pessoa rolar');
  await s.page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight * 0.6)); await s.page.waitForTimeout(600);
  ok(await s.page.locator('.pp-ov').count() === 1, 'site: gatilho de rolagem dispara depois de rolar'); await s.ctx.close();
  s = await paginaSite(b, Object.assign({}, BASE, { frequencia: 'dias', frequencia_dias: 3 }), '/index.html');
  await s.page.evaluate(() => sessionStorage.clear()); await s.page.reload(); await s.page.waitForTimeout(800);
  ok(await s.page.locator('.pp-ov').count() === 0, 'site: frequência "a cada 3 dias" não repete no mesmo dia');
  await s.page.evaluate(() => { localStorage.setItem('tqr_popup', JSON.stringify({ v: 7, ultimo: Date.now() - 5 * 86400e3 })); sessionStorage.clear(); }); await s.page.reload(); await s.page.waitForTimeout(800);
  ok(await s.page.locator('.pp-ov').count() === 1, 'site: depois de 5 dias volta a aparecer'); await s.ctx.close();
  s = await paginaSite(b, Object.assign({}, BASE, { frequencia: 'uma_vez' }), '/index.html');
  await s.page.reload(); await s.page.waitForTimeout(800); ok(await s.page.locator('.pp-ov').count() === 0, 'site: "uma vez por pessoa" não repete');
  await s.ctx.close();
  s = await paginaSite(b, null, '/pedido.html?cupom=bemvindo10'); ok((await s.page.inputValue('#cupom')) === 'BEMVINDO10', 'pedido: ?cupom= preenche o cupom'); await s.ctx.close();

  // ===== painel =====
  const FAKE = `window.supabase={createClient:function(){
    var log=window.__rpc=[];
    function cad(dados){var p=new Proxy({},{get:function(_,k){if(k==='then')return function(f,g){return Promise.resolve({data:Array.isArray(dados)?dados:[],error:null}).then(f,g)};if(k==='maybeSingle'||k==='single')return function(){return Promise.resolve({data:dados,error:null})};return function(){return p}}});return p}
    return {auth:{getSession:function(){return Promise.resolve({data:{session:{user:{id:'u'}}}})},onAuthStateChange:function(){return{data:{subscription:{unsubscribe:function(){}}}}},signOut:function(){return Promise.resolve({})},mfa:{getAuthenticatorAssuranceLevel:function(){return Promise.resolve({data:{currentLevel:'aal1',nextLevel:'aal1'}})},listFactors:function(){return Promise.resolve({data:{totp:[]}})}}},
      from:function(t){return cad(t==='popup_site'?window.__popup:null)},
      rpc:function(fn,a){log.push({fn:fn,a:a});if(fn==='admin_salvar_popup_site'&&!(window.__rpcResp[fn]&&window.__rpcResp[fn].error))window.__popup={dados:a.p_dados,versao:3};var r=window.__rpcResp&&window.__rpcResp[fn];if(fn==='minhas_permissoes')return Promise.resolve({data:{permissoes:['config.gerir','pedidos.ver','clientes.ver','promocoes.gerir'],nome:'Teste',perfil:'Dono'},error:null});if(r!==undefined)return Promise.resolve(typeof r==='function'?r(a):r);return Promise.resolve({data:null,error:{message:'stub'}})},
      channel:function(){return{on:function(){return this},subscribe:function(){return this}}},removeChannel:function(){},storage:{from:function(){return{}}},functions:{invoke:function(){return Promise.resolve({data:null})}}}}};`;
  const ctx = await b.newContext({ viewport: { width: 1200, height: 900 } }); const pg = await ctx.newPage(); const perrs = [];
  pg.on('pageerror', e => perrs.push(e.message));
  await ctx.addInitScript(() => { window.__popup = { dados: null, versao: 3 }; window.__rpcResp = { admin_salvar_popup_site: { data: null, error: null }, admin_popup_resultados: { data: { versao: 3, totais: { view: 200, click: 30, cupom: 12, close: 90 }, dias: [{ dia: '2026-12-01', view: 80, click: 10 }, { dia: '2026-12-02', view: 120, click: 20 }] }, error: null } }; });
  // o painel agora trava a biblioteca do Supabase por hash (SRI); como aqui ela é trocada por uma falsa, tira o hash só neste teste
  await pg.route('http://localhost:8795/admin/index.html', async r => r.fulfill({ status: 200, contentType: 'text/html', body: fs.readFileSync(path.join(ROOT, 'admin/index.html'), 'utf8').replace(/ integrity="[^"]*"/, '') }));
  await pg.route(/^(?!http:\/\/localhost:8795).*/, async r => { const u = r.request().url(); if (u.includes('supabase') && u.includes('.js')) return r.fulfill({ status: 200, contentType: 'text/javascript', body: FAKE }); r.abort(); });
  await pg.goto('http://localhost:' + PORT + '/admin/index.html'); await pg.waitForTimeout(1500);
  ok(await pg.locator('#tabs button[data-tab="popup"]').count() === 1, 'painel: menu Marketing tem "Popup do site"');
  await pg.click('#tabs button[data-tab="popup"]'); await pg.waitForTimeout(800);
  ok(await pg.isVisible('#tab-popup'), 'painel: a aba abre');
  ok((await pg.locator('#tab-popup .subabas button').allTextContents()).join('|').startsWith('Modelos|Conteúdo|Aparência|Quando mostrar|Resultados'), 'painel: sub-abas Modelos, Conteúdo, Aparência, Quando mostrar e Resultados');
  ok((await pg.locator('#ppPrev').textContent()).includes('título'), 'painel: prévia pede o título enquanto está vazio');
  await pg.locator('#ppModelos button', { hasText: 'Promoção relâmpago' }).click(); await pg.waitForTimeout(400);
  ok((await pg.inputValue('#ppTitulo')) === 'Combo 3 por R$ 45' && await pg.isVisible('#sp-popup-conteudo'), 'painel: modelo preenche os campos e leva ao Conteúdo');
  ok(await pg.locator('#ppPrev .pp-card .pp-tit').count() === 1 && /Combo 3/.test(await pg.locator('#ppPrev .pp-tit').textContent()), 'painel: prévia ao vivo mostra o popup');
  ok((await pg.inputValue('#ppFim')) !== '' && await pg.isChecked('#ppContagem'), 'painel: modelo relâmpago define fim hoje e contagem regressiva');
  await pg.fill('#ppTitulo', 'Frete grátis hoje'); ok((await pg.locator('#ppPrev .pp-tit').textContent()) === 'Frete grátis hoje', 'painel: a prévia acompanha o que se digita');
  await pg.click('#st-popup-visual'); await pg.locator('#ppFormatos label', { hasText: 'Faixa' }).click(); await pg.waitForTimeout(200);
  ok(await pg.locator('#ppPrev .pp-faixa').count() === 1, 'painel: trocar o formato muda a prévia (faixa)');
  await pg.locator('#ppTemas label', { hasText: 'Verde' }).click(); await pg.waitForTimeout(200);
  ok((await pg.locator('#ppPrev .pp-faixa').evaluate(e => e.style.getPropertyValue('--pp-selo'))).trim() === '#9af0bd', 'painel: trocar as cores muda a prévia (verde)');
  ok(/Ligado|Desligado/.test(await pg.textContent('#ppResumo')), 'painel: resumo em português do que vai acontecer');
  await pg.click('#st-popup-quando'); await pg.selectOption('#ppGatilho', 'rolagem'); ok((await pg.textContent('#ppGatValRot')).includes('rolada') && (await pg.inputValue('#ppGatVal')) === '40', 'painel: gatilho de rolagem pede o percentual e ajusta o valor (40)');
  await pg.selectOption('#ppFreq', 'dias'); ok(await pg.isVisible('#ppFreqDiasBox'), 'painel: frequência por dias pede quantos dias');
  await pg.click('#st-popup-res'); await pg.waitForTimeout(300);
  ok((await pg.locator('#ppRes .pp-kpi').allTextContents()).join('|').includes('15%'), 'painel: resultados mostram a taxa de cliques (30 de 200 = 15%)');
  ok(await pg.locator('#ppRes .pp-barras i').count() === 2, 'painel: gráfico de barras por dia');
  await pg.evaluate(() => { window.__rpc.length = 0; });
  await pg.click('#st-popup-conteudo'); await pg.check('#ppAtivo'); await pg.check('#ppReiniciar'); await pg.click('#ppSalvar'); await pg.waitForTimeout(500);
  const salvo = await pg.evaluate(() => window.__rpc.filter(c => c.fn === 'admin_salvar_popup_site')[0]);
  ok(salvo && salvo.a.p_dados.ativo === true && salvo.a.p_dados.titulo === 'Frete grátis hoje' && salvo.a.p_dados.formato === 'faixa' && salvo.a.p_dados.tema === 'verde' && salvo.a.p_dados.gatilho === 'rolagem' && salvo.a.p_reiniciar === true, 'painel: salvar envia todos os campos e o pedido de reiniciar');
  ok(Array.isArray(salvo.a.p_dados.locais) && salvo.a.p_dados.locais.includes('inicio') && /^\d{4}-\d\d-\d\dT/.test(salvo.a.p_dados.fim), 'painel: páginas e data de fim vão no formato certo (ISO)');
  ok((await pg.textContent('#toast')).includes('ativo'), 'painel: aviso de sucesso ao salvar');
  await pg.evaluate(() => { window.__rpc.length = 0; });
  await pg.fill('#ppTitulo', ''); await pg.click('#ppSalvar'); await pg.waitForTimeout(300);
  ok(await pg.evaluate(() => !window.__rpc.some(c => c.fn === 'admin_salvar_popup_site')) && /título/i.test(await pg.textContent('#toast')), 'painel: ativo sem título não é enviado');
  await pg.fill('#ppTitulo', 'Teste'); await pg.selectOption('#ppBotAcao', 'cupom'); await pg.fill('#ppCupom', ''); await pg.click('#ppSalvar'); await pg.waitForTimeout(300);
  ok(await pg.evaluate(() => !window.__rpc.some(c => c.fn === 'admin_salvar_popup_site')) && /cupom/i.test(await pg.textContent('#toast')), 'painel: botão de cupom sem cupom não é enviado');
  await pg.fill('#ppCupom', 'ABC'); await pg.evaluate(() => { window.__rpcResp.admin_salvar_popup_site = { data: null, error: { message: 'popup_invalido:periodo' } }; });
  await pg.click('#ppSalvar'); await pg.waitForTimeout(300); ok(/fim precisa ser depois/.test(await pg.textContent('#toast')), 'painel: erro do servidor vira mensagem em português');
  ok(perrs.length === 0, 'painel: sem erro de JavaScript ' + perrs.join('|'));
  await ctx.close();
  await b.close(); srv.close();
  console.log(fails ? 'FALHOU ' + fails : 'TUDO OK'); process.exit(fails ? 1 : 0);
})();
