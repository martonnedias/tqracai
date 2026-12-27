#!/usr/bin/env python3
"""Gera a página inicial (index.html), a página de pedido (pedido.html) e o tema.css a partir de um tema + os dados da loja.

Uso:  python3 temas/gerar_site.py                  (usa loja.json da raiz; o tema vem de "tema" nele)
      python3 temas/gerar_site.py --tema pizzaria  (força outro tema)
      python3 temas/gerar_site.py --saida /tmp/x   (escreve em outra pasta, sem tocar no site)

Um tema é a pasta temas/<id>/ com tema.json e blocos/<secao>.html. Seção que o tema não traz vem de temas/_comum/blocos/.
Nos blocos e no esqueleto (temas/base/index.tpl.html), {{loja.x}} e {{tema.x}} viram os valores dos dois JSON.
"""
import argparse, base64, colorsys, hashlib, html, json, os, re, sys

import precos  # preços de reserva (temas/precos.py)

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VAR = re.compile(r"\{\{([a-z0-9_]+(?:\.[a-z0-9_]+)?)\}\}")

# Política de segurança do navegador (CSP), escrita como <meta> porque o GitHub Pages não deixa configurar cabeçalhos.
# Só roda script do próprio site, da Cloudflare (robô), do Google/Meta (rastreio, só se o cliente aceitar cookies) e os scripts
# inline do esqueleto, liberados um a um pelo hash (sem 'unsafe-inline'). Se a loja mudar de projeto Supabase, troque a URL abaixo.
SUPABASE_URL = "https://elaczoriyaejkixkubxn.supabase.co"
CSP = ("default-src 'self'; script-src 'self' {hashes} https://challenges.cloudflare.com https://www.googletagmanager.com https://connect.facebook.net; "
       "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https:; "
       "connect-src 'self' " + SUPABASE_URL + " https://challenges.cloudflare.com https://www.googletagmanager.com https://*.google-analytics.com "
       "https://*.analytics.google.com https://*.facebook.com https://connect.facebook.net https://feeds.behold.so; "
       "frame-src https://challenges.cloudflare.com; object-src 'none'; base-uri 'self'; form-action 'self'")


def com_csp(html):
    """Troca <!--CSP--> pelas metatags de CSP e referrer, com o hash de cada <script> inline (sem atributos) da página."""
    hashes = " ".join("'sha256-" + base64.b64encode(hashlib.sha256(m.group(1).encode("utf-8")).digest()).decode() + "'"
                      for m in re.finditer(r"<script>(.*?)</script>", html, re.S))
    meta = ('<meta http-equiv="Content-Security-Policy" content="' + CSP.format(hashes=hashes).replace("  ", " ") + '">\n'
            '<meta name="referrer" content="strict-origin-when-cross-origin">')
    return html.replace("<!--CSP-->", meta)


def ler(caminho):
    with open(caminho, encoding="utf-8") as f:
        return f.read()


def carregar_json(caminho):
    return json.loads(ler(caminho))


def resolve(texto, ctx, onde):
    """Troca {{loja.x}} / {{tema.x}}; valores podem conter outras variáveis (até 3 níveis)."""
    for _ in range(3):
        def troca(m):
            chave = m.group(1)
            if "." not in chave:
                return m.group(0)
            grupo, nome = chave.split(".")
            if grupo not in ctx or nome not in ctx[grupo]:
                sys.exit(f"ERRO: variável {{{{{chave}}}}} sem valor ({onde})")
            return str(ctx[grupo][nome])
        novo = VAR.sub(troca, texto)
        if novo == texto:
            break
        texto = novo
    return texto


def versao(nome):
    """Versão pelo conteúdo do arquivo: mudou o CSS/JS, muda a URL e o navegador baixa de novo (sem cache velho)."""
    return hashlib.md5(open(os.path.join(RAIZ, nome), "rb").read()).hexdigest()[:8]


def hex_ok(c):
    return bool(re.fullmatch(r"#[0-9a-fA-F]{6}", c or ""))


