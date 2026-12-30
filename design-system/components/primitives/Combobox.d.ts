import * as React from 'react'

export interface ComboboxOption {
  value: string
  /** Texto exibido no campo ao selecionar. */
  label: string
  /** Segunda linha da opcao (texto ou elementos, ex.: saldo + Badge). */
  description?: React.ReactNode
  /** Opcao visivel mas nao selecionavel (pulada pelo teclado). */
  disabled?: boolean
}

/**
 * Campo com busca e lista de opcoes (padrao ARIA combobox/listbox).
 * Nao busca nem filtra: o consumidor escuta `onQueryChange` e atualiza `options`.
 */
export interface ComboboxProps {
  label: string
  /** `value` da opcao selecionada, ou null/undefined. */
  value?: string | null
  /** Chamado ao escolher uma opcao, ou com (null, null) quando o usuario apaga o texto. */
  onChange?: (value: string | null, option: ComboboxOption | null) => void
  /**
   * Chamado a cada alteracao do texto digitado, com `reason: 'input'` (aplique debounce no consumidor), e
   * com `''` e `reason: 'close'` quando a lista fecha e o texto digitado e descartado (blur, Esc, Tab ou
   * depois de uma escolha), para quem filtra as opcoes voltar a mostrar tudo. O `onChange` de uma escolha
   * vem ANTES desse 'close': assim, um texto digitado e abandonado sem escolher e detectavel.
   */
  onQueryChange?: (query: string, reason?: 'input' | 'close') => void
  options: ComboboxOption[]
  /** Mostra `loadingText` na lista enquanto o consumidor busca. */
  loading?: boolean
  /** Default "Carregando…". */
  loadingText?: string
  /** Mostrado quando ha texto digitado, nao ha carregamento e `options` esta vazio. Default "Nenhum resultado". */
  emptyText?: string
  error?: string
  hint?: string
  placeholder?: string
  disabled?: boolean
  required?: boolean
  id?: string
  className?: string
}
export declare function Combobox(props: ComboboxProps): JSX.Element
