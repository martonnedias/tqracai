/* Preços do blog e dos Termos: o painel manda.
   Preenche os <span data-v="chave"> da página com os valores de produtos e promoções que o painel grava (obter_vitrine).
   Se o banco não responder, ficam os valores de reserva que já estão escritos na página (vêm de temas/<tema>/tema.json).
   Chaves: un, combo-total, combo-un, combo-q, eco, sub, faixa-un, faixa-min, faixa-total. data-fmt="c" mostra sempre os centavos. */
(function () {
  'use strict';
  var SB = { url: 'https://elaczoriyaejkixkubxn.supabase.co', key: 'sb_publishable_NscsoGdrovVNuBol72Rh3Q_ov8i8lGv' };
  var alvos = document.querySelectorAll('[data-v]');
  if (!alvos.length || !window.fetch) return;

  function brl(v) { return 'R$ ' + Number(v).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  function rs(v) { return brl(v).replace(',00', ''); }

  function aplica(V) {
    if (!V || !V.produtos || !V.produtos.length) return;
    var main = V.produtos.filter(function (p) { return p.no_site !== false; })[0] || V.produtos[0];
    var un = +main.preco, combo = null, faixa = null;
    (V.promocoes || []).forEach(function (x) {
      var r = x.regra || {};
      if (x.tipo === 'combo' && r.itens && r.itens.length === 1 && r.itens[0].produto_id === main.id) {
        var c = { q: r.itens[0].qtd, preco: +r.preco };
        if (!combo || c.preco / c.q < combo.preco / combo.q) combo = c;
      }
      if (x.tipo === 'faixa_quantidade' && r.produto_id === main.id) {
        var fx = { min: +r.min, preco: +r.preco_unit };
        if (!faixa || fx.preco < faixa.preco) faixa = fx;
      }
    });
    Array.prototype.forEach.call(alvos, function (e) {
      var k = e.dataset.v, f = e.dataset.fmt === 'c' ? brl : rs, v = null;
      if (k === 'un') v = f(un);
      else if (combo && k === 'combo-total') v = f(combo.preco);
      else if (combo && k === 'combo-un') v = f(combo.preco / combo.q);
      else if (combo && k === 'combo-q') v = String(combo.q);
      else if (combo && k === 'eco') v = f(combo.q * un - combo.preco);
      else if (combo && k === 'sub') v = f(combo.q * un);
      else if (faixa && k === 'faixa-un') v = f(faixa.preco);
      else if (faixa && k === 'faixa-min') v = String(faixa.min);
      else if (faixa && k === 'faixa-total') v = f(faixa.min * faixa.preco);
      if (v) e.textContent = v;
    });
  }

  var ac = window.AbortController ? new AbortController() : null;
  var t = ac && setTimeout(function () { ac.abort(); }, 6000);
  fetch(SB.url + '/rest/v1/rpc/obter_vitrine', {
    method: 'POST', headers: { apikey: SB.key, 'Content-Type': 'application/json' }, body: '{}', signal: ac ? ac.signal : undefined
  }).then(function (r) { clearTimeout(t); return r.ok ? r.json() : null; }).then(aplica).catch(function () {});
})();
