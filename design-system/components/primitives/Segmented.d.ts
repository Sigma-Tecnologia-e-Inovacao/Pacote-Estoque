export interface SegmentedOption { value: string; label: string }

/**
 * Radiogroup segmentado para filtros com ate 5 opcoes. A pilula ativa e branca
 * e elevada — NUNCA vermelha: vermelho e acao, nao estado de filtro.
 * @startingPoint section="Primitivos" subtitle="Filtro segmentado, pilula branca ativa" viewport="700x120"
 */
export interface SegmentedProps {
  options: SegmentedOption[]
  value: string
  onChange: (value: string) => void
  /** Obrigatorio — aria-label do radiogroup. */
  ariaLabel: string
  className?: string
}
export declare function Segmented(props: SegmentedProps): JSX.Element
