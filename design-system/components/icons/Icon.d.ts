import * as React from 'react'

export type IconName =
  | 'dashboard' | 'projects' | 'team' | 'updates' | 'bell' | 'report' | 'insights'
  | 'users' | 'sync' | 'camera' | 'menu' | 'close'
  | 'chevron-right' | 'chevron-left' | 'chevron-down'
  | 'check-circle' | 'exclamation-triangle' | 'exclamation-circle' | 'information-circle'
  | 'no-owner'

/**
 * Wrapper dos icones Heroicons v2 outline usados no BR Inova.
 * Adicao intencional: o repositorio inlina os mesmos paths em cada arquivo;
 * aqui eles ficam num unico lugar. Nao ha icone proprietario da marca.
 * @startingPoint section="Fundacoes" subtitle="Set de icones Heroicons outline do produto" viewport="700x180"
 */
export interface IconProps {
  name: IconName
  /** 20 na navegacao, 24 em KPIs, 16 dentro de botoes, 48 em estados vazios. */
  size?: number
  /** 1.5 no menu e KPIs; 2 em botoes e chevrons. */
  strokeWidth?: number
  className?: string
  style?: React.CSSProperties
  /** Quando presente vira role="img" com aria-label; sem ele o icone e aria-hidden. */
  title?: string
}
export declare function Icon(props: IconProps): JSX.Element | null
export declare const ICON_PATHS: Record<IconName, string>
