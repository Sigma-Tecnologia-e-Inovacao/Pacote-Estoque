import * as React from 'react'

/**
 * Cabecalho de tela: h1 24px bold + descricao 14px muted + acoes a direita.
 * @startingPoint section="Padroes" subtitle="Cabecalho de tela com acoes" viewport="700x140"
 */
export interface PageHeaderProps {
  title: string
  /** Uma linha de contexto — no Dashboard e a saudacao ("Bom dia, Ana · visão geral do pipeline"). */
  description?: string
  actions?: React.ReactNode
}
export declare function PageHeader(props: PageHeaderProps): JSX.Element
