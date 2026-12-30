import * as React from 'react'

export interface PopoverPositionInput {
  /** Retangulo do ancorador, em coordenadas da viewport. */
  anchorRect: { left: number; right: number; top: number; bottom: number }
  /** X (viewport) onde alinhar a borda esquerda do painel. Default: `anchorRect.left`. */
  anchorX?: number
  width: number
  height: number
  viewport: { width: number; height: number }
  /** Distancia entre o ancorador e o painel. Default 6. */
  gap?: number
  /** Folga minima ate a borda da viewport. Default 8. */
  margin?: number
}

export interface PopoverPosition {
  top: number
  left: number
  placement: 'bottom' | 'top'
  /** Altura maxima para o painel nunca passar da viewport (rola por dentro). */
  maxHeight: number
}

/** Regra de posicionamento (pura): sempre dentro da viewport; vira para cima se nao couber embaixo. */
export declare function computePopoverPosition(input: PopoverPositionInput): PopoverPosition

/**
 * Painel flutuante ancorado a um elemento, sempre visivel na tela: abre embaixo, vira para cima
 * e se desloca para dentro quando o ancorador esta perto de uma borda. Fecha com Esc, clique fora
 * (o proprio ancorador conta como dentro) ou quando `onClose` e chamado pelo conteudo.
 * Renderiza num portal; o foco entra ao abrir e volta ao ancorador ao fechar.
 * Nao e modal: nao bloqueia o resto da pagina.
 */
export interface AnchoredPopoverProps {
  open: boolean
  /** Elemento ao qual o painel fica preso (ex.: a linha clicada). */
  anchor: HTMLElement | null
  /** X (viewport) do clique, para alinhar o painel a ele em vez de a borda do ancorador. */
  anchorX?: number
  /** Chamado ao pressionar Esc ou clicar fora. O pai decide fechar (`open={false}`). */
  onClose?: () => void
  /** Obrigatorio — nome acessivel do dialogo. */
  ariaLabel: string
  children?: React.ReactNode
  className?: string
}
export declare function AnchoredPopover(props: AnchoredPopoverProps): JSX.Element | null
