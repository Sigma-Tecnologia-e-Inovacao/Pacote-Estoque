/** Erro de carregamento de uma secao. Circulo danger-subtle com triangulo de alerta. */
export interface ErrorStateProps {
  /** Default "Algo deu errado". */
  title?: string
  /** Mensagem da API, em portugues, sem jargao tecnico. */
  message: string
  onRetry?: () => void
}
export declare function ErrorState(props: ErrorStateProps): JSX.Element
