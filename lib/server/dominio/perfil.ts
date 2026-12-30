/**
 * Perfis de permissão fixos. A ordem é a hierarquia: cada um pode tudo que o anterior pode.
 *
 * - VISUALIZADOR: só consulta.
 * - EDITOR: também cria e edita itens, movimentações e cadastros.
 * - ADMIN: também gerencia os usuários.
 */
export const PERFIS = ["VISUALIZADOR", "EDITOR", "ADMIN"] as const;

export type Perfil = (typeof PERFIS)[number];

export const podeAtuarComo = (perfil: Perfil, minimo: Perfil): boolean =>
  PERFIS.indexOf(perfil) >= PERFIS.indexOf(minimo);

/** Quem está logado, como o servidor o põe na requisição. */
export interface UsuarioLogado {
  id: number;
  nome: string;
  email: string;
  profissao: string | null;
  perfil: Perfil;
}
