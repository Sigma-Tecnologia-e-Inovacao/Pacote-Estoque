/** Anel de carregamento: trilho --color-border, topo primary-600. */
export interface SpinnerProps {
  size?: 'sm' | 'md' | 'lg'
  /** Texto para leitor de tela. Default "Carregando…". */
  label?: string
}
export declare function Spinner(props: SpinnerProps): JSX.Element
