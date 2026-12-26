# Gera as páginas do blog da TQR Açaí. Rode: python gerar_blog.py
import json, os, html, hashlib, re
D = os.path.dirname(os.path.abspath(__file__))

# Preços: vêm do painel (precos-site.js preenche os data-v). Aqui só a RESERVA, que sai de temas/<tema>/tema.json (um lugar só).
import sys
sys.path.insert(0, os.path.join(D, "..", "temas"))
import precos
_LOJA = json.load(open(os.path.join(D, "..", "loja.json"), encoding="utf-8"))
_TEMA = json.load(open(os.path.join(D, "..", "temas", _LOJA["tema"], "tema.json"), encoding="utf-8"))
P = precos.montar(_TEMA.get("precos"))
PRECOS_V = hashlib.md5(open(os.path.join(D, "..", "precos-site.js"), "rb").read()).hexdigest()[:8]


def pv(texto):
    """Troca [[p.chave]] pelo preço de reserva formatado. Falta de chave = erro (nada de preço esquecido à mão)."""
    return re.sub(r"\[\[p\.([a-z0-9_]+)\]\]", lambda m: P[m.group(1)], texto)
WA = "https://wa.me/5586995884770?text="
from urllib.parse import quote
POPUP_V = hashlib.md5(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "popup-site.js"), "rb").read()).hexdigest()[:8]
WA_MSG = WA + quote("Olá, TQR Açaí! 💜 Vim pelo blog e tenho uma dúvida.")
WA_ICON = '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M17.47 14.38c-.3-.15-1.75-.86-2.02-.96-.27-.1-.47-.15-.67.15-.2.3-.77.96-.94 1.16-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.39-1.47-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.6.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.21 3.07c.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.22 1.36.19 1.87.12.57-.09 1.75-.72 2-1.41.25-.69.25-1.29.17-1.41-.07-.12-.27-.2-.57-.35zM12.05 21.5a9.4 9.4 0 0 1-4.8-1.31l-.34-.2-3.57.94.95-3.48-.22-.36a9.43 9.43 0 0 1-1.45-5.03c0-5.2 4.24-9.44 9.45-9.44 2.52 0 4.89.99 6.67 2.77a9.37 9.37 0 0 1 2.76 6.68c0 5.2-4.24 9.43-9.44 9.43zm8.04-17.47A11.3 11.3 0 0 0 12.05.7C5.79.7.69 5.8.69 12.06c0 2 .52 3.96 1.52 5.68L.6 23.6l6-1.57a11.33 11.33 0 0 0 5.43 1.38c6.26 0 11.36-5.1 11.36-11.36 0-3.03-1.18-5.89-3.32-8.03z"/></svg>'

BASE = json.load(open(os.path.join(D, "..", "loja.json"), encoding="utf-8"))["url"]
OG_IMG = BASE + "img/og-image.jpg"


def ld(d):
    """JSON-LD seguro para dentro de <script> (sem '</')."""
    return json.dumps(d, ensure_ascii=False).replace("</", "<\\/")


def faq_do_texto(body):
    """Se o artigo tem 'Perguntas rápidas' (h3 + p), monta o FAQPage com as mesmas perguntas visíveis na página."""
    if "Perguntas rápidas" not in body:
        return None
    qa = re.findall(r"<h3>(.*?)</h3>\s*<p>(.*?)</p>", body.split("Perguntas rápidas", 1)[1], flags=re.S)
    if not qa:
        return None
    limpa = lambda t: re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", t))).strip()
    return {"@type": "FAQPage", "mainEntity": [{"@type": "Question", "name": limpa(q), "acceptedAnswer": {"@type": "Answer", "text": limpa(a)}} for q, a in qa]}