def rgb(c):
    return [int(c[1:3], 16), int(c[3:5], 16), int(c[5:7], 16)]


def mix(a, b, t):
    x, y = rgb(a), rgb(b)
    return "#" + "".join("%02x" % max(0, min(255, round(x[i] + (y[i] - x[i]) * t))) for i in range(3))


def roxos_padrao():
    """Lê do site.css os roxos decorativos (--puN) com os valores padrão."""
    css = ler(os.path.join(RAIZ, "site.css"))
    raiz = css[:css.index("}\n") + 2]
    return {n: v.strip() for n, v in re.findall(r"(--(?:pu|go)\d+):([^;]+);", raiz)}


def tinge(a, matiz):
    """Troca só o matiz (mesma conta do marca-site.js): o roxo decorativo acompanha a cor de destaque."""
    h, l, s = colorsys.rgb_to_hls(a[0] / 255, a[1] / 255, a[2] / 255)
    r, g, b = colorsys.hls_to_rgb(matiz, l, s)
    return [round(r * 255), round(g * 255), round(b * 255)]


def css_cores(c):
    """Mesmas contas do marca-site.js, para o tema valer já na primeira pintura e igual ao painel."""
    if not c:
        return "/* tema sem cores próprias: vale o visual padrão do site.css */\n"
    v = {}
    d, d2, f, f2 = c.get("destaque"), c.get("destaque2"), c.get("fundo"), c.get("fundo2")
    for k, x in (("destaque", d), ("destaque2", d2), ("fundo", f), ("fundo2", f2)):
        if x and not hex_ok(x):
            sys.exit(f"ERRO: cor inválida em tema.cores.{k}: {x}")
    if d:
        d2 = d2 or mix(d, "#ffffff", .55)
        v.update({"--gold": d, "--gold2": d2, "--gold3": mix(d, "#000000", .22), "--gold4": mix(d, d2, .55),
                  "--gold5": mix(d, d2, .62), "--gold-rgb": ",".join(map(str, rgb(d)))})
        matiz = colorsys.rgb_to_hls(*[x / 255 for x in rgb(d)])[0]
        for nome, base in roxos_padrao().items():
            a = rgb(base) if base.startswith("#") else [int(x) for x in base.split(",")]
            t = tinge(a, matiz)
            v[nome] = ("#" + "".join("%02x" % x for x in t)) if base.startswith("#") else ",".join(map(str, t))
    if f:
        f2 = f2 or mix(f, "#ffffff", .04)
        v.update({"--bg": f, "--bg2": f2, "--bg3": mix(f2, "#ffffff", .04), "--bg4": mix(f, "#ffffff", .12),
                  "--card": mix(f2, "#ffffff", .05), "--bg-rgb": ",".join(map(str, rgb(f)))})
    return ":root{" + ";".join(f"{k}:{x}" for k, x in v.items()) + "}\n"


def limpa(t):
    """Tira tags e entidades de um trecho de HTML (para o texto das perguntas do FAQ nos dados estruturados)."""
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", t))).strip()


