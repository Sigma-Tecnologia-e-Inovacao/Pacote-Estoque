import * as React from 'react'

export interface DataTableColumn<T = any> {
  /** Identificador unico da coluna. Sem `render`, le `row[key]`. */
  key: string
  /** Texto do cabecalho (`<th scope="col">`). */
  header: React.ReactNode
  /** Conteudo da celula. Default: `row[key]`. */
  render?: (row: T, index: number) => React.ReactNode
  /** Alinhamento. Use `right` para numeros. Default `left`. */
  align?: 'left' | 'center' | 'right'
  /** Largura da coluna (numero = px, ou qualquer valor CSS). */
  width?: number | string
  /** Oculta o cabecalho visualmente (continua lido por leitor de tela). Ex.: coluna de acoes. */
  hideHeader?: boolean
  /** Cabecalho clicavel que alterna crescente -> decrescente -> sem ordenacao (exige `onSortChange` na tabela). */
  sortable?: boolean
}

export interface DataTableSort {
  key: string
  direction: 'asc' | 'desc'
}

/** Tabela de dados semantica. Sem rede, paginacao ou filtros: o consumidor controla `rows`. */
export interface DataTableProps<T = any> {
  columns: DataTableColumn<T>[]
  rows: T[]
  /** Nome do campo da linha ou funcao que devolve a chave unica. */
  rowKey: keyof T | string | ((row: T, index: number) => string | number)
  /** Descricao da tabela, renderizada como `<caption>` visualmente oculto. Recomendado para acessibilidade. */
  caption?: string
  /** Carregando: sem linhas mostra spinner no corpo; com linhas mantem-nas com `aria-busy`. */
  loading?: boolean
  /** Texto lido por leitor de tela e mostrado junto ao spinner. Default "Carregando…". */
  loadingLabel?: string
  /** Exibido no corpo quando `rows` esta vazio e nao ha carregamento (ex.: `EmptyState`). */
  emptyState?: React.ReactNode
  /** Destaque de linha. `warning` aplica fundo warning-subtle (reforco; nao carrega sentido sozinho). */
  rowTone?: (row: T, index: number) => 'warning' | undefined
  /** Classe extra por linha. */
  rowClassName?: (row: T, index: number) => string | undefined
  /**
   * Conteudo extra logo abaixo da linha (uma linha a mais, com uma celula que ocupa a largura toda),
   * ex.: o detalhe da linha escolhida. Devolva `null` para nao mostrar nada naquela linha.
   */
  renderDetail?: (row: T, index: number) => React.ReactNode
  /**
   * Torna a linha clicavel (e focavel, Enter/Espaco). Chamado com a linha e o evento (mouse ou teclado);
   * o evento permite ancorar um popover na linha. Cliques em controles dentro da linha (link, botao, campo)
   * nao disparam `onRowClick`.
   */
  onRowClick?: (row: T, event: React.MouseEvent<HTMLTableRowElement> | React.KeyboardEvent<HTMLTableRowElement>) => void
  /** Fixa a 1a coluna na rolagem horizontal em telas ate 768px. Default true. */
  stickyFirstColumn?: boolean
  /** Ordenacao atual (controlada pelo consumidor, que ordena as linhas ou pede ao servidor). `null` = sem ordenacao. */
  sort?: DataTableSort | null
  /** Chamado ao clicar num cabecalho `sortable`; `null` = voltar a sem ordenacao. Marca `aria-sort` na coluna. */
  onSortChange?: (sort: DataTableSort | null) => void
  className?: string
}
export declare function DataTable<T = any>(props: DataTableProps<T>): JSX.Element
