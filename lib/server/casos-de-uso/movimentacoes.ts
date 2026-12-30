import { AtorDaRequisicao } from "@/lib/server/auditoria/ator";
import type { NovoEventoAuditoria } from "@/lib/server/auditoria/evento";
import { eventoDeMovimentacao } from "@/lib/server/auditoria/movimentacao";
import { DuplicidadeError, ReferenciaInvalidaError, ValorForaDoLimiteError, ViolacaoCheckError } from "@/lib/server/db/erros-oracle";
import {
  type ItemMovimentavel,
  type MotivoMovimentacao,
  type Movimentacao,
  type TipoMovimentacao,
  type ViolacaoMovimentacao,
  avaliarMovimentacao,
} from "@/lib/server/dominio/movimentacao";
import { limiteFinal, limiteInicial } from "@/lib/server/dominio/periodo";
import { type Agrupamento, type GrupoResumo, type ResumoMovimentacoes, consolidarResumo } from "@/lib/server/dominio/resumo";
import { conflito, naoEncontrado, naoProcessavel } from "@/lib/server/erros/http";
import type { Page, PageRequest } from "@/lib/server/paginacao/pagina";
import type { FiltroDeMovimentacoes, NovaMovimentacao, OrdemMovimentacao, RepositorioDeMovimentacoes } from "@/lib/server/repositorios/movimentacoes";

/**
 * Casos de uso das movimentações (porte de `movimentacoes.service` da develop). O saldo de um item só
 * muda aqui, por `registrar`, na transação única que o repositório abre (ADR 0002). As regras em si
 * ficam em `dominio/movimentacao.ts`.
 */

export interface DepsDeMovimentacoes {
  movimentacoes: RepositorioDeMovimentacoes;
  /** Só o registro que ELAS escrevem dentro da transação; o ator vem da requisição. */
  eventoDe?: (m: Movimentacao) => NovoEventoAuditoria;
}

export type DadosDoLancamento = Omit<NovaMovimentacao, "tipo" | "motivo"> & { motivo: MotivoMovimentacao };

/** A consulta da lista geral: `de`/`ate` como o usuário digitou (ISO 8601); dia puro é dia de calendário no fuso. */
export interface ConsultaDeMovimentacoes extends Omit<FiltroDeMovimentacoes, "de" | "ate" | "deData" | "ateData"> {
  de?: string;
  ate?: string;
}

export interface ConsultaDoResumo {
  de?: string;
  ate?: string;
  projetoId?: number;
  itemId?: number;
  categoriaId?: number;
  notaFiscal?: string;
  localizacao?: string;
  localizacaoId?: number;
  semEndereco?: boolean;
  agrupar?: Agrupamento;
  grupo?: GrupoResumo;
  fusoHorario?: string;
}

/**
 * O que a violação de uma regra parece para o cliente (409; 422 para fração em unidade que não a aceita).
 * Compartilhado pelo lançamento avulso e pela importação de NF-e: os dois respondem igual à mesma recusa.
 */
export function erroDaViolacao(violacao: ViolacaoMovimentacao, item: ItemMovimentavel, itemId: number) {
  switch (violacao.codigo) {
    case "QUANTIDADE_FRACIONADA_NAO_PERMITIDA":
      return naoProcessavel({
        error: "QUANTIDADE_FRACIONADA_NAO_PERMITIDA",
        message: `A unidade ${violacao.unidade} só aceita quantidade inteira.`,
        itemId,
        unidade: violacao.unidade,
        quantidadeSolicitada: violacao.quantidadeSolicitada,
      });
    case "ITEM_BAIXADO":
      return conflito({ error: "ITEM_BAIXADO", message: "O item está baixado e não aceita movimentação.", itemId });
    case "ITEM_UNIDADE_UNICA":
      return conflito({
        error: "ITEM_UNIDADE_UNICA",
        message: "Item com patrimônio (NP) é unidade única: o saldo não pode passar de 1.",
        itemId,
        saldoAtualQuantidade: violacao.saldoAtualQuantidade,
      });
    case "ESTOQUE_INSUFICIENTE_PARA_ALOCAR":
      return conflito({
        error: "ESTOQUE_INSUFICIENTE_PARA_ALOCAR",
        message: `O estoque principal só tem ${violacao.saldoAtualQuantidade} ${item.unidade} (volume ${violacao.saldoAtualVolume}) para alocar ao projeto.`,
        itemId,
        saldoAtualQuantidade: violacao.saldoAtualQuantidade,
        saldoAtualVolume: violacao.saldoAtualVolume,
        quantidadeSolicitada: violacao.quantidadeSolicitada,
      });
    case "ITEM_FORA_DO_PROJETO":
      return conflito({
        error: "ITEM_FORA_DO_PROJETO",
        message: `O item não está vinculado ao projeto ${violacao.projetoCodigo} — ${violacao.projetoNome}. Vincule-o em Gerenciamento > Projetos antes de lançar.`,
        itemId,
      });
    case "SALDO_INSUFICIENTE_NO_PROJETO":
      return conflito({
        error: "SALDO_INSUFICIENTE_NO_PROJETO",
        message: `Saldo insuficiente no projeto ${violacao.projetoCodigo}: disponível ${violacao.saldoNoProjeto} ${item.unidade}.`,
        itemId,
        saldoNoProjeto: violacao.saldoNoProjeto,
        quantidadeSolicitada: violacao.quantidadeSolicitada,
      });
    case "SALDO_INSUFICIENTE":
      return conflito({
        error: "SALDO_INSUFICIENTE",
        message: `Saldo insuficiente para a saída: disponível ${violacao.saldoAtualQuantidade} ${item.unidade}.`,
        itemId,
        saldoAtualQuantidade: violacao.saldoAtualQuantidade,
        saldoAtualVolume: violacao.saldoAtualVolume,
        quantidadeSolicitada: violacao.quantidadeSolicitada,
      });
  }
}

