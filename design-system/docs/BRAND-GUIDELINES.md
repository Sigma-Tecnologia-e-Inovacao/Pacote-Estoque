# BR Inova — Design System

Sistema de design da **plataforma BR Inova**, o app interno de gestão de inovação da **Calçados Beira Rio S.A.** A identidade é a da Beira Rio (vermelho `#D71920`, grafite `#161616`, logo da esfera); a interface é a de uma ferramenta de gestão de portfólio: densa, tabular, quase toda em branco e cinza, com o vermelho reservado para ação e alerta.

## Fontes deste sistema

Tudo aqui foi lido do codebase montado **`br-inova/`** (monorepo `app-gestao-inovacao`), especificamente:

- `frontend/src/design-system/tokens.css` — fonte única dos tokens (copiada valor a valor)
- `frontend/src/design-system/primitives/` e `patterns/` — inventário de componentes
- `frontend/src/app/layout/AppShell.tsx`, `frontend/src/modules/**` — telas do produto
- `frontend/tailwind.config.ts` — mapeamento Tailwind → custom properties
- `docs/design/05-design-tokens.md` — derivação das cores a partir do logo e verificação de contraste
- `frontend/public/brand/logo.png` — o único ativo de marca do repositório

Não havia Figma, deck nem manual de marca anexado. Nenhum link externo foi fornecido.

## Fonte da verdade: o repositório `br-inova`

**O que o `br-inova` renderiza é o padrão. Se este pacote divergir dele, o defeito é deste pacote.** Não derive valores de prints, de memória ou do Tailwind "padrão": leia o código do `br-inova` e confira com o harness de paridade (`parity/README.md`). Quatro armadilhas já custaram retrabalho:

1. **A escala de espaçamento do Tailwind do `br-inova` é redefinida** (`frontend/tailwind.config.ts`, `theme.extend.spacing`). A chave N de *qualquer* utilitário que usa a escala (`p-N`, `m-N`, `gap-N`, `w-N`, `h-N`, `translate-x-N`…) vale `var(--space-N)`:

   | Chave | Tailwind padrão | No `br-inova` |
   |---|---|---|
   | `5` | 20px | **24px** |
   | `6` | 24px | **32px** |
   | `8` | 32px | **48px** |

   Chaves não redefinidas (`0.5`, `1.5`, `2.5`, `7`, `10`, `11`, `12`, `16`…) mantêm o valor padrão. Consequências reais: card `md` (`p-6`) tem 32px, o logo do cabeçalho (`h-8`) tem 48px, o avatar (`w-8 h-8`) tem 48px e o ícone do menu (`w-5 h-5`) tem 24px.
2. **Cada `text-*` do Tailwind traz uma altura de linha** (`text-xs` 16px, `text-sm` 20px, `text-base` 24px, `text-lg` 28px, `text-2xl` 32px; `leading-tight` = 1,25). Estão nos tokens `--line-height-*` e `--leading-tight`. Sem eles, botões, campos e linhas de tabela ficam 1–3px fora, e o erro se soma.
3. **O app usa o `preflight` do Tailwind** (botão sem borda, `svg`/`img` em bloco, `a` herdando cor, títulos sem tamanho próprio). Está portado em `tokens/base.css`. Não acrescente estilo base que o `br-inova` não tenha.
4. **A fonte Inter vem do Google Fonts** (`<link>` do `index.html` do `br-inova`, pesos 400/500/700). `tokens/fonts.css` faz o mesmo por `@import`. Nunca fixe URLs de arquivo do `gstatic`: elas mudam de versão e passam a responder 404, e o texto cai para a fonte do sistema sem nenhum erro visível.

## O produto

**BR Inova** — plataforma web modular que gerencia o pipeline de inovação INOV### sincronizado do Notion: acompanha projetos, cobra atualizações da equipe, gera status reports e insights com IA, e mede compliance (quem atualizou o quê dentro da janela de 14 dias).

