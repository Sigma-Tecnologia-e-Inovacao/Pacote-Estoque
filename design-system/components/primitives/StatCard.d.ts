import * as React from 'react'

/**
 * Cartao de KPI: numero-ancora grande + rotulo + icone em chip cinza.
 * @startingPoint section="Padroes" subtitle="Cartao de KPI com icone, valor e tom semantico" viewport="700x200"
 */
export interface StatCardProps {
  /** Icone 24x24 num chip 40x40 cinza a esquerda. */
  icon?: React.ReactNode
  label: string
  value: string | number
  subLabel?: string
  /** Colore icone e valor. Nunca e o unico sinal — o label textual acompanha. */
  tone?: 'default' | 'success' | 'warning' | 'danger'
  /** Obrigatorio — descricao completa do indicador para leitor de tela. */
  ariaLabel: string
  /** Torna o card inteiro clicavel. */
  href?: string
  badge?: React.ReactNode
  /** "alert" aplica borda danger quando tone="danger". */
  emphasis?: 'default' | 'alert'
}
export declare function StatCard(props: StatCardProps): JSX.Element
