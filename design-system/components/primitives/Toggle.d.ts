/** Switch acessivel (role="switch"). Ligado = trilho primary-600, polegar branco. */
export interface ToggleProps {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  /** Dica abaixo; o espaco fica reservado mesmo vazia para o layout nao pular. */
  description?: string
  id?: string
  disabled?: boolean
  className?: string
}
export declare function Toggle(props: ToggleProps): JSX.Element
