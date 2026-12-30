import * as React from 'react'

export interface SelectOption { value: string; label: string }

/** Dropdown nativo. Para 5 opcoes ou menos prefira o Segmented. */
export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label: string
  options: SelectOption[]
  /** Texto da opcao vazia (ex.: "Todas"). */
  placeholder?: string
  error?: string
}
export declare function Select(props: SelectProps): JSX.Element
