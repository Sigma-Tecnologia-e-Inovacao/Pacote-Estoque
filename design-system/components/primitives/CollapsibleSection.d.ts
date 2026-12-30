import * as React from 'react'

/** Card com header clicavel (chevron + titulo) e corpo colapsavel. Usado no detalhe de projeto. */
export interface CollapsibleSectionProps {
  title: string
  children: React.ReactNode
  defaultOpen?: boolean
  subtitle?: React.ReactNode
  /** Botoes a direita do header; chame stopPropagation no onClick deles. */
  actions?: React.ReactNode
}
export declare function CollapsibleSection(props: CollapsibleSectionProps): JSX.Element
