# br-inova-design-system

Pacote npm com os tokens e componentes React da identidade visual da
Calçados Beira Rio — design system compartilhado da equipe de Automação e
Inovação. Ver [`docs/BRAND-GUIDELINES.md`](docs/BRAND-GUIDELINES.md) para
o guia completo de marca (paleta, tipografia, voz de conteúdo,
iconografia).

## Instalação

Este pacote não está publicado num registry — é consumido como
**dependência local**: clone este repositório como pasta irmã do projeto
consumidor e declare no `package.json` dele:

```json
"br-inova-design-system": "file:../start-kit-design-system"
```

```bash
git clone git@gitlab.calcadosbeirario.app.br:beirario/projetos/automacao-inovacao/start-kit/start-kit-design-system.git ../start-kit-design-system
npm install
```

Por quê `file:` e não `git+ssh://` direto no `npm install`: uma
dependência git resolvida durante `npm install` falha de forma real em
builds automatizados/Docker sempre que o ssh-agent de quem builda tem
muitas chaves carregadas (o servidor derruba a conexão por excesso de
tentativas de autenticação antes de chegar na chave certa) — comum com
gerenciadores de chave como 1Password, não é um problema de uma máquina
específica. `file:` elimina isso: sem rede, sem SSH, sem token, durante o
build. O `start-kit-workspace` já clona este repositório automaticamente
(`scripts/bootstrap.sh`) e alimenta esse mesmo conteúdo pro build Docker
do frontend via *build context* adicional.

## Uso

No entrypoint da aplicação, importe o CSS uma única vez:

```ts
import 'br-inova-design-system/styles.css'
```

Depois, importe os componentes normalmente:

```tsx
import { Button, PageHeader, EmptyState, Icon } from 'br-inova-design-system'

function Toolbar() {
  return (
    <PageHeader
      title="Projetos"
      actions={<Button size="sm"><Icon name="sync" size={16} />Atualizar</Button>}
    />
  )
}
```

Cada componente tem um arquivo `.d.ts` com o contrato de props e um
`.prompt.md` (em `components/<categoria>/<Componente>.prompt.md`) com
quando usar + um exemplo — vale ler antes de usar um componente que você
não conhece.

## Inventário de componentes

- **Primitivos**: `Button`, `Input`, `Textarea`, `Select`, `Card`, `Badge`,
  `StageBadge`, `CountBadge`, `Spinner`, `ProgressBar`, `Segmented`,
  `Toggle`, `ActionMenu`, `MultiSelectPopover`, `CollapsibleSection`,
  `SectionHeading`, `StatCard`, `InlineBanner`, `Combobox`.
- **Patterns**: `PageHeader`, `EmptyState`, `ErrorState`, `Pagination`, `DataTable`,
  `AnchoredPopover` (+ `computePopoverPosition`), `Tabs`.
- **Pessoas**: `PersonAvatar`, `PersonAvatarList`.
- **Ícones**: `Icon` (+ `ICON_PATHS`) — Heroicons v2 outline, sem
  dependência externa.

## Fonte da verdade

O padrão é o que o repositório **`br-inova`** renderiza. Este pacote o espelha;
quando divergir, o erro é daqui. Antes de alterar qualquer token ou componente,
leia o código correspondente no `br-inova` (`frontend/src/design-system`,
`frontend/src/app/layout/AppShell.tsx`, `frontend/tailwind.config.ts`) e rode o
harness de paridade:

```bash
BR_INOVA_PATH=../br-inova/frontend npm run parity
```

Ele renderiza os componentes do `br-inova` (com o Tailwind dele) e os deste
pacote no Chrome e compara os estilos calculados de cada elemento. A mudança só
está pronta com **0 diferenças**. Detalhes e as armadilhas de tradução do
Tailwind (escala de espaçamento redefinida, altura de linha, preflight, fonte)
em [`docs/BRAND-GUIDELINES.md`](docs/BRAND-GUIDELINES.md) e em
[`parity/README.md`](parity/README.md).

## Referência de composição

`examples/br-inova-app/` traz telas reais (Dashboard, Projetos, Detalhe de
projeto, Equipe, Login) mostrando os componentes combinados — leia como
referência de padrões de layout, não como código para copiar literalmente
(ver `examples/br-inova-app/README.md`).

## Peer dependency

Requer `react` `^18.2.0` no projeto consumidor. Não depende de
`react-dom` diretamente nem de nenhuma biblioteca de ícones externa.
