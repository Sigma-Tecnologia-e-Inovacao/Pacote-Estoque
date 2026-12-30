export interface PersonRef { id: number; name: string; email?: string | null }

/** Avatar com iniciais. Cor deterministica por (person.id % 6) usando --avatar-N-*. */
export interface PersonAvatarProps {
  person: PersonRef
  /** 32 em listas e ranking, 24 empilhado dentro de linhas de tabela. */
  size?: 32 | 24
  showTooltip?: boolean
}
export declare function PersonAvatar(props: PersonAvatarProps): JSX.Element
