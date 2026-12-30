import type { Movimentacao, MotivoMovimentacao } from "@/lib/server/dominio/movimentacao";
import type { NovoEventoAuditoria } from "./evento";

/** Como cada motivo aparece no log. */
const MOTIVO_LEGIVEL: Record<MotivoMovimentacao, string> = {
  COMPRA: "compra",
  DEVOLUCAO: "devolução",
  AJUSTE: "ajuste",
  CONSUMO: "consumo",
  EMPRESTIMO: "empréstimo",
  ENVIO_FILIAL: "envio para filial",
  DESCARTE: "descarte",
  ALOCACAO: "alocação ao projeto",
  DEVOLUCAO_AO_ESTOQUE: "devolução ao estoque",
  TRANSFERENCIA: "transferência",
};

/**
 * O registro do log de uma movimentação. É sobre o ITEM (é ele que a entrada ou a saída muda) e guarda
 * o que foi movido, por quê e o saldo depois.
 */
export function eventoDeMovimentacao(mov: Movimentacao): NovoEventoAuditoria {
  const entrada = mov.tipo === "ENTRADA";
  const unidade = mov.item.unidade;
  const projeto = mov.projeto ? `projeto ${mov.projeto.codigo}` : "projeto";
  // Na tela do projeto, o texto diz também o que aconteceu com o estoque principal.
  const frase = !mov.deProjeto
    ? `${entrada ? "Entrada" : "Saída"} de ${mov.quantidade} ${unidade} (${MOTIVO_LEGIVEL[mov.motivo]})`
    : entrada
      ? `Alocação de ${mov.quantidade} ${unidade} do estoque ao ${projeto}`
      : mov.motivo === "DEVOLUCAO_AO_ESTOQUE"
        ? `Devolução de ${mov.quantidade} ${unidade} do ${projeto} ao estoque`
        : `Saída de ${mov.quantidade} ${unidade} do ${projeto} (${MOTIVO_LEGIVEL[mov.motivo]})`;
  const partes = [frase];
  if (mov.saldoAposQuantidade !== null) partes.push(`saldo agora ${mov.saldoAposQuantidade} ${unidade}`);
  if (mov.projeto && !mov.deProjeto) partes.push(`projeto ${mov.projeto.codigo}`);
  if (mov.responsavel) partes.push(`responsável ${mov.responsavel}`);
  return {
    acao: entrada ? "ENTRADA" : "SAIDA",
    entidade: "item",
    entidadeId: mov.item.id,
    rotulo: `${mov.item.codigo} — ${mov.item.descricao}`,
    resumo: `${partes.join(", ")}.`,
    detalhes: {
      movimentacaoId: mov.id,
      motivo: mov.motivo,
      deProjeto: mov.deProjeto,
      quantidade: mov.quantidade,
      volume: mov.volume,
      unidade,
      saldoAposQuantidade: mov.saldoAposQuantidade,
      saldoAposVolume: mov.saldoAposVolume,
      projeto: mov.projeto ? `${mov.projeto.codigo} — ${mov.projeto.nome}` : null,
      responsavel: mov.responsavel,
      documento: mov.documento,
      destino: mov.destino,
      observacao: mov.observacao,
    },
  };
}

/** O registro do log de uma transferência entre endereços: sobre o ITEM, com os dois caminhos. */
export function eventoDeTransferencia(mov: Movimentacao, locais: { origem: string; destino: string }): NovoEventoAuditoria {
  const unidade = mov.item.unidade;
  return {
    acao: "TRANSFERENCIA",
    entidade: "item",
    entidadeId: mov.item.id,
    rotulo: `${mov.item.codigo} — ${mov.item.descricao}`,
    resumo: `Transferência de ${mov.quantidade} ${unidade} de ${locais.origem} para ${locais.destino}.`,
    detalhes: {
      movimentacaoId: mov.id,
      quantidade: mov.quantidade,
      volume: mov.volume,
      unidade,
      origemId: mov.localizacaoId,
      destinoId: mov.localizacaoDestinoId,
      origem: locais.origem,
      destino: locais.destino,
      responsavel: mov.responsavel,
      observacao: mov.observacao,
    },
  };
}
