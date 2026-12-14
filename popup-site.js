/* Popup de divulgação (promoções e avisos) do site #TQR Açaí.
   Ligado e configurado em Central TQR → Popup do site. O site só consulta a função pública obter_popup_site,
   que já filtra ativo, agenda (período, dias e horas) e módulo Marketing. Tudo é mostrado como texto puro.
   Uso: <script src="popup-site.js" data-local="inicio" defer></script>
   data-local: inicio | institucional | pedido | blog | politicas. Para testar sem esperar: ?popup=ver (ignora frequência e gatilho); ?popup=off desliga na visita.
   O painel reutiliza o mesmo desenho (window.TQR_POPUP.montar) na prévia. */
(function () {
  'use strict';
  var S = document.currentScript || document.querySelector('script[src*="popup-site"]');
  var LOCAL = (S && S.getAttribute('data-local')) || 'inicio';
  var RAIZ = (function () { try { return new URL('.', S.src).href; } catch (e) { return ''; } })();
  var SB = { url: 'https://elaczoriyaejkixkubxn.supabase.co', key: 'sb_publishable_NscsoGdrovVNuBol72Rh3Q_ov8i8lGv' };

  var ICONES = {
    presente: '<path d="M20 12v9H4v-9"/><path d="M2 7h20v5H2z"/><path d="M12 22V7"/><path d="M12 7H7.5a2.5 2.5 0 1 1 0-5C11 2 12 7 12 7z"/><path d="M12 7h4.5a2.5 2.5 0 1 0 0-5C13 2 12 7 12 7z"/>',
    raio: '<path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z"/>',
    sino: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>',
    estrela: '<path d="m12 2.8 2.7 5.9 6.4.7-4.8 4.3 1.4 6.3L12 16.8 6.3 20l1.4-6.3L2.9 9.4l6.4-.7L12 2.8z"/>',
    caminhao: '<path d="M1 6h13v10H1z"/><path d="M14 9h4l3 3v4h-7z"/><circle cx="6" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
    etiqueta: '<path d="M3 12V4h8l10 10-8 8L3 12z"/><circle cx="7.5" cy="8.5" r="1.3"/>'
  };
  var TEMAS = {
    ouro:  { fundo: 'linear-gradient(160deg,#3a1152 0%,#16051f 100%)', borda: 'rgba(232,190,98,.55)', texto: '#f6eefa', suave: '#cdb9d8', acento: '#f3d48a', botao: 'linear-gradient(135deg,#fbe2a0,#e8be62 45%,#b8862e)', botaoTxt: '#2a0838', selo: '#e8be62', seloTxt: '#2a0838' },
    roxo:  { fundo: 'linear-gradient(160deg,#6a2390 0%,#2a0838 100%)', borda: 'rgba(214,170,255,.55)', texto: '#ffffff', suave: '#e6d3f5', acento: '#e9c9ff', botao: 'linear-gradient(135deg,#ffffff,#e6d3f5)', botaoTxt: '#2a0838', selo: '#c13ad0', seloTxt: '#ffffff' },
    fogo:  { fundo: 'linear-gradient(160deg,#b3261e 0%,#4a0d12 100%)', borda: 'rgba(255,190,120,.6)', texto: '#fff7ee', suave: '#ffd9c2', acento: '#ffd27a', botao: 'linear-gradient(135deg,#ffe29a,#ffb347 50%,#f28c28)', botaoTxt: '#3a0a0a', selo: '#ffd27a', seloTxt: '#3a0a0a' },
    verde: { fundo: 'linear-gradient(160deg,#0f6b45 0%,#06281a 100%)', borda: 'rgba(160,240,190,.55)', texto: '#f0fff6', suave: '#c4ecd4', acento: '#9af0bd', botao: 'linear-gradient(135deg,#d7ffe8,#7fe3ae 55%,#35d07f)', botaoTxt: '#052e1a', selo: '#9af0bd', seloTxt: '#052e1a' }
  };

  function estilo() {
    if (document.getElementById('ppEstilo')) return;
    var st = document.createElement('style'); st.id = 'ppEstilo';
    st.textContent =
      '.pp-ov{position:fixed;inset:0;z-index:95;display:grid;place-items:center;padding:16px;background:rgba(10,2,16,.62);backdrop-filter:blur(4px);opacity:0;transition:opacity .25s ease}' +
      '.pp-ov.pp-on{opacity:1}' +
      '.pp-card{position:relative;width:100%;max-width:420px;max-height:calc(100vh - 32px);overflow:auto;border-radius:22px;border:1.5px solid var(--pp-borda);background:var(--pp-fundo);color:var(--pp-texto);box-shadow:0 30px 70px -20px rgba(0,0,0,.75);font:500 .95rem/1.5 Poppins,system-ui,sans-serif;text-align:center;transform:translateY(14px) scale(.97);transition:transform .3s cubic-bezier(.2,.8,.3,1)}' +
      '.pp-on .pp-card{transform:none}' +
      '.pp-img{display:block;width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:20px 20px 0 0}' +
      '.pp-corpo{padding:22px 22px 20px}' +
      '.pp-selo{display:inline-block;margin-bottom:10px;padding:4px 12px;border-radius:999px;background:var(--pp-selo);color:var(--pp-seloTxt);font-size:.72rem;font-weight:800;letter-spacing:.08em;text-transform:uppercase}' +
      '.pp-ic{width:54px;height:54px;margin:0 auto 10px;border-radius:50%;display:grid;place-items:center;background:var(--pp-botao);color:var(--pp-botaoTxt)}' +
      '.pp-ic svg{width:28px;height:28px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}' +
      '.pp-tit{margin:0 0 6px;font:800 1.55rem/1.15 Poppins,system-ui,sans-serif;color:var(--pp-texto)}' +
      '.pp-txt{margin:0 0 14px;color:var(--pp-suave);white-space:pre-line}' +
      '.pp-cupom{display:inline-flex;align-items:stretch;margin:0 0 14px;border:1.5px dashed var(--pp-acento);border-radius:12px;overflow:hidden}' +
      '.pp-cupom b{padding:9px 14px;font:800 1.1rem/1 Poppins,system-ui,sans-serif;letter-spacing:.12em;color:var(--pp-acento)}' +
      '.pp-cupom button{border:0;border-left:1.5px dashed var(--pp-acento);background:transparent;color:var(--pp-texto);padding:0 14px;font:700 .8rem Poppins,system-ui,sans-serif;cursor:pointer;min-height:40px}' +
      '.pp-cont{margin:0 0 14px;font:700 .85rem Poppins,system-ui,sans-serif;color:var(--pp-acento)}' +
      '.pp-cont span{display:inline-block;min-width:8.5em;padding:5px 12px;border-radius:999px;background:rgba(0,0,0,.28);font-variant-numeric:tabular-nums;letter-spacing:.04em}' +
      '.pp-btn{display:flex;align-items:center;justify-content:center;width:100%;min-height:50px;padding:0 20px;border:0;border-radius:999px;background:var(--pp-botao);color:var(--pp-botaoTxt);font:800 1rem Poppins,system-ui,sans-serif;text-decoration:none;cursor:pointer;box-shadow:0 10px 26px -12px rgba(0,0,0,.6)}' +
      '.pp-btn:hover{filter:brightness(1.06)}' +
      '.pp-nao{display:block;margin:10px auto 0;border:0;background:transparent;color:var(--pp-suave);font:600 .82rem Poppins,system-ui,sans-serif;cursor:pointer;padding:8px 12px;min-height:40px}' +
      '.pp-x{position:absolute;top:8px;right:8px;z-index:2;width:40px;height:40px;border-radius:50%;border:0;background:rgba(0,0,0,.4);color:#fff;font-size:1.4rem;line-height:1;cursor:pointer}' +
      '.pp-x:hover,.pp-x:focus-visible{background:rgba(0,0,0,.65)}' +
      '.pp-card :focus-visible,.pp-faixa :focus-visible{outline:2px solid var(--pp-acento);outline-offset:2px}' +
      '.pp-canto{position:fixed;z-index:95;right:18px;bottom:18px;width:min(340px,calc(100vw - 24px));opacity:0;transform:translateY(14px);transition:opacity .3s ease,transform .3s ease}' +
      '.pp-canto.pp-on{opacity:1;transform:none}' +
      '.pp-canto .pp-card{max-width:none;transform:none;text-align:left}' +
      '.pp-canto .pp-corpo{padding:16px 16px 14px}.pp-canto .pp-tit{font-size:1.15rem;padding-right:28px}.pp-canto .pp-ic{margin:0 0 8px;width:44px;height:44px}.pp-canto .pp-ic svg{width:22px;height:22px}' +
      '.pp-canto .pp-txt{font-size:.88rem;margin-bottom:10px}.pp-canto .pp-btn{min-height:44px;font-size:.92rem}' +
      '@media(max-width:700px){.pp-canto{right:12px;bottom:84px}}' +
      '.pp-faixa{position:relative;z-index:60;width:100%;color:var(--pp-texto);background:var(--pp-fundo);border-bottom:1.5px solid var(--pp-borda);font:600 .9rem/1.35 Poppins,system-ui,sans-serif}' +
      '.pp-faixa .pp-in{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:6px 14px;max-width:1120px;margin:0 auto;padding:10px 54px 10px 16px;text-align:center}' +
      '.pp-faixa .pp-selo{margin:0;padding:3px 10px}.pp-faixa .pp-tit{display:inline;margin:0;font-size:.95rem}.pp-faixa .pp-txt{display:inline;margin:0}' +
      '.pp-faixa .pp-cont{margin:0}.pp-faixa .pp-cont span{min-width:0;padding:3px 10px}.pp-faixa .pp-cupom{margin:0}.pp-faixa .pp-cupom b{padding:5px 10px;font-size:.9rem}.pp-faixa .pp-cupom button{min-height:32px}' +
      '.pp-faixa .pp-btn{width:auto;min-height:38px;padding:0 18px;font-size:.88rem}' +
      '.pp-faixa .pp-x{top:50%;right:8px;transform:translateY(-50%);width:36px;height:36px;font-size:1.2rem}' +
      '.pp-prev{position:relative!important;display:block!important;transform:none!important;opacity:1!important;inset:auto!important;right:auto!important;bottom:auto!important;width:100%!important;padding:0!important;background:transparent!important;backdrop-filter:none!important}' +
      '.pp-prev.pp-faixa{background:var(--pp-fundo)!important;border-radius:12px;overflow:hidden}' +
      '.pp-prev .pp-card{margin:0 auto;transform:none}' +
      '@media(prefers-reduced-motion:reduce){.pp-ov,.pp-card,.pp-canto{transition:none}}';
    document.head.appendChild(st);
  }
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function svgIcone(nome) {
    if (!ICONES[nome]) return null;
    var w = el('span', 'pp-ic'); w.setAttribute('aria-hidden', 'true');
    w.innerHTML = '<svg viewBox="0 0 24 24">' + ICONES[nome] + '</svg>'; /* caminho fixo deste arquivo, nunca dado do cliente */
    return w;
  }
  function urlSegura(u, base) {
    if (!u) return null;
    if (/^https:\/\/[^\s"'<>]+$/.test(u)) return u;
    if (/^[A-Za-z0-9_.\/#?=&%-]+$/.test(u) && !/^[a-z]+:/i.test(u)) return (base || '') + u;
    return null;
  }
  function imgSegura(u) { return /^https:\/\/[^\s"'<>]+$/.test(u || '') ? u : (/^img\/[A-Za-z0-9_.\/-]+$/.test(u || '') ? RAIZ + u : null); }
  function fmtTempo(ms) {
    if (ms < 0) ms = 0;
    var s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return (d ? d + 'd ' : '') + p(h) + ':' + p(m) + ':' + p(x);
  }
  function copiar(txt) {
    try { if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(txt).then(function () { return true; }, function () { return false; }); } catch (e) {}
    try { var t = document.createElement('textarea'); t.value = txt; t.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(t); t.select(); var ok = document.execCommand('copy'); t.remove(); return Promise.resolve(ok); } catch (e) { return Promise.resolve(false); }
  }

  /* Monta o popup. opts: {preview:boolean, host:Element, aoEvento:fn(nome), aoFechar:fn} -> {el, fechar()} */
  function montar(c, opts) {
    opts = opts || {}; estilo();
    var prev = !!opts.preview, tema = TEMAS[c.tema] || TEMAS.ouro, fmt = c.formato === 'faixa' || c.formato === 'canto' ? c.formato : 'modal';
    var raiz = el('div', fmt === 'modal' ? 'pp-ov' : fmt === 'canto' ? 'pp-canto' : 'pp-faixa');
    if (prev) raiz.className += ' pp-prev';
    Object.keys(tema).forEach(function (k) { raiz.style.setProperty('--pp-' + k, tema[k]); });
    var card = fmt === 'faixa' ? raiz : el('div', 'pp-card');
    var corpo = fmt === 'faixa' ? el('div', 'pp-in') : el('div', 'pp-corpo');
    var idT = 'ppT' + Math.floor(Math.random() * 1e6);
    if (fmt !== 'faixa') { card.setAttribute('role', 'dialog'); card.setAttribute('aria-labelledby', idT); if (fmt === 'modal') card.setAttribute('aria-modal', 'true'); }
    else { raiz.setAttribute('role', 'region'); raiz.setAttribute('aria-label', c.titulo || 'Aviso'); }
    var imgU = fmt === 'modal' ? imgSegura(c.imagem) : null;
    if (imgU) { var im = el('img', 'pp-img'); im.src = imgU; im.alt = ''; im.loading = 'eager'; card.appendChild(im); }
    var x = el('button', 'pp-x', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Fechar'); card.appendChild(x);
    if (c.selo) corpo.appendChild(el('span', 'pp-selo', c.selo));
    if (fmt !== 'faixa') { var ic = svgIcone(c.icone); if (ic && !imgU) corpo.appendChild(ic); }
    var tit = el(fmt === 'faixa' ? 'strong' : 'h2', 'pp-tit', c.titulo || ''); tit.id = idT; corpo.appendChild(tit);
    if (c.texto) corpo.appendChild(el(fmt === 'faixa' ? 'span' : 'p', 'pp-txt', c.texto));
    var timer = null, btnCopia = null;
    if (c.cupom) {
      var cp = el('div', 'pp-cupom'); cp.appendChild(el('b', null, c.cupom));
      btnCopia = el('button', null, 'Copiar'); btnCopia.type = 'button'; btnCopia.setAttribute('aria-label', 'Copiar o cupom ' + c.cupom);
      cp.appendChild(btnCopia); corpo.appendChild(cp);
    }
    if (c.contagem && c.fim) {
      var cont = el('div', 'pp-cont'), tm = el('span', null, ''); cont.appendChild(document.createTextNode('Termina em ')); cont.appendChild(tm); corpo.appendChild(cont);
      var fimMs = new Date(c.fim).getTime();
      var tic = function () { var r = fimMs - Date.now(); tm.textContent = fmtTempo(r); if (r <= 0 && !prev) { clearInterval(timer); fechar('fim'); } };
      tic(); timer = setInterval(tic, 1000);
    }
    var acao = c.botao_acao || 'pedido', btn = null;
    if (acao !== 'nenhum' && (c.botao_texto || acao === 'fechar')) {
      var rotulo = c.botao_texto || 'Fechar';
      if (acao === 'pedido') { btn = el('a', 'pp-btn', rotulo); btn.href = RAIZ + 'pedido.html' + (c.cupom ? '?cupom=' + encodeURIComponent(c.cupom) : ''); }
      else if (acao === 'link') { var u = urlSegura(c.botao_link, RAIZ); btn = el('a', 'pp-btn', rotulo); btn.href = u || '#'; if (/^https:\/\//.test(u || '') && u.indexOf(location.origin) !== 0) { btn.target = '_blank'; btn.rel = 'noopener'; } }
      else { btn = el('button', 'pp-btn', rotulo); btn.type = 'button'; }
      corpo.appendChild(btn);
    }
    if (fmt === 'modal' && btn && acao !== 'fechar') { var nao = el('button', 'pp-nao', 'Agora não'); nao.type = 'button'; corpo.appendChild(nao); nao.addEventListener('click', function () { fechar('nao'); }); }
    card.appendChild(corpo);
    if (fmt !== 'faixa') raiz.appendChild(card);

    var aberto = true, foco = null;
    function ev(n) { if (!prev && opts.aoEvento) try { opts.aoEvento(n); } catch (e) {} }
    function fechar(motivo) {
      if (!aberto) return; aberto = false; clearInterval(timer); document.removeEventListener('keydown', tecla, true);
      raiz.classList.remove('pp-on'); setTimeout(function () { raiz.remove(); }, prev ? 0 : 280);
      if (motivo !== 'acao' && motivo !== 'fim') ev('close');
      if (foco && foco.focus) try { foco.focus(); } catch (e) {}
      if (opts.aoFechar) try { opts.aoFechar(motivo); } catch (e) {}
    }
    function tecla(e) {
      if (e.key === 'Escape') { e.stopPropagation(); fechar('esc'); return; }
      if (e.key !== 'Tab' || fmt !== 'modal') return;
      var fs = card.querySelectorAll('a[href],button:not([disabled])'); if (!fs.length) return;
      var a = fs[0], z = fs[fs.length - 1];
      if (e.shiftKey && document.activeElement === a) { z.focus(); e.preventDefault(); } else if (!e.shiftKey && document.activeElement === z) { a.focus(); e.preventDefault(); }
    }
    if (prev) { raiz.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); }, true); }
    else {
      x.addEventListener('click', function () { fechar('x'); });
      if (fmt === 'modal') raiz.addEventListener('mousedown', function (e) { if (e.target === raiz) fechar('fundo'); });
      if (btnCopia) btnCopia.addEventListener('click', function () { copiar(c.cupom).then(function (ok) { btnCopia.textContent = ok ? 'Copiado ✓' : 'Copie à mão'; ev('cupom'); }); });
      if (btn) btn.addEventListener('click', function () {
        ev('click');
        if (acao === 'cupom') { copiar(c.cupom).then(function (ok) { btn.textContent = ok ? 'Cupom copiado ✓' : 'Copie o código acima'; ev('cupom'); }); return; }
        if (acao === 'fechar') { fechar('acao'); return; }
        setTimeout(function () { fechar('acao'); }, 0);
      });
      foco = document.activeElement;
      document.addEventListener('keydown', tecla, true);
    }
    var host = opts.host || document.body;
    if (!prev && fmt === 'faixa') host.insertBefore(raiz, host.firstChild); else host.appendChild(raiz);
    if (prev) raiz.className += ' pp-on';
    else requestAnimationFrame(function () { requestAnimationFrame(function () { raiz.classList.add('pp-on'); if (fmt === 'modal') { var f = btn || x; try { f.focus(); } catch (e) {} } }); });
    ev('view');
    return { el: raiz, fechar: fechar };
  }
  window.TQR_POPUP = { montar: montar, TEMAS: TEMAS, ICONES: ICONES };

  /* ===== visitante: decide se e quando mostrar ===== */
  if (!S || !S.getAttribute('data-local')) return; /* o painel só carrega a biblioteca */
  if (/[?&]popup=off\b/.test(location.search)) return;
  var forcar = /[?&]popup=ver\b/.test(location.search);
  function rpc(fn, corpo) {
    var ac = window.AbortController ? new AbortController() : null, t = ac && setTimeout(function () { ac.abort(); }, 7000);
    return fetch(SB.url + '/rest/v1/rpc/' + fn, { method: 'POST', keepalive: true, headers: { apikey: SB.key, 'Content-Type': 'application/json' }, body: JSON.stringify(corpo || {}), signal: ac ? ac.signal : undefined })
      .then(function (r) { clearTimeout(t); if (!r.ok) throw new Error('http' + r.status); return r.text(); }, function (e) { clearTimeout(t); throw e; })
      .then(function (tx) { return tx ? JSON.parse(tx) : null; });
  }
  function mobile() { return window.matchMedia ? window.matchMedia('(max-width:700px)').matches : innerWidth <= 700; }
  function elegivel(c) {
    return !!(c && c.titulo && (c.locais || []).indexOf(LOCAL) >= 0 && (c.dispositivos || []).indexOf(mobile() ? 'mobile' : 'desktop') >= 0);
  }
  function lerEstado() { try { return JSON.parse(localStorage.getItem('tqr_popup') || '{}'); } catch (e) { return {}; } }
  function gravaEstado(e) { try { localStorage.setItem('tqr_popup', JSON.stringify(e)); } catch (x) {} }
  function podeMostrar(c) {
    if (forcar) return true;
    var e = lerEstado(), mesma = e.v === c.versao;
    if (c.frequencia === 'sempre') return true;
    if (c.frequencia === 'sessao') { try { return sessionStorage.getItem('tqr_popup_s') !== String(c.versao); } catch (x) { return true; } }
    if (c.frequencia === 'uma_vez') return !(mesma && e.ultimo);
    if (c.frequencia === 'dias') return !(mesma && e.ultimo && Date.now() - e.ultimo < (c.frequencia_dias || 3) * 86400000);
    return true;
  }
  function marcaMostrado(c) {
    gravaEstado({ v: c.versao, ultimo: Date.now() });
    try { sessionStorage.setItem('tqr_popup_s', String(c.versao)); } catch (x) {}
  }
  function cookieVisivel() { var b = document.getElementById('cookieBar'); return !!(b && !b.hidden && b.offsetParent !== null); }
  function iniciar(c) {
    var mostrado = false;
    function mostra() {
      if (mostrado) return;
      if (cookieVisivel() && !forcar) { setTimeout(mostra, 1500); return; } /* não empilha com o aviso de cookies */
      mostrado = true; marcaMostrado(c);
      montar(c, { aoEvento: function (n) { rpc('registrar_popup_evento', { p_versao: c.versao, p_evento: n }).catch(function () {}); } });
    }
    if (forcar) { setTimeout(mostra, 400); return; }
    var g = c.gatilho || 'tempo', v = +c.gatilho_valor || 0;
    if (g === 'saida' && mobile()) { g = 'tempo'; v = 25; } /* sem "mouse saindo" no celular */
    if (g === 'tempo') setTimeout(mostra, Math.max(0, v) * 1000);
    else if (g === 'rolagem') {
      var onS = function () { var h = document.documentElement.scrollHeight - innerHeight; if (h > 0 && scrollY / h * 100 >= v) { removeEventListener('scroll', onS); mostra(); } };
      addEventListener('scroll', onS, { passive: true }); onS();
    } else {
      document.addEventListener('mouseout', function ex(e) { if (!e.relatedTarget && e.clientY <= 0) { document.removeEventListener('mouseout', ex); mostra(); } });
      setTimeout(mostra, 90000); /* rede de segurança: depois de 90 s mostra mesmo sem tentativa de sair */
    }
  }
  function comecar() {
    rpc('obter_popup_site').then(function (c) { if (elegivel(c) && podeMostrar(c)) iniciar(c); }).catch(function () {});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', comecar); else comecar();
})();
