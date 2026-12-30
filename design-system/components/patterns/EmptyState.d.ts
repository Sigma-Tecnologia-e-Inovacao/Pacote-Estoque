import * as React from 'react'

/** Estado vazio centralizado. O texto diz por que esta vazio e qual o proximo passo. */
export interface EmptyStateProps {
  /** Icone outline grande (48px), cor muted. */
  icon?: React.ReactNode
  title: string
  description?: string
  /** Botao secundario com a saida ("Limpar filtros", "Ir para Sincronização"). */
  action?: React.ReactNode
}
export declare function EmptyState(props: EmptyStateProps): JSX.Element
