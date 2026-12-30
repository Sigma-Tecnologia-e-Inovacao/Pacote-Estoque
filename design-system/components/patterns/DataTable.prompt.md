Tabela de dados semantica (`<table>`, `<caption>` oculto, `th scope="col"`). Numeros com `align: 'right'`. Em telas ate 768px rola na horizontal com a 1a coluna fixa. Nao busca dados, nao pagina e nao filtra: combine com `Pagination` e filtros do lado de fora, e envolva em `Card padding="none"` se quiser moldura.

Estados: `loading` sem linhas mostra spinner no corpo; `loading` com linhas as mantem com `aria-busy` (sem piscar); sem linhas e sem `loading` mostra `emptyState` (use `EmptyState`). `rowTone` so reforca; o sentido (ex.: "abaixo do minimo") deve estar tambem em texto/icone na celula.

```jsx
<DataTable
  caption="Itens do estoque"
  rows={items}
  rowKey="id"
  loading={isFetching}
  rowTone={row => (row.abaixoDoMinimo ? 'warning' : undefined)}
  emptyState={<EmptyState title="Nenhum item encontrado" description="Ajuste a busca ou os filtros." />}
  columns={[
    { key: 'codigo', header: 'Codigo', render: r => <strong>{r.codigo}</strong> },
    { key: 'descricao', header: 'Descricao' },
    { key: 'saldo', header: 'Saldo', align: 'right', render: r => `${r.quantidade} ${r.unidade}` },
    { key: 'acoes', header: 'Acoes', hideHeader: true, width: 56, render: r => <ActionMenu ariaLabel={`Acoes do item ${r.codigo}`} items={[]} /> },
  ]}
/>
```

`sortable` na coluna + `sort`/`onSortChange` na tabela mostram o cabecalho como botao (crescente, decrescente, sem ordenacao; `aria-sort` e icone). A ordenacao e do consumidor: ordene `rows` (numeros e datas pelo valor) ou peca ao servidor quando a lista e paginada.

`onRowClick(row, event)` torna a linha clicavel e focavel (Enter/Espaco); cliques em link/botao/campo dentro da linha nao disparam. O `event` serve para ancorar um `AnchoredPopover` na linha (`event.currentTarget`).

`renderDetail(row, index)` desenha uma linha extra logo abaixo da linha (celula de largura total), por exemplo o detalhe da linha escolhida; `null` = nada.
