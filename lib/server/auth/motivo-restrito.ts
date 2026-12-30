import { podeAtuarComo, type Perfil } from "@/lib/server/dominio/perfil";
import { acessoNegado } from "@/lib/server/erros/http";

/**
 * Motivos de movimentação que só o Admin pode lançar. O ajuste de saldo mexe no saldo sem uma
 * entrada ou saída "de verdade" por trás, então fica fora do alcance do Editor. A tela esconde a
 * opção, mas quem garante é o servidor: toda rota que recebe um motivo chama `exigirPerfilParaMotivo`.
 */
const MOTIVOS_SO_DO_ADMIN: readonly string[] = ["AJUSTE"];

export const motivoSoDoAdmin = (motivo: string): boolean => MOTIVOS_SO_DO_ADMIN.includes(motivo);

/** Lança 403 se o motivo é restrito ao Admin e o perfil de quem pede não é Admin. */
export function exigirPerfilParaMotivo(motivo: string, perfil: Perfil): void {
  if (motivoSoDoAdmin(motivo) && !podeAtuarComo(perfil, "ADMIN")) {
    throw acessoNegado("Só o Admin pode lançar ajuste de saldo.", "MOTIVO_SO_DO_ADMIN");
  }
}
