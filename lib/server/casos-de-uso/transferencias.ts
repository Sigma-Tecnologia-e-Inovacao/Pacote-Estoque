import { AtorDaRequisicao } from "@/lib/server/auditoria/ator";
import { eventoDeTransferencia } from "@/lib/server/auditoria/movimentacao";
import type { Movimentacao } from "@/lib/server/dominio/movimentacao";
import { TransferenciaRecusadaError } from "@/lib/server/dominio/transferencia";
import { conflito, naoEncontrado, naoProcessavel } from "@/lib/server/erros/http";
import type { AuditoriaDaTransferencia, NovaTransferencia, RepositorioDeTransferencias } from "@/lib/server/repositorios/transferencias";

/**
 * Transferência de saldo entre endereços (etapa 3 do endereçamento). As regras ficam em `dominio/endereco.ts`
 * (`planejarTransferencia`) e a transação em `repositorios/transferencias.ts`; aqui a recusa vira resposta HTTP.
 */

export interface DepsDeTransferencias {
  transferencias: RepositorioDeTransferencias;
  /** O registro do log de cada linha; padrão `eventoDeTransferencia`. */
  eventoDe?: AuditoriaDaTransferencia["evento"];
}

export type DadosDaTransferencia = NovaTransferencia;

const atorDoLog = (nome: string): { id: number; nome: string } => {
  const ator = AtorDaRequisicao.atual();
  return ator ? { id: ator.id, nome: ator.nome } : { id: 0, nome };
};

/** A recusa do domínio como a API responde: 404 item, 409 saldo e chave, 422 o resto. */
function erroDaRecusa(erro: TransferenciaRecusadaError) {
  const corpo = { error: erro.codigo, message: erro.mensagem, ...erro.extras };
  switch (erro.codigo) {
    case "ITEM_INEXISTENTE":
      return naoEncontrado({ ...corpo, error: "ITEM_NAO_ENCONTRADO" });
    case "ORIGEM_SEM_SALDO":
    case "ITEM_BAIXADO":
    case "CHAVE_IDEMPOTENCIA_REUTILIZADA":
      return conflito(corpo);
    default:
      return naoProcessavel(corpo);
  }
}

/** Move o saldo de cada item da origem para o destino, tudo ou nada. Devolve uma movimentação por item. */
export async function registrarTransferencia(deps: DepsDeTransferencias, dados: DadosDaTransferencia): Promise<Movimentacao[]> {
  try {
    return await deps.transferencias.transferir(dados, { ator: atorDoLog(dados.usuario), evento: deps.eventoDe ?? eventoDeTransferencia });
  } catch (erro) {
    if (erro instanceof TransferenciaRecusadaError) throw erroDaRecusa(erro);
    throw erro;
  }
}
