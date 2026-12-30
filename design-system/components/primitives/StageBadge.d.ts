export interface Stage {
  /** Grupo do Notion que define a cor da pilula. */
  grupo: 'to_do' | 'in_progress' | 'complete'
  /** Rotulo completo, ex.: "4 - Execução POC". */
  rotulo: string
  codigo?: number
}

/** Estagio de um projeto INOV###. Unico badge de cor forte numa linha de projeto. */
export interface StageBadgeProps {
  /** null renderiza "Sem estágio" em cinza. */
  stage: Stage | null
  /** Mostra so o grupo ("Em andamento") em vez do rotulo completo. */
  compact?: boolean
}
export declare function StageBadge(props: StageBadgeProps): JSX.Element