ARTICLES = [
{
"slug": "como-tomar-e-guardar-acai-na-garrafa",
"tag": "Guia rápido",
"title": "Como tomar e guardar o seu açaí na garrafa",
"desc": "O #TQR Açaí chega gelado e no ponto. Veja como aproveitar na hora e como guardar se for tomar depois.",
"img": "../img/foto-ea51.webp", "img_alt": "Garrafa de #TQR Açaí sobre o balcão",
"read": "3 min",
"body": """
<p class="lead">O #TQR Açaí chega até você gelado e no ponto de tomar. Não precisa esperar nada. Este guia mostra como aproveitar na hora e o que fazer se quiser guardar uma garrafa para depois.</p>

<h2>1. Recebeu? Agite e tome</h2>
<p>Com a tampa fechada, agite a garrafa por uns 10 segundos. Isso deixa a textura uniforme e bem cremosa. Depois é só abrir e aproveitar, direto da garrafa ou com canudo.</p>

<h2>2. Vai tomar mais tarde? Guarde na geladeira</h2>
<p>Se a garrafa for para o lanche da tarde ou para a noite, deixe na geladeira. Refrigerada, consuma em até 48 horas.</p>
<div class="box"><p><strong>Dica:</strong> comprou o combo de 3 ou o kit de 5? Deixe as garrafas dos próximos dias no freezer e uma na geladeira para tomar logo.</p></div>

<h2>3. Quer guardar por mais tempo? Use o freezer</h2>
<p>No freezer o açaí fica guardado até você querer. Na hora de tomar, tire a garrafa um pouco antes, agite e pronto.</p>

<h2>4. Levando para a rua</h2>
<p>A garrafa fechada de 300 ml cabe na bolsa e na mochila. Em dias quentes, uma bolsa térmica mantém o açaí gelado por mais tempo.</p>

<h2>Perguntas rápidas</h2>
<h3>Preciso esperar descongelar quando chega?</h3>
<p>Não. Ele chega gelado e no ponto de tomar.</p>
<h3>Posso deixar a garrafa fora da geladeira?</h3>
<p>Evite deixar muitas horas fora do frio. Em Teresina a temperatura passa fácil dos 30 graus, e o açaí perde o ponto e a segurança.</p>
<h3>Gosto mais firme, tipo raspadinha. Dá?</h3>
<p>Dá. Leve a garrafa da geladeira ao freezer por uns 30 a 40 minutos antes de tomar.</p>
""",
},
{
"slug": "acai-no-pos-treino",
"tag": "Energia",
"title": "Açaí no pós-treino: o que uma garrafa de 300 ml entrega",
"desc": "Calorias, carboidratos e proteínas do #TQR Açaí Tradicional, com dicas para encaixar a garrafa na rotina de treino.",
"img": "../img/hf-lifestyle.webp", "img_alt": "Mão segurando uma garrafa de #TQR Açaí ao ar livre depois do treino",
"read": "5 min",
"body": """
<p class="lead">Açaí e academia andam juntos há muito tempo no Brasil. Mas o que exatamente tem dentro de uma garrafa de #TQR Açaí? Abrimos a tabela nutricional para você decidir como e quando encaixar na sua rotina.</p>

<h2>O que tem em uma garrafa</h2>
<p>A receita do Tradicional leva <strong>200 g de açaí, 75 ml de leite, 20 g de leite em pó e 40 g de leite condensado</strong>. Por garrafa de 300 ml, isso dá:</p>
<table>
  <tr><th>Nutriente</th><th>Por garrafa</th><th>%VD*</th></tr>
  <tr><td>Valor energético</td><td>372 kcal</td><td>19%</td></tr>
  <tr><td>Carboidratos</td><td>59 g</td><td>20%</td></tr>
  <tr><td>Açúcares totais</td><td>52 g</td><td>–</td></tr>
  <tr><td>Proteínas</td><td>6,4 g</td><td>13%</td></tr>
  <tr><td>Gorduras totais</td><td>9,2 g</td><td>14%</td></tr>
  <tr><td>Fibras</td><td>2,7 g</td><td>11%</td></tr>
  <tr><td>Sódio</td><td>76 mg</td><td>4%</td></tr>
</table>
<p style="font-size:.85rem;color:var(--muted)">*Valores diários com base em uma dieta de 2.000 kcal.</p>

<h2>Por que ele combina com o pós-treino</h2>
<p>Depois de um treino puxado, o corpo pede energia. Os 59 g de carboidratos da garrafa ajudam a repor essa energia de um jeito prático, e as proteínas do leite somam 6,4 g. Por ser gelado e cremoso, também é uma boa pedida para quem treina no calor.</p>
<p>O açaí em si é conhecido pela cor roxa intensa, que vem das antocianinas, um tipo de antioxidante presente na fruta.</p>

<h2>Seja honesto com o seu objetivo</h2>
<p>O Tradicional é uma receita doce, com leite condensado, e isso aparece nos 52 g de açúcares. Para quem está ganhando massa ou precisa de energia rápida, ele cai bem. Para quem está controlando açúcar ou calorias, vale tratar a garrafa como um lanche completo, e não como um complemento.</p>
<div class="box"><p>Cada corpo e cada treino pedem uma estratégia diferente. Se você segue uma dieta com metas específicas, converse com um nutricionista sobre a melhor forma de encaixar o açaí.</p></div>

<h2>Como encaixar na rotina</h2>
<ul>
  <li><strong>Treino à tarde ou à noite:</strong> tire a garrafa do freezer pela manhã e leve gelada para a academia.</li>
  <li><strong>Treino de manhã cedo:</strong> deixe uma garrafa na geladeira desde a noite anterior e tome ao voltar para casa.</li>
  <li><strong>Semana cheia de treinos:</strong> o kit de <span data-v="faixa-min">[[p.faixa_min]]</span> garrafas sai por <span data-v="faixa-un">[[p.faixa]]</span> cada e a entrega é grátis.</li>
</ul>
""",
},
{
"slug": "acai-para-o-calor-de-teresina",
"tag": "Teresina",
"title": "Calor de Teresina: 5 momentos para ter açaí gelado no freezer",
"desc": "Do B-R-O-Bró ao lanche da criançada, veja quando um açaí na garrafa salva o dia e como montar o seu estoque gastando menos.",
"img": "../img/hf-combo.webp", "img_alt": "Três garrafas de #TQR Açaí sobre mesa de madeira com frutos de açaí",
"read": "4 min",
"body": """
<p class="lead">Quem mora em Teresina sabe: tem época em que o calor não dá trégua. Ter açaí gelado no freezer resolve muita coisa. Separamos cinco momentos em que a garrafa de #TQR Açaí faz diferença.</p>

<h2>1. A tarde mais quente do B-R-O-Bró</h2>
<p>Entre setembro e dezembro, o termômetro sobe e a vontade de algo gelado aparece todo dia às três da tarde. Com uma garrafa gelada na geladeira, é só agitar e tomar.</p>

<h2>2. Saída da academia</h2>
<p>Treinar no calor cansa em dobro. Uma garrafa gelada na mochila térmica vira o lanche do caminho de volta para casa.</p>

<h2>3. Lanche da criançada</h2>
<p>Cada um com a sua garrafa fechada de 300 ml. Ninguém briga pelo último copo e não tem bagunça de pote e colher.</p>

<h2>4. Visita chegando de surpresa</h2>
<p>Com algumas garrafas guardadas, você tem uma sobremesa pronta para servir. É só agitar e entregar uma para cada um.</p>

<h2>5. Aquela fome da madrugada</h2>
<p>A gente atende até as 2h. E se a vontade bater mais tarde, a garrafa que está na sua geladeira resolve.</p>

<h2>Como montar o estoque gastando menos</h2>
<p>Quanto mais garrafas você leva, menos paga por cada uma:</p>
<table>
  <tr><th>Pedido</th><th>Preço por garrafa</th><th>Total</th></tr>
  <tr><td>1 garrafa</td><td><span data-v="un" data-fmt="c">[[p.un_c]]</span></td><td><span data-v="un" data-fmt="c">[[p.un_c]]</span></td></tr>
  <tr><td>Combo <span data-v="combo-q">[[p.combo_q]]</span></td><td><span data-v="combo-un" data-fmt="c">[[p.combo_un_c]]</span></td><td><span data-v="combo-total" data-fmt="c">[[p.combo_c]]</span></td></tr>
  <tr><td><span data-v="faixa-min">[[p.faixa_min]]</span> garrafas</td><td><span data-v="faixa-un" data-fmt="c">[[p.faixa_c]]</span> + entrega grátis</td><td><span data-v="faixa-total" data-fmt="c">[[p.faixa_total_c]]</span></td></tr>
</table>
<p>Com o kit de 5, você garante uma garrafa por dia útil e não paga a entrega. É o jeito mais econômico de manter o freezer abastecido.</p>
""",
},
]

