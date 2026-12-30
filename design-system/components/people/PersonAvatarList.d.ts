import type { PersonRef } from './PersonAvatar'

/** Pilha de avatares sobrepostos (-8px) com "+N" quando estoura o limite; com `showNames`, lista vertical com nome e e-mail. */
export interface PersonAvatarListProps {
  responsaveis: PersonRef[]
  /** Default 4. */
  maxVisible?: number
  /** Lista vertical com nome e e-mail em vez da pilha. */
  showNames?: boolean
  /** Default 32. */
  size?: 32 | 24
}
export declare function PersonAvatarList(props: PersonAvatarListProps): JSX.Element
