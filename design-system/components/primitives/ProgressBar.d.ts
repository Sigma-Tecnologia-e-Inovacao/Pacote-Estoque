/** Barra de progresso. value=null vira faixa indeterminada (respeita prefers-reduced-motion). */
export interface ProgressBarProps {
  value: number | null
  max?: number
  /** Obrigatorio — vira o aria-label. */
  label: string
  tone?: 'primary' | 'success' | 'warning' | 'danger'
  size?: 'sm' | 'md'
  showValueText?: boolean
}
export declare function ProgressBar(props: ProgressBarProps): JSX.Element
