import * as React from 'react'

/**
 * Botao de acao. Vermelho = acao; primario usa primary-600 para cumprir AA.
 * @startingPoint section="Primitivos" subtitle="Botoes: primario, secundario, ghost, danger" viewport="700x160"
 */
export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** primary = acao principal (vermelho). secondary = contorno. ghost = sem fundo. danger = destrutivo. */
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  size?: 'sm' | 'md' | 'lg'
  /** Mostra spinner e desabilita o botao. */
  loading?: boolean
  children?: React.ReactNode
}
export declare function Button(props: ButtonProps): JSX.Element