def json_seguro(d):
    """JSON para dentro de <script type=application/ld+json>: sem '</' (não fecha a tag por engano)."""
    return json.dumps(d, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")


def schema(loja, tema, pag, corpo, r):
    """Dados estruturados (JSON-LD) da página: negócio local, site, página, trilha de navegação e, quando existirem
    na página, produto e perguntas frequentes. Só entram fatos que já estão em loja.json / tema.json / no próprio HTML."""
    base = loja["url"]
    neg = {"@type": tema.get("tipo_schema", "FoodEstablishment"), "@id": base + "#negocio", "name": loja["nome"], "url": base,
           "description": r(tema["descricao"]), "servesCuisine": tema["cozinha"], "telephone": loja["telefone_e164"],
           "priceRange": tema["faixa_preco"],
           "address": {"@type": "PostalAddress", "addressLocality": loja["cidade"], "addressRegion": loja["uf"], "addressCountry": "BR"},
           "areaServed": {"@type": "City", "name": loja["cidade"]}, "openingHours": loja["horario_schema"],
           "paymentAccepted": loja["pagamentos"], "currenciesAccepted": "BRL", "taxID": loja["cnpj"],
           "sameAs": [loja["instagram_url"]], "image": base + "img/og-image.jpg", "logo": base + loja["logo"]}
    grafo = [neg]
    home = pag["arquivo"] == "index.html"
    if home:
        grafo.append({"@type": "WebSite", "@id": base + "#site", "url": base, "name": loja["nome"], "inLanguage": "pt-BR",
                      "publisher": {"@id": base + "#negocio"}})
    tipo = "AboutPage" if pag["arquivo"] == "sobre.html" else "WebPage"
    web = {"@type": tipo, "@id": pag["url"] + "#pagina", "url": pag["url"], "name": r(pag["titulo"]), "description": r(pag["descricao"]),
           "inLanguage": "pt-BR", "isPartOf": {"@id": base + "#site"}, "about": {"@id": base + "#negocio"}}
    if not home:
        web["breadcrumb"] = {"@id": pag["url"] + "#trilha"}
    grafo.append(web)
    if not home:
        grafo.append({"@type": "BreadcrumbList", "@id": pag["url"] + "#trilha", "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": "Início", "item": base},
            {"@type": "ListItem", "position": 2, "name": r(pag["titulo"]).split(" | ")[0], "item": pag["url"]}]})
    prod = tema.get("produto")
    if home and prod:
        grafo.append({"@type": "Product", "@id": base + "#produto", "name": prod["nome"], "description": prod["descricao"],
                      "image": base + prod["imagem"], "brand": {"@type": "Brand", "name": loja["nome"]},
                      "offers": {"@type": "Offer", "price": prod["preco"], "priceCurrency": "BRL", "url": base + "pedido.html",
                                 "availability": "https://schema.org/InStock", "seller": {"@id": base + "#negocio"}}})
    perguntas = re.findall(r"<details><summary>(.*?)</summary><p>(.*?)</p></details>", corpo, flags=re.S)
    if perguntas:
        grafo.append({"@type": "FAQPage", "@id": pag["url"] + "#perguntas", "inLanguage": "pt-BR", "mainEntity": [
            {"@type": "Question", "name": limpa(q), "acceptedAnswer": {"@type": "Answer", "text": limpa(x)}} for q, x in perguntas]})
    return json_seguro({"@context": "https://schema.org", "@graph": grafo})


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--loja", default=os.path.join(RAIZ, "loja.json"))
    ap.add_argument("--tema")
    ap.add_argument("--saida", default=RAIZ)
    a = ap.parse_args()
    loja = carregar_json(a.loja)
    loja.setdefault("prefixo_pedido", "PED")
    loja.setdefault("blog_nome", loja["nome"])
    loja.setdefault("logo_mini", loja["logo"])  # versão pequena do logo (cabeçalho, ícone, avatar): pesa pouco
    tid = a.tema or loja["tema"]
    pasta = os.path.join(RAIZ, "temas", tid)
    if not os.path.isdir(pasta):
        sys.exit(f"ERRO: tema '{tid}' não existe em temas/")
    tema = carregar_json(os.path.join(pasta, "tema.json"))
    p = precos.montar(tema.get("precos"))
    if p and tema.get("produto"):
        tema["produto"]["preco"] = p["un_schema"]  # um preço só: o da reserva em tema.json
    ctx = {"loja": loja, "tema": tema, "p": p}

    paginas = tema.get("paginas", {})

    def monta(secoes, pag, arquivo):
        partes = []
        for s in secoes:
            for base in (pasta, os.path.join(RAIZ, "temas", "_comum")):
                cam = os.path.join(base, "blocos", s + ".html")
                if os.path.exists(cam):
                    partes.append(resolve(ler(cam), {**ctx, "pag": pag}, f"bloco {s}").rstrip("\n"))
                    break
            else:
                sys.exit(f"ERRO: seção '{s}' não existe no tema nem em _comum")
        if pag.get("classe_main") == "pagina":
            # página extra: o primeiro título da página vira o h1 (uma página precisa de um h1)
            corpo = "\n".join(partes)
            corpo = re.sub(r"<h2(\b[^>]*)>(.*?)</h2>", r'<h1\1>\2</h1>', corpo, count=1, flags=re.S)
            partes = [corpo]
        modelo = ler(os.path.join(RAIZ, "temas", "base", "index.tpl.html"))
        corpo_html = "\n".join(partes)
        pag = {**pag, "arquivo": arquivo}
        ldjson = schema(loja, tema, pag, corpo_html, lambda t: resolve(t, {**ctx, "pag": pag}, f"schema de {arquivo}"))
        html = modelo.replace("{{secoes}}", corpo_html).replace("{{schema}}", ldjson)
        html = com_csp(resolve(html, {**ctx, "pag": pag}, f"esqueleto de {arquivo}"))
        sobra = re.findall(r"\{\{[^}]*\}\}", html)
        if sobra:
            sys.exit(f"ERRO: variáveis sem resolver em {arquivo}: " + ", ".join(sorted(set(sobra))))
        os.makedirs(a.saida, exist_ok=True)
        with open(os.path.join(a.saida, arquivo), "w", encoding="utf-8", newline="\n") as f:
            f.write(html)

    # Páginas extras do tema (ex.: pontos.html, revenda.html). O que o tema não move para fora continua na página inicial.
    redir = {"#" + k: v["arquivo"] for k, v in paginas.items()}
    for k in paginas:
        for sec in paginas[k]["secoes"]:
            if sec != "final":
                redir["#" + sec] = paginas[k]["arquivo"]
    script_hash = ("<script>(function(){var m=" + json.dumps(redir) + ",d=m[location.hash];if(d)location.replace(d);})();</script>") if redir else ""
    comum = {"inicio": "#topo", "link_pontos": paginas["pontos"]["arquivo"] if "pontos" in paginas else "#pontos",
             "rodape_links": tema.get("rodape_links", ""), "classe_main": "", "local": "inicio",
             "titulo": tema["titulo"], "descricao": tema["descricao"], "og_titulo": tema["og_titulo"],
             "og_descricao": tema["og_descricao"], "url": loja["url"], "script_hash": script_hash,
             "popup_v": versao("popup-site.js"), "popup_local": "inicio", "css_v": versao("site.css"), "js_v": versao("site.js"), "tema_v": versao("tema.js"), "marca_v": versao("marca-site.js"), "efeitos_v": versao("efeitos.js"), "prova_v": versao("prova-social.js")}
    monta(tema["secoes"], comum, "index.html")
    for k, pg in paginas.items():
        pag = {**comum, "inicio": "index.html", "classe_main": "pagina", "local": k, "popup_local": "institucional", "script_hash": "",
               "titulo": pg["titulo"], "descricao": pg["descricao"], "og_titulo": pg["titulo"],
               "og_descricao": pg["descricao"], "url": loja["url"] + pg["arquivo"]}
        monta(pg["secoes"], pag, pg["arquivo"])
    ped = com_csp(resolve(ler(os.path.join(RAIZ, "temas", "base", "pedido.tpl.html")), {**ctx, "pag": {**comum, "popup_local": "pedido"}}, "pedido"))
    sobra = re.findall(r"\{\{[^}]*\}\}", ped)
    if sobra:
        sys.exit("ERRO: variáveis sem resolver em pedido.html: " + ", ".join(sorted(set(sobra))))
    with open(os.path.join(a.saida, "pedido.html"), "w", encoding="utf-8", newline="\n") as f:
        f.write(ped)
    with open(os.path.join(a.saida, "tema.css"), "w", encoding="utf-8", newline="\n") as f:
        f.write(css_cores(tema.get("cores")))
    print(f"Site gerado: tema '{tid}' ({len(tema['secoes'])} seções, {len(paginas)} páginas extras) -> {a.saida}")


if __name__ == "__main__":
    main()