Um único produto, uma única superfície: app web autenticado, desktop-first com adaptação mobile. Módulos: Core/Auth, Projetos, Equipe & Updates, Dashboard, Status Report, Insights, Personas. Stack original: React 18 + Vite + Tailwind (frontend), Next.js 15 API (backend).

Não existe site institucional, app mobile nem material de marketing neste repositório.

---

## Fundamentos de conteúdo

**Idioma: português do Brasil, sempre.** Toda a interface, todos os `aria-label`, todas as mensagens de erro. Termos de domínio ficam em português (Estágio, Aderência, Compliance, Parado, Em dia, Atrasada). Só nomes de módulo consagrados ficam em inglês: "Dashboard", "Status Report", "Insights", "Updates".

**Voz: neutra e operacional, terceira pessoa.** A interface descreve fatos, não conversa. "Nenhum membro corresponde aos filtros aplicados." "Snapshot capturado às 14:02 · 22 registros gravados." Não há "nós", não há "você" fora de instruções diretas ("Informe o e-mail.", "Use 'Forçar' para ignorar o intervalo mínimo.").

**Capitalização: sentence case.** "Capturar snapshot", "Projetos parados", "Ranking de compliance". MAIÚSCULAS só em rótulos de seção de 12px (`SectionHeading`) e cabeçalhos de tabela. Nunca Title Case Em Português.

**Rótulos de seção são substantivos curtos**, sem verbo: "Indicadores instantâneos", "Tendência histórica", "Projetos parados". Botões são verbo no infinitivo: "Atualizar", "Entrar", "Limpar filtros", "Tentar novamente", "Cobrar update".

**Números aparecem com precisão explícita e unidade.** "86,4%" (vírgula decimal), "19 / 22 projetos", "Janela de 14 dias", "Mostrando 1–20 de 87". Datas em `dd/mm/aaaa`, horas em `HH:mm`, formatadas com `Intl.*('pt-BR')`.

**Toda regra de cálculo é declarada na tela.** O Dashboard imprime a janela vigente, o escopo e os estágios excluídos acima dos KPIs — o produto não pede confiança cega em um número.

**Mensagens de erro dizem o que houve e o que fazer.** "E-mail ou senha incorretos." "Não foi possível conectar ao servidor. Tente novamente." "Nenhum projeto no escopo. Sincronize com o Notion ou ajuste a regra vigente." Nunca códigos crus sem tradução.

**Estados vazios mudam conforme a causa** — sem dados ("Nenhuma pessoa cadastrada. Importe os dados na tela de Sincronização.") é diferente de filtro restritivo ("Nenhum membro corresponde aos filtros aplicados.").

**Sem emoji. Sem exclamação. Sem humor.** O separador `·` (ponto médio) liga fragmentos de metadado: "INOV042 · atualizado há 3 dias", "5 projetos · aderência 100%". Reticências em progresso usam o caractere `…` ("Carregando…", "Entrando…").

O slogan da marca — *Conquistando a perfeição.* — vive no logo, não na interface.

> **Nota para novos projetos**: os termos de domínio acima (Estágio, Aderência, Compliance...) são exemplos do produto BR Inova, não vocabulário obrigatório — adapte a terminologia ao seu domínio mantendo o mesmo tom. As regras de idioma, capitalização, formatação de número/data e ausência de emoji/humor, essas sim, são padrão da equipe.

---

## Fundamentos visuais

