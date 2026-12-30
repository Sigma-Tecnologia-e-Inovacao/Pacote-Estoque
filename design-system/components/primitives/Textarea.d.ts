import * as React from 'react'

/** Espelha o Input para entradas longas (narrativa assistida do Status Report). */
export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string
  error?: string
  hint?: string
  /** Fonte monoespacada — para colar markdown/prompt. */
  mono?: boolean
}
export declare function Textarea(props: TextareaProps): JSX.Element
