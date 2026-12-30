import { inserirEventoAuditoria } from "@/lib/server/repositorios/auditoria";
import { AtorDaRequisicao } from "./ator";
import type { NovoEventoAuditoria } from "./evento";

/**
 * Escreve um registro do log, como o usuário da requisição atual (porte de `AuditoriaService.registrar`).
 * Roda DEPOIS do commit da mudança, então uma falha aqui vai para o log do servidor e nunca
 * transforma uma mudança que já aconteceu em erro para quem chamou. (Entrada, saída e exclusão de
 * item são a exceção: gravam o registro na mesma transação da mudança, por `inserirEventoAuditoria`.)
 */
export async function registrarEvento(evento: NovoEventoAuditoria | null): Promise<void> {
  // `null`: uma edição que não mudou campo algum. Não há o que registrar.
  if (!evento) return;
  const ator = AtorDaRequisicao.atual();
  if (!ator) {
    console.error(
      JSON.stringify({
        nivel: "erro",
        msg: "Registro do log sem usuário na requisição",
        acao: evento.acao,
        entidade: evento.entidade,
      }),
    );
    return;
  }
  try {
    await inserirEventoAuditoria({ id: ator.id, nome: ator.nome }, evento);
  } catch (erro) {
    console.error(
      JSON.stringify({
        nivel: "erro",
        msg: "Não foi possível registrar no log de atividades",
        acao: evento.acao,
        entidade: evento.entidade,
        erro: erro instanceof Error ? erro.message : String(erro),
      }),
    );
  }
}
