export interface MultiSelectOption {
  value: string | number
  label: string
  /** Sub-rotulo (ex.: titulo do projeto ao lado do codigo). */
  hint?: string
}

/** Selecao multipla (ou unica, com `single`) num popover ancorado que nao empurra a pagina. */
export interface MultiSelectPopoverProps {
  label: string
  options: MultiSelectOption[]
  selected: Array<string | number>
  onChange: (next: Array<string | number>) => void
  ariaLabel?: string
  /** Selecao exclusiva: fecha ao escolher e o gatilho mostra o item. */
  single?: boolean
  searchable?: boolean
  searchPlaceholder?: string
  emptyText?: string
  disabled?: boolean
  /**
   * Quando informado (so na selecao multipla) e falta alguma opcao marcada, o botao do
   * cabecalho passa a ser este rotulo (ex.: "Exibir todas") e marca todas as opcoes;
   * com todas marcadas, volta a ser "Limpar". Sem ele, so existe "Limpar".
   */
  rotuloSelecionarTodas?: string
}
export declare function MultiSelectPopover(props: MultiSelectPopoverProps): JSX.Element