# Política de segurança do navegador (CSP) como <meta> (o GitHub Pages não deixa configurar cabeçalhos). Estas páginas não têm script inline.
# Mantenha igual à de temas/gerar_site.py; se a loja mudar de projeto Supabase, troque a URL.
CSP_META = ("<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'self'; script-src 'self' https://challenges.cloudflare.com "
            "https://www.googletagmanager.com https://connect.facebook.net; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
            "font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https:; connect-src 'self' https://elaczoriyaejkixkubxn.supabase.co "
            "https://challenges.cloudflare.com https://www.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com "
            "https://*.facebook.com https://connect.facebook.net https://feeds.behold.so; frame-src https://challenges.cloudflare.com; "
            "object-src 'none'; base-uri 'self'; form-action 'self'\">"
            "<meta name=\"referrer\" content=\"strict-origin-when-cross-origin\">")


def head(title, desc, canonical_rel, img, schema, tipo="article"):
    url = BASE + "blog/" + canonical_rel
    imgabs = BASE + img.replace("../", "")
    return f"""<!doctype html>
<html lang="pt-BR"><head>
<meta charset="utf-8">{CSP_META}<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(title)}</title>
<meta name="description" content="{html.escape(desc)}">
<meta name="theme-color" content="#1a0624">
<link rel="canonical" href="{url}">
<link rel="alternate" hreflang="pt-BR" href="{url}"><link rel="alternate" hreflang="x-default" href="{url}">
<meta property="og:type" content="{tipo}"><meta property="og:title" content="{html.escape(title)}">
<meta property="og:description" content="{html.escape(desc)}"><meta property="og:image" content="{imgabs}">
<meta property="og:url" content="{url}"><meta property="og:site_name" content="#TQR Açaí"><meta property="og:locale" content="pt_BR">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="{html.escape(title)}">
<meta name="twitter:description" content="{html.escape(desc)}"><meta name="twitter:image" content="{imgabs}">
<link rel="icon" href="../img/rotulo-128.webp">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<link rel="stylesheet" href="blog.css?v=7">
<script type="application/ld+json">{ld(schema)}</script>
<script src="../tema.js?v=1"></script>
</head><body>
<a class="skip" href="#conteudo">Ir para o conteúdo</a>
<header class="top"><div class="wrap">
  <a class="brand" href="../index.html"><img src="../img/rotulo-128.webp" alt="" width="42" height="42"><span>#TQR Açaí</span></a>
  <nav class="nav" id="menuNav" aria-label="Menu"><a href="../index.html#sabores">Cardápio</a><a href="../index.html#como">Como funciona</a><a href="../sobre.html">Sobre</a><a href="index.html">Blog</a><a class="nav-extra" href="../pontos.html">Meus pontos</a><button type="button" class="nav-tema" data-tema-toggle aria-pressed="false"><span class="tema-lbl">Tema claro</span><span class="tema-sw" aria-hidden="true"><svg class="i-sol" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4"/></svg><svg class="i-lua" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg></span></button></nav>
  <button type="button" class="tema-btn top" data-tema-toggle aria-pressed="false" aria-label="Mudar para o tema claro" title="Tema claro"><svg class="i-sol" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4"/></svg><svg class="i-lua" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg></button>
  <a class="top-pts" href="../pontos.html" aria-label="Consultar meus pontos" title="Meus pontos"><svg class="i-star" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2.8l2.7 5.9 6.4.7-4.8 4.3 1.4 6.3L12 16.8 6.3 20l1.4-6.3L2.9 9.4l6.4-.7L12 2.8z"/></svg></a>
  <a class="btn btn-gold" href="../pedido.html">Fazer pedido</a>
  <button type="button" class="menu-btn" id="menuBtn" aria-expanded="false" aria-controls="menuNav" aria-label="Abrir menu"><span></span><span></span><span></span></button>
</div></header>
"""

