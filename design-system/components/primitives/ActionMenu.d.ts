import * as React from 'react'

export interface ActionMenuItem {
  label: string
  onSelect: () => void
  variant?: 'default' | 'danger'
  disabled?: boolean
  /** Substitui o label por um no customizado. */
  node?: React.ReactNode
}

/** Menu kebab (⋮) de acoes por linha. Fecha com Esc, clique fora ou selecao. */
export interface ActionMenuProps {
  items: ActionMenuItem[]
  ariaLabel: string
  /** No customizado para o gatilho. Default: icone de 3 pontos. */
  trigger?: React.ReactNode
}
export declare function ActionMenu(props: ActionMenuProps): JSX.Element
