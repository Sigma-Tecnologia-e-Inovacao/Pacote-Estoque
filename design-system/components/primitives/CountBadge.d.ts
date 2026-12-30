import * as React from 'react'

/** Bolha numerica vermelha para sino/menu. 0 nao renderiza; >99 vira "99+". */
export interface CountBadgeProps {
  count: number
  className?: string
  style?: React.CSSProperties
}
export declare function CountBadge(props: CountBadgeProps): JSX.Element | null
