import * as React from 'react'

/**
 * Feedback de acao assincrona, colocado FORA do header para o cabecalho nao "pular".
 */
export interface InlineBannerProps {
  tone: 'success' | 'info' | 'warning' | 'danger'
  children: React.ReactNode
  /** Adiciona botao de fechar a direita. */
  onDismiss?: () => void
  /** Slot a direita (ex.: botao ghost "Forçar"). */
  action?: React.ReactNode
}
export declare function InlineBanner(props: InlineBannerProps): JSX.Element
