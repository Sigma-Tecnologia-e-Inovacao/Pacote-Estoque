import * as React from 'react'

/** Campo de texto de uma linha, com label, hint e erro acessiveis. */
export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  /** Obrigatorio — o label sempre e visivel (nunca so placeholder). */
  label: string
  /** Mensagem de erro; pinta a borda de danger e vira role="alert". */
  error?: string
  /** Dica exibida abaixo quando nao ha erro. */
  hint?: string
}
export declare function Input(props: InputProps): JSX.Element