FOOT = """<footer><div class="wrap">
<div><strong style="color:#fff">#TQR Açaí</strong> · Sabor que refresca e energiza<br>Teresina – PI · Todos os dias, das 8h às 2h</div>
<div>WhatsApp: <a href="{wa}" target="_blank" rel="noopener">(86) 99588-4770</a><br>Instagram: <a href="https://instagram.com/tqracai" target="_blank" rel="noopener">@tqracai</a></div>
</div><div class="wrap" style="margin-top:16px;font-size:.8rem;gap:8px 18px;justify-content:flex-start"><a href="../politicas/termos.html">Termos de Uso</a><a href="../politicas/privacidade.html">Privacidade</a><a href="../politicas/cookies.html">Cookies</a><a href="../politicas/trocas-e-devolucoes.html">Trocas e devoluções</a></div><div class="wrap"><p class="dev-credit">Desenvolvido por <b>MD Solution</b></p></div></footer>
<script src="../marca-site.js?v=1" defer></script>
<script src="../blog/menu.js?v=2" defer></script>
<script src="../prova-social.js" data-local="blog" defer></script>
<script src="../precos-site.js?v={precos_v}" defer></script>
<script src="../popup-site.js?v={popup_v}" data-local="blog" defer></script>
</body></html>""".format(wa=WA_MSG, popup_v=POPUP_V, precos_v=PRECOS_V)

