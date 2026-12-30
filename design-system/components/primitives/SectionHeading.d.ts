import * as React from 'react'

/** Rotulo de secao: 12px, semibold, MAIUSCULAS, tracking wide, cor muted. */
export interface SectionHeadingProps {
  children: React.ReactNode
  as?: 'h2' | 'h3'
  /** Use como alvo de aria-labelledby da <section>. */
  id?: string
  /** Slot a direita, na mesma linha (Segmented, Toggle). */
  action?: React.ReactNode
  className?: string
}
export declare function SectionHeading(props: SectionHeadingProps): JSX.Element
