"""Preços de RESERVA do site (um lugar só).

Quem manda nos preços é o painel (Central TQR > Produtos e Promoções): o site, o blog e os Termos preenchem os
valores com os do painel quando a página abre (`obter_vitrine`). Os números abaixo só aparecem se o banco não
responder, ou em textos que o navegador não consegue trocar (descrição do Google, dados estruturados).
Para mudar a reserva, edite o bloco "precos" de temas/<tema>/tema.json e gere de novo. NUNCA escreva preço à mão em
template, bloco, gerador ou site.js: use {{p.chave}} (ver chaves abaixo) e, onde o painel deve mandar, <span data-v="chave">.
"""


def _brl(v, cheio=False):
    s = f"{float(v):,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
    if not cheio and s.endswith(",00"):
        s = s[:-3]
    return "R$ " + s


def montar(precos):
    """Recebe {un, combo_q, combo, faixa_min, faixa} e devolve os textos prontos ({{p.chave}}). Sem 'precos': só attrs vazio."""
    if not precos:
        return {"attrs": ""}
    un, cq, combo = float(precos["un"]), int(precos["combo_q"]), float(precos["combo"])
    fm, faixa = int(precos["faixa_min"]), float(precos["faixa"])
    sub = un * cq
    return {
        # texto curto ("R$ 14") e completo ("R$ 14,00"; sufixo _c)
        "un": _brl(un), "un_c": _brl(un, True), "un_n": _brl(un)[3:],
        "combo": _brl(combo), "combo_n": _brl(combo)[3:], "combo_c": _brl(combo, True), "combo_q": str(cq),
        "combo_un": _brl(combo / cq), "combo_un_c": _brl(combo / cq, True),
        "sub": _brl(sub), "sub_c": _brl(sub, True), "eco": _brl(sub - combo), "eco_c": _brl(sub - combo, True),
        "faixa": _brl(faixa), "faixa_c": _brl(faixa, True), "faixa_n": _brl(faixa)[3:], "faixa_min": str(fm),
        "faixa_total": _brl(fm * faixa), "faixa_total_c": _brl(fm * faixa, True),
        "faixa_preco": f"R$ {int(faixa)}–{int(-(-un // 1))}",  # "R$ 14–17" (de menor a maior preço da unidade)
        # números crus para o site.js (atributos data-p-* no <html>); só valem se o banco não responder
        "raw_un": f"{un:.2f}", "raw_cq": str(cq), "raw_combo": f"{combo:.2f}", "raw_fm": str(fm), "raw_faixa": f"{faixa:.2f}",
        "un_schema": f"{un:.2f}",
    } | {"attrs": f'data-p-un="{un:.2f}" data-p-cq="{cq}" data-p-c="{combo:.2f}" data-p-fm="{fm}" data-p-f="{faixa:.2f}"'}