def dim(rel):
    """width/height reais da imagem (o navegador reserva o espaço antes de baixar: sem pulo de layout)."""
    import struct
    b = open(os.path.join(D, rel), "rb").read(40)
    assert b[:4] == b"RIFF" and b[8:12] == b"WEBP", "esperava WebP: " + rel
    if b[12:16] == b"VP8X":
        w = 1 + int.from_bytes(b[24:27], "little"); h = 1 + int.from_bytes(b[27:30], "little")
    elif b[12:16] == b"VP8 ":
        w, h = struct.unpack("<HH", b[26:30]); w &= 0x3FFF; h &= 0x3FFF
    else:  # VP8L
        v = int.from_bytes(b[21:25], "little"); w = (v & 0x3FFF) + 1; h = ((v >> 14) & 0x3FFF) + 1
    return f'width="{w}" height="{h}"'

def card(a):
    return f"""<a class="card" href="{a['slug']}.html">
  <div class="thumb"><img src="{a['img']}" alt="{html.escape(a['img_alt'])}" {dim(a['img'])} loading="lazy"></div>
  <div class="body"><span class="tag">{a['tag']} · {a['read']}</span><h2>{a['title']}</h2><p>{a['desc']}</p><span class="more">Ler artigo →</span></div>
</a>"""

def titulo_pag(t):
    """Título da aba/Google: até ~70 caracteres. Se o sufixo completo não couber, usa um menor (ou nenhum)."""
    for suf in (" | Blog #TQR Açaí", " | #TQR Açaí", ""):
        if len(t + suf) <= 70:
            return t + suf
    return t


