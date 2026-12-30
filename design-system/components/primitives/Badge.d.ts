import * as React from 'react'

/** Pilula de status. Fundo *-subtle + texto *-subtle-text + borda *-subtle-border. */
export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: 'default' | 'success' | 'warning' | 'danger' | 'info'
  children?: React.ReactNode
}
export declare function Badge(props: BadgeProps): JSX.Element
