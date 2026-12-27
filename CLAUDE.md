# #TQR Açaí — guia para o Claude

Site estático (GitHub Pages) + painel "Central TQR" (`admin/`) + banco Supabase da loja. Idioma de tudo: português do Brasil. O dono (Martonne) é leigo: explique simples, comece pelo resultado.

## Regras do dono (valem sempre)
- **O merge de PR é dele.** Abra o PR e pare; nunca mescle.
- **Banco da loja (produção): nada sem pedir.** Migração aplicada, função publicada ou dado alterado exige ok novo e explícito, cada vez. Correções de banco ficam como migração no repositório (`supabase/migrations/`, com desfazer em `supabase/opcional/`).
- **Limpeza de dados só com "pode zerar".** Antes, fazer backup e contar.
- **O popup do site fica DESLIGADO** até ele decidir como serão os cupons.
- Avise o que vai fazer antes de fazer.

## Como o site é feito
- Páginas geradas: `index.html`, `pedido.html`, `sobre.html`, `pontos.html`, `revenda.html`, `blog/*.html`, `politicas/*.html`. **Nunca edite à mão.** Edite as fontes (`temas/base/*.tpl.html`, `temas/acai/blocos/*.html`, `temas/_comum/blocos/*.html`, `temas/acai/tema.json`, `blog/gerar_blog.py`, `politicas/gerar_politicas.py`) e rode `python3 temas/gerar_site.py`, `python3 blog/gerar_blog.py`, `python3 politicas/gerar_politicas.py`.
- Escritos à mão: `site.js`, `site.css`, `admin/`, `mestre/`, `popup-site.js`, `prova-social.js`.
- **Preços nunca ficam escritos à mão.** Quem manda é o painel (Produtos e Promoções). Nas fontes use `{{p.chave}}` (blog e políticas: `[[p.chave]]`) com `<span data-v="chave">` para o navegador trocar pelo valor do painel; a única cópia de reserva é o bloco `precos` de `temas/acai/tema.json`. Detalhes em `temas/LEIA-ME.md`. O teste `tests/precos.test.js` falha se aparecer preço fixo.
- Testes: `tests/*.test.js` (Playwright, Chromium já instalado) e `tests/*.test.sql` (num Postgres descartável, nunca na loja). Rode todos antes de abrir PR.

## Skills do projeto
Toda parte do trabalho usa a skill apropriada, para evitar retrabalho e manter consistência. Se uma skill da lista não existir na sessão, use a equivalente mais próxima e diga qual.

| Parte | Skill | Observação |
|---|---|---|
| Design e telas (site, pedido, painel) | `impeccable:impeccable` + `ecc:frontend-design-direction` | **Design sempre com Frontend Design + Impeccable.** Marca: roxo e dourado, tom descontraído. |
| Estrutura e padrões do front | `ecc:frontend-patterns`, `agent-skills:frontend-ui-engineering` | Respeitar o gerador de páginas (ver acima). |
| Acessibilidade | `design:accessibility-review`, `ecc:accessibility` | Painel e tela de pedido. |
| Copy do site e da interface | `design:ux-copy`, `marketing-skills:copy-editing`, `marketing-skills:copywriting` | **Toda tela ou funcionalidade nova passa por revisão de copy antes de ser considerada terminada.** Termos e Privacidade só mudam com decisão do dono. |
| Banco (estrutura, índices, RLS, permissões) | `ecc:database-reviewer`, `ecc:postgres-patterns`, `ecc:database-migrations` | Só migração no repositório; aplicar só com ok. |
| Segurança | `ecc:security-review`, `agent-skills:security-and-hardening`, `ecc:security-reviewer` | Login, permissões, formulários públicos, pedido e rastreio, dados de clientes (LGPD). Testes só no próprio sistema, sem dado real de cliente. |
| Testes | `agent-skills:test-driven-development`, `ecc:e2e-testing` | Correção de bug começa por teste que falha. |
| SEO e busca por IA | `claude-seo:seo`, `marketing-skills:seo-audit`, `marketing-skills:schema`, `marketing-skills:ai-seo` | Dados estruturados, sitemap, robots, páginas do blog. |
| Desempenho | `agent-skills:webperf` | Imagens, fontes, scripts. |
| Revisão de código antes do PR | `code-review`, `agent-skills:code-review-and-quality` | |
| Marketing e conversão | `marketing-skills:cro`, `marketing-skills:popups` | Popup continua desligado. |

Revisões independentes (banco, segurança, copy, SEO, acessibilidade...) rodam **em paralelo, cada uma num agente com branch próprio**, e o resultado é juntado **num PR só** para o dono aprovar.