DATE = "2026-10-08"
NEG = {"@type": "Organization", "@id": BASE + "#negocio", "name": "#TQR Açaí", "url": BASE, "logo": BASE + "img/rotulo.webp"}
for a in ARTICLES:
    url_a = BASE + "blog/" + a["slug"] + ".html"
    post = {"@type": "BlogPosting", "@id": url_a + "#artigo", "mainEntityOfPage": url_a, "url": url_a, "headline": a["title"],
            "description": a["desc"], "datePublished": DATE, "dateModified": DATE, "inLanguage": "pt-BR",
            "image": BASE + a["img"].replace("../", ""), "author": NEG, "publisher": NEG}
    trilha = {"@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": 1, "name": "Início", "item": BASE},
        {"@type": "ListItem", "position": 2, "name": "Blog", "item": BASE + "blog/"},
        {"@type": "ListItem", "position": 3, "name": a["title"], "item": url_a}]}
    grafo = [post, trilha] + ([faq_do_texto(a["body"])] if faq_do_texto(a["body"]) else [])
    schema = {"@context": "https://schema.org", "@graph": grafo}
    rel = [x for x in ARTICLES if x is not a]
    page = head(titulo_pag(a["title"]), a["desc"], a["slug"] + ".html", a["img"], schema) + f"""
<main class="narrow" id="conteudo">
  <div class="crumbs"><a href="../index.html">Início</a> › <a href="index.html">Blog</a> › {a['tag']}</div>
  <div class="a-head"><span class="eyebrow">{a['tag']}</span><h1>{a['title']}</h1>
  <div class="meta">Equipe #TQR Açaí · 8 de outubro de 2026 · {a['read']} de leitura</div></div>
  <div class="a-cover"><img src="{a['img']}" alt="{html.escape(a['img_alt'])}" {dim(a['img'])} fetchpriority="high"></div>
  <article class="content">{a['body']}</article>
  <div class="cta">
    <img src="../img/rotulo.webp" alt="" width="110" height="110" loading="lazy">
    <div><h3>Bateu a vontade? <span class="gold">Tem #TQR no seu bairro.</span></h3>
    <p>300 ml por <span data-v="un">[[p.un]]</span> · Combo <span data-v="combo-q">[[p.combo_q]]</span> por <span data-v="combo-total">[[p.combo]]</span> · <span data-v="faixa-min">[[p.faixa_min]]</span> ou mais a <span data-v="faixa-un">[[p.faixa]]</span> cada com entrega grátis. Delivery em toda Teresina, das 8h às 2h.</p>
    <div class="btns"><a class="btn btn-gold" href="../pedido.html">Montar meu pedido</a></div></div>
  </div>
</main>
<section class="related"><div class="wrap"><h2>Leia também</h2><div class="cards">{''.join(card(x) for x in rel)}</div></div></section>
""" + FOOT
    open(os.path.join(D, a["slug"] + ".html"), "w", encoding="utf-8").write(pv(page))

schema = {"@context": "https://schema.org", "@graph": [
    {"@type": "Blog", "@id": BASE + "blog/#blog", "url": BASE + "blog/", "name": "Blog #TQR Açaí", "inLanguage": "pt-BR", "publisher": NEG,
     "blogPost": [{"@type": "BlogPosting", "headline": a["title"], "url": BASE + "blog/" + a["slug"] + ".html", "datePublished": DATE} for a in ARTICLES]},
    {"@type": "BreadcrumbList", "itemListElement": [{"@type": "ListItem", "position": 1, "name": "Início", "item": BASE},
                                                     {"@type": "ListItem", "position": 2, "name": "Blog", "item": BASE + "blog/"}]}]}
idx = head("Blog #TQR Açaí | Dicas de açaí na garrafa em Teresina",
           "Dicas para tomar, guardar e aproveitar o açaí na garrafa #TQR Açaí, direto de Teresina.", "", "../img/og-image.jpg", schema, "website") + f"""
<section class="b-hero"><div class="wrap"><span class="eyebrow">Blog #TQR</span>
<h1>Dicas para aproveitar <span class="script gold">cada garrafa</span></h1>
<p>Como conservar, quando tomar e como economizar no seu açaí de todo dia.</p></div></section>
<main class="wrap" id="conteudo"><div class="cards">{''.join(card(a) for a in ARTICLES)}</div></main>
""" + FOOT
open(os.path.join(D, "index.html"), "w", encoding="utf-8").write(pv(idx))
print("Blog gerado:", len(ARTICLES), "artigos")