**Paleta.** Branco domina. `--color-surface` (#FFFFFF) para cards e header, `--color-surface-2` (#F6F6F7) para o fundo da página e cabeçalhos de tabela, `--color-border` (#E4E4E7) para toda separação. Texto em `--color-ink` (#161616, o grafite do logo) e secundário em `--color-muted` (#6B7280). O vermelho Beira Rio (#D71920) é **ação e alerta, nunca decoração**: botão primário, item de menu ativo, código do projeto, foco. Nenhum bloco grande é vermelho.

Regra crítica de contraste, herdada do repositório: `#D71920` com texto branco dá ~4,0:1 — abaixo de AA. Fundo de botão com texto usa sempre `--color-primary-600` (#B5141B, ~5,3:1). O #D71920 puro fica para realces grandes, ícones e barras.

**Tipografia.** Inter em todo o app, seis tamanhos (12/14/16/18/24/32) e quatro pesos (400 corpo, 500 rótulos e botões, 600 seções, 700 números-âncora e h1). Números de indicador usam `font-variant-numeric: tabular-nums`. Monoespaçada só para códigos INOV### e IDs.

**Espaçamento.** Escala 4px: 4, 8, 12, 16, 24, 32, 48. Card com 32px interno (`md`; 16px no `sm`, 48px no `lg`), 16px entre cards de uma grade, 32px entre seções de uma tela e 32px de margem em volta do conteúdo. Conteúdo centralizado com largura máxima de 1280px (1024px em telas de detalhe).

**Fundos.** Chapados. Nenhum gradiente, nenhuma textura, nenhuma imagem de fundo, nenhuma ilustração. O único elemento decorativo do produto é a barra vermelha de 2px a 20% de opacidade no header, entre o logo e as ações.

**Cards.** Branco, borda 1px `--color-border`, raio 16px (`--radius-lg`), `--shadow-sm` (`0 1px 2px rgba(22,22,22,.06)`). Nunca borda colorida na lateral. `emphasis="alert"` troca a borda inteira por `--color-danger` — a única exceção.

**Raios.** 8px em popovers e chips de filtro, 12px padrão (botões, inputs, itens de menu), 16px em cards e blocos colapsáveis, pílula completa em badges e no trilho do Segmented.

**Sombras.** Três degraus, todos cinza-grafite e discretos: `sm` em cards, `md` em menus e popovers, `lg` reservada a modais. Nunca sombra colorida.

**Bordas.** 1px é o padrão universal. 2px aparece em três lugares: sublinhado da aba ativa, borda esquerda do item de menu ativo, e o anel branco em volta de avatares e do CountBadge.

**Animação.** Discreta e curta: `150ms cubic-bezier(0.4,0,0.2,1)` em cor, fundo, borda e sombra; 200ms no polegar do Toggle; 500ms no preenchimento da ProgressBar; 150ms na rotação do chevron. Sem bounce, sem spring, sem entrada/saída animada de página. As duas únicas animações contínuas são o spinner e a faixa indeterminada da ProgressBar — e a segunda respeita `prefers-reduced-motion`.

**Hover.** Superfícies clicáveis escurecem para `--color-surface-2`; linhas de tabela e itens de lista fazem o mesmo. Botão primário vai para `--color-primary-700`. Texto muted vira ink. Bordas de input vão de `--color-border` para `--color-muted`. Nunca opacidade, nunca escala, nunca elevação no hover.

**Press.** Não há estado de :active desenhado — o produto não encolhe nem escurece elementos ao clicar. O feedback é o resultado (banner, navegação, spinner no botão).

**Foco.** Sempre visível: anel de 2px em `--color-primary-600` com offset de 2px, ou `ring-inset` em linhas e abas. Nenhum `outline: none` sem substituto.

**Transparência e blur.** Praticamente ausentes. O único uso é o overlay `rgba(0,0,0,.30)` atrás da sidebar mobile e a barra vermelha a 20%. Nenhum backdrop-filter.

**Imagens.** Não existem. Nenhuma foto, nenhuma ilustração, nenhum avatar fotográfico — pessoas são iniciais sobre um dos seis fundos pastel. O único bitmap do sistema é o logo.

**Layout fixo.** Header de 64px `sticky` no topo (`--z-header: 100`), com o logo oficial em 48px de altura e o avatar de 48px; sidebar de 240px estática em desktop (itens de 44px, passo de 48px) e `fixed` deslizante abaixo de 1024px, onde o botão de menu aparece (acima disso ele não existe); conteúdo com 32px de margem e largura máxima de 1280px.

**Acessibilidade é regra visual, não extra.** Todo par de cores no sistema foi verificado em AA (os comentários com a razão de contraste estão nos arquivos de token). Cor nunca é o único sinal: badge tem texto, KPI tem rótulo, prioridade tem ponto + palavra. Alvos de toque nunca abaixo de 44px em mobile.

---

## Iconografia

**Heroicons v2, estilo outline, 24×24, `stroke="currentColor"`, `fill="none"`.** É o único sistema de ícones do produto. Não há icon font, não há sprite, não há SVG em disco: o repositório inlina os `path` de Heroicons dentro de cada componente React.

Neste design system esses mesmos paths foram copiados literalmente para `components/icons/Icon.jsx` (`ICON_PATHS`), sem redesenho. Nada foi desenhado à mão.

- **Espessura:** 1.5 em navegação, KPIs e ícones de estado; 2 em botões, chevrons, ações de fechar e alertas inline.
- **Tamanhos:** 16px dentro de botões e chips, 24px na sidebar, no sino e em banners, 32px no ícone do estado de erro, 48px em estados vazios (com espessura 1).
- **Cor:** herda `currentColor`. Ícone nunca é colorido por conta própria — a cor vem do tom semântico do bloco.
- **Ícone só nunca comunica** — sempre com rótulo textual visível ou `aria-label`.

**Emoji: nunca.** **Caracteres unicode como ícone:** só três, todos tipográficos, não pictográficos — `·` separador, `—` valor ausente em célula de tabela, `…` progresso.

O único ativo de marca é `assets/logo.png` (a esfera vermelha com "CALÇADOS BEIRA RIO S.A." e o slogan). Não há favicon, ilustração, padrão de fundo nem versão monocromática no repositório — e nada disso foi inventado aqui.

---

## Substituições e adições

- **Fonte Inter:** o repositório declara Inter mas não versiona os binários (o app dependia da fonte do sistema). Aqui carregamos os WOFF2 estáticos do Google Fonts em `tokens/fonts.css`. **Se a Beira Rio tiver uma fonte institucional licenciada, envie os arquivos** — trocar é uma linha.
- **`Icon` (adição intencional):** wrapper único para os paths de Heroicons que o repositório repete inline em cada arquivo. Mesmos dados, um só lugar.
- **`PersonAvatar` / `PersonAvatarList`:** vivem em `modules/projects/components/` no repositório, mas são consumidos por Dashboard, Equipe e Projetos. Promovidos a componente do sistema por serem compartilhados de fato.

Nenhum outro componente foi inventado. O inventário abaixo é exatamente o de `frontend/src/design-system/`.

---

## Índice

### Raiz
- `styles.css` — ponto de entrada; só `@import`
- `assets/logo.png` — logo Calçados Beira Rio

### `tokens/`
`fonts.css`, `colors.css`, `typography.css`, `spacing.css`, `radii.css`, `elevation.css`, `stages.css`, `avatars.css`, `base.css`

### `components/`

**`primitives/`** — Button, Input, Textarea, Select, Card, Badge, StageBadge, CountBadge, Spinner, ProgressBar, Segmented, Toggle, ActionMenu, MultiSelectPopover, CollapsibleSection, SectionHeading, StatCard, InlineBanner, Combobox

**`patterns/`** — PageHeader, EmptyState, ErrorState, Pagination, DataTable, Tabs

**`icons/`** — Icon (+ `ICON_PATHS`)

**`people/`** — PersonAvatar, PersonAvatarList

Cada componente tem `.jsx`, `.d.ts` (contrato de props) e `.prompt.md` (quando usar + exemplo). `components/components.css` traz as classes que os componentes usam.

### `examples/br-inova-app/`
Composições de referência do app original: Login, Dashboard, Projetos, Detalhe de projeto, Equipe. Ver `examples/br-inova-app/README.md`.