/**
 * O responsável precisa ser usuário ATIVO: o nome digitado é comparado sem diferenciar caixa nem espaços
 * das pontas e gravado com a grafia cadastrada. Vazio vale o usuário logado, então uma movimentação nunca
 * fica sem responsável.
 */
async function resolverResponsavel(deps: DepsDeMovimentacoes, responsavel: string | null, usuarioLogado: string): Promise<string> {
  const nome = responsavel?.trim();
  if (!nome) return usuarioLogado;
  const cadastrado = await deps.movimentacoes.buscarUsuarioAtivo(nome);
  if (!cadastrado) {
    throw naoProcessavel({
      error: "RESPONSAVEL_INEXISTENTE",
      message: `O usuário "${nome}" não existe ou está inativo. Escolha um usuário cadastrado; usuários são criados na gestão de usuários (somente admin).`,
    });
  }
  return cadastrado;
}

/**
 * Chave já usada tem de ser o MESMO pedido. Se pertence a um lançamento de outra coisa, recusa em vez de
 * devolver em silêncio uma movimentação que o cliente não pediu.
 */
function conferirRepeticao(registrada: Movimentacao, tipo: TipoMovimentacao, dados: DadosDoLancamento): void {
  if (!dados.chaveIdempotencia) return;
  // Uma movimentação nova tem exatamente os dados enviados; só um replay pode diferir.
  const igual = registrada.item.id === dados.itemId && registrada.tipo === tipo && registrada.motivo === dados.motivo && registrada.quantidade === dados.quantidade;
  if (!igual) {
    throw conflito({
      error: "CHAVE_IDEMPOTENCIA_REUTILIZADA",
      message: "Esta chave de idempotência já foi usada por outro lançamento. Gere uma chave nova para um lançamento diferente.",
    });
  }
}

/** Quem o log diz que fez: o usuário da requisição (o nome é o plano B). */
const atorDoLog = (nome: string): { id: number; nome: string } => {
  const ator = AtorDaRequisicao.atual();
  return ator ? { id: ator.id, nome: ator.nome } : { id: 0, nome };
};

