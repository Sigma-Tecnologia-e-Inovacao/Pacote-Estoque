import * as React from 'react'

/**
 * Superficie branca com borda 1px, raio 16px e shadow-sm. Sem sombras fortes.
 * @startingPoint section="Primitivos" subtitle="Card branco, borda 1px, raio 16" viewport="700x180"
 */
export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  /** none deixa o padding para o conteudo (headers com borda inferior, listas divididas). */
  padding?: 'none' | 'sm' | 'md' | 'lg'
  children?: React.ReactNode
}
export declare function Card(props: CardProps): JSX.Element
