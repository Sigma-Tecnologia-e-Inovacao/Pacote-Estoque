import type { Perfil } from "./perfil";
import { SEM_USO, type Usos } from "./usos";

/**
 * Usuário: o mesmo cadastro que sempre alimentou os nomes do histórico, agora também a conta que
 * entra no sistema. Com e-mail (e hash de senha, guardado fora desta classe) ele faz login com o
 * seu `perfil`; sem e-mail é só um nome, como antes.
 */
export class Usuario {
  readonly nome: string;

  constructor(
    readonly id: number,
    nome: string,
    readonly ativo: boolean,
    /** Itens e movimentações que têm este nome no histórico. */
    readonly usos: Usos = SEM_USO,
    readonly email: string | null = null,
    readonly profissao: string | null = null,
    readonly perfil: Perfil = "VISUALIZADOR",
  ) {
    this.nome = Usuario.assertNomeValido(nome);
  }

  /** Pode entrar? (Tem credenciais; estar ativo é outra coisa.) */
  get temAcesso(): boolean {
    return this.email !== null;
  }

  static assertNomeValido(nome: string): string {
    const aparado = nome?.trim();
    if (!aparado) throw new Error("O nome do usuário não pode ser vazio.");
    return aparado;
  }
}