async function registrar(deps: DepsDeMovimentacoes, tipo: TipoMovimentacao, dados: DadosDoLancamento): Promise<Movimentacao> {
  const responsavel = await resolverResponsavel(deps, dados.responsavel, dados.usuario);
  try {
    const registrada = await deps.movimentacoes.registrar(
      { ...dados, responsavel, tipo },
      (item) => {
        const violacao = avaliarMovimentacao(item, { tipo, quantidade: dados.quantidade, volume: dados.volume, motivo: dados.motivo, deProjeto: dados.deProjeto });
        if (violacao) throw erroDaViolacao(violacao, item, dados.itemId);
      },
      // O registro vai na MESMA transação da movimentação (um replay não grava nenhum).
      { ator: atorDoLog(dados.usuario), evento: deps.eventoDe ?? eventoDeMovimentacao },
    );
    if (!registrada) throw naoEncontrado({ error: "ITEM_NAO_ENCONTRADO", message: `Item "${dados.itemId}" não encontrado.` });
    conferirRepeticao(registrada, tipo, dados);
    return registrada;
  } catch (erro) {
    if (erro instanceof DuplicidadeError && erro.constraint === "UK_MOV_CHAVE_IDEMPOTENCIA" && dados.chaveIdempotencia) {
      // A mesma chave vinda de dois itens no mesmo instante: a primeira vence.
      const previa = await deps.movimentacoes.buscarPorChave(dados.usuario, dados.chaveIdempotencia);
      if (previa) {
        conferirRepeticao(previa, tipo, dados);
        return previa;
      }
    }
    if (erro instanceof ValorForaDoLimiteError) {
      throw naoProcessavel({ error: "VALOR_FORA_DO_LIMITE", message: "O saldo resultante ultrapassa o limite que o sistema comporta." });
    }
    if (erro instanceof ViolacaoCheckError && erro.constraint === "CK_ITM_NP_UNIDADE") {
      throw conflito({
        error: "ITEM_UNIDADE_UNICA",
        message: "Item com patrimônio (NP) é unidade única: o saldo não pode passar de 1.",
        itemId: dados.itemId,
      });
    }
    if (erro instanceof ReferenciaInvalidaError) {
      throw naoProcessavel({ error: "PROJETO_INEXISTENTE", message: "O projeto informado não existe." });
    }
    throw erro;
  }
}

/** Uma entrada com projeto ALOCA (tira do principal e passa ao projeto); sem projeto soma no principal. */
export const registrarEntrada = (deps: DepsDeMovimentacoes, dados: DadosDoLancamento) =>
  registrar(deps, "ENTRADA", dados.projetoId ? { ...dados, deProjeto: true } : dados);

/** Uma saída com projeto tira só do estoque do PROJETO (o limite é o que o item tem lá); sem projeto, do principal. */
export const registrarSaida = (deps: DepsDeMovimentacoes, dados: DadosDoLancamento) =>
  registrar(deps, "SAIDA", dados.projetoId ? { ...dados, deProjeto: true } : dados);

/** Lançamento da tela do próprio projeto: a entrada aloca do principal; a saída devolve ou sai de vez. */
export const registrarNoProjeto = (deps: DepsDeMovimentacoes, tipo: TipoMovimentacao, dados: DadosDoLancamento & { projetoId: number }) =>
  registrar(deps, tipo, { ...dados, deProjeto: true });

export function listarMovimentacoes(deps: DepsDeMovimentacoes, consulta: ConsultaDeMovimentacoes, pagina: PageRequest): Promise<Page<Movimentacao>> {
  const { de, ate, ...resto } = consulta;
  const inicio = limiteInicial(de);
  const fim = limiteFinal(ate);
  return deps.movimentacoes.listar({ ...resto, de: inicio.instante, deData: inicio.data, ate: fim.instante, ateData: fim.data }, pagina);
}

/** Relatório de leitura: totais e série de entradas contra saídas. */
export async function resumirMovimentacoes(deps: DepsDeMovimentacoes, consulta: ConsultaDoResumo): Promise<ResumoMovimentacoes> {
  const agrupar = consulta.agrupar ?? "DIA";
  const grupo = consulta.grupo ?? "GERAL";
  const inicio = limiteInicial(consulta.de);
  const fim = limiteFinal(consulta.ate);
  const { serie, porGrupo } = await deps.movimentacoes.resumir({
    de: inicio.instante,
    deData: inicio.data,
    ate: fim.instante,
    ateData: fim.data,
    projetoId: consulta.projetoId,
    itemId: consulta.itemId,
    categoriaId: consulta.categoriaId,
    notaFiscal: consulta.notaFiscal,
    localizacao: consulta.localizacao,
    localizacaoId: consulta.localizacaoId,
    semEndereco: consulta.semEndereco,
    agrupar,
    grupo,
    fusoHorario: consulta.fusoHorario ?? "UTC",
  });
  return consolidarResumo(agrupar, serie, grupo, porGrupo);
}

export async function listarMovimentacoesDoItem(
  deps: DepsDeMovimentacoes,
  itemId: number,
  pagina: PageRequest,
  ordem: { ordenarPor?: OrdemMovimentacao; direcao?: "asc" | "desc" } = {},
): Promise<Page<Movimentacao>> {
  if (!(await deps.movimentacoes.itemExiste(itemId))) {
    throw naoEncontrado({ error: "ITEM_NAO_ENCONTRADO", message: `Item "${itemId}" não encontrado.` });
  }
  return deps.movimentacoes.listar({ itemId, ...ordem }, pagina);
}
