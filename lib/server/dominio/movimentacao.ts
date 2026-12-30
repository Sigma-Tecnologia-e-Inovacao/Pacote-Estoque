import { ehFracionada } from "./quantidade";
import { valorTotalDe } from "./item";

/**
 * Domínio das movimentações de estoque (porte de `movimentacao.entity` e `movimentacao.rules` da
 * develop): funções puras, sem banco. Uma movimentação é imutável: nunca se edita nem se apaga; uma
 * correção é uma movimentação nova com motivo AJUSTE.
 */

/** `TRANSFERENCIA` só nasce em `/v1/transferencias` (endereço de origem e de destino, sem efeito no estoque do item). */
export const TIPOS_MOVIMENTACAO = ["ENTRADA", "SAIDA", "TRANSFERENCIA"] as const;
export type TipoMovimentacao = (typeof TIPOS_MOVIMENTACAO)[number];

export const MOTIVOS_ENTRADA = ["COMPRA", "DEVOLUCAO", "AJUSTE"] as const;
export const MOTIVOS_SAIDA = ["CONSUMO", "EMPRESTIMO", "ENVIO_FILIAL", "DESCARTE", "AJUSTE"] as const;

/**
 * Motivos dos lançamentos feitos na tela do próprio projeto (o estoque dele é uma tabela à parte):
 * a entrada ALOCA do estoque principal; a saída devolve (DEVOLUCAO_AO_ESTOQUE) ou sai de vez.
 */
export const MOTIVOS_ENTRADA_PROJETO = ["ALOCACAO"] as const;
export const MOTIVOS_SAIDA_PROJETO = [...MOTIVOS_SAIDA, "DEVOLUCAO_AO_ESTOQUE"] as const;

export const MOTIVO_TRANSFERENCIA = "TRANSFERENCIA" as const;

export type MotivoMovimentacao =
  | typeof MOTIVO_TRANSFERENCIA
  | (typeof MOTIVOS_ENTRADA)[number]
  | (typeof MOTIVOS_SAIDA)[number]
  | (typeof MOTIVOS_ENTRADA_PROJETO)[number]
  | (typeof MOTIVOS_SAIDA_PROJETO)[number];

export interface ItemDaMovimentacao {
  id: number;
  codigo: string;
  descricao: string;
  unidade: string;
  /** Onde o item está AGORA (a movimentação não guarda local). */
  localizacao: string | null;
  /** Preço unitário AGORA (a movimentação não guarda preço). */
  valorUnitario: number | null;
}

export interface Movimentacao {
  id: number;
  item: ItemDaMovimentacao;
  tipo: TipoMovimentacao;
  motivo: MotivoMovimentacao;
  quantidade: number;
  volume: number;
  projeto: { id: number; codigo: string; nome: string } | null;
  responsavel: string | null;
  documento: string | null;
  destino: string | null;
  observacao: string | null;
  dataMov: Date;
  usuario: string;
  /** Feita na tela do projeto: ver `efeitoNoEstoque`. */
  deProjeto: boolean;
  /** A NF-e importada de onde veio a entrada (ADR 0013); nula nas demais. */
  notaFiscal: { id: number; numero: string; serie: string } | null;
  /** O endereço que perdeu ou ganhou o saldo (na transferência, a origem); nulo no histórico antigo e no que não mexe em endereço. */
  localizacaoId: number | null;
  /** Só na transferência: o endereço que recebeu. */
  localizacaoDestinoId: number | null;
  /** Saldo do item logo depois desta movimentação; só se sabe na hora de gravar. */
  saldoAposQuantidade: number | null;
  saldoAposVolume: number | null;
}

/** Derivado, nunca gravado: quantidade × preço unitário de HOJE do item, ao centavo. */
export const valorDaMovimentacao = (m: Pick<Movimentacao, "item" | "quantidade">): number | null =>
  valorTotalDe(m.item.valorUnitario, m.quantidade);

/** O item como as regras o veem: lido com a linha travada, então são os valores sobre os quais o UPDATE vale. */
export interface ItemMovimentavel {
  id: number;
  codigo: string;
  status: string;
  /** Tem NP (patrimônio): é unidade única. */
  possuiNp: boolean;
  unidade: string;
  /** A unidade aceita fração (ADR 0014). Ausente: a regra não se aplica. */
  unidadeFracionavel?: boolean;
  quantidade: number;
  volume: number;
  /** Só quando a movimentação traz um projeto existente: vínculo e quantidade do item NELE. */
  noProjeto?: { codigo: string; nome: string; vinculado: boolean; quantidade: number } | null;
}

export interface PedidoMovimentacao {
  tipo: TipoMovimentacao;
  quantidade: number;
  volume: number;
  motivo?: string;
  deProjeto?: boolean;
}

/**
 * Como a movimentação muda o estoque PRINCIPAL: +1 soma, -1 tira, 0 não mexe.
 * - comum: entrada soma, saída tira;
 * - na tela do projeto: a entrada ALOCA (tira do principal), a saída com DEVOLUCAO_AO_ESTOQUE devolve,
 *   e qualquer outra saída sai de vez sem tocar o principal (já saiu dele ao alocar).
 */
export function efeitoNoEstoque(mov: Pick<PedidoMovimentacao, "tipo" | "motivo" | "deProjeto">): 1 | -1 | 0 {
  if (mov.tipo === "TRANSFERENCIA") return 0;
  if (!mov.deProjeto) return mov.tipo === "ENTRADA" ? 1 : -1;
  if (mov.tipo === "ENTRADA") return -1;
  return mov.motivo === "DEVOLUCAO_AO_ESTOQUE" ? 1 : 0;
}

export type ViolacaoMovimentacao =
  | { codigo: "ITEM_BAIXADO" }
  | { codigo: "QUANTIDADE_FRACIONADA_NAO_PERMITIDA"; unidade: string; quantidadeSolicitada: number }
  | { codigo: "SALDO_INSUFICIENTE"; saldoAtualQuantidade: number; saldoAtualVolume: number; quantidadeSolicitada: number; volumeSolicitado: number }
  | { codigo: "ITEM_UNIDADE_UNICA"; saldoAtualQuantidade: number }
  | { codigo: "ESTOQUE_INSUFICIENTE_PARA_ALOCAR"; saldoAtualQuantidade: number; saldoAtualVolume: number; quantidadeSolicitada: number; volumeSolicitado: number }
  | { codigo: "ITEM_FORA_DO_PROJETO"; projetoCodigo: string; projetoNome: string }
  | { codigo: "SALDO_INSUFICIENTE_NO_PROJETO"; saldoNoProjeto: number; quantidadeSolicitada: number; projetoCodigo: string; projetoNome: string };

export const arredonda3 = (valor: number): number => Math.round(valor * 1000) / 1000;

/**
 * Regras de negócio de uma movimentação. Devolve a primeira violação, ou `null` quando é permitida:
 * 1. item BAIXADO não movimenta, e fração exige unidade fracionável;
 * 2. movimentação num projeto exige o item vinculado a ele;
 * 3. saída não passa do saldo (nem do que o item tem no projeto);
 * 4. entrada em item com NP não passa de 1 unidade.
 */
export function avaliarMovimentacao(item: ItemMovimentavel, pedido: PedidoMovimentacao): ViolacaoMovimentacao | null {
  if (item.status === "BAIXADO") return { codigo: "ITEM_BAIXADO" };

  if (item.unidadeFracionavel === false && ehFracionada(pedido.quantidade)) {
    return { codigo: "QUANTIDADE_FRACIONADA_NAO_PERMITIDA", unidade: item.unidade, quantidadeSolicitada: pedido.quantidade };
  }

  const noProjeto = item.noProjeto ?? null;
  if (noProjeto && !noProjeto.vinculado) {
    return { codigo: "ITEM_FORA_DO_PROJETO", projetoCodigo: noProjeto.codigo, projetoNome: noProjeto.nome };
  }

  if (pedido.deProjeto) {
    // O estoque do projeto é à parte do principal.
    if (pedido.tipo === "ENTRADA") {
      // Alocar tira do principal: ele precisa ter.
      if (pedido.quantidade > item.quantidade || pedido.volume > item.volume) {
        return {
          codigo: "ESTOQUE_INSUFICIENTE_PARA_ALOCAR",
          saldoAtualQuantidade: item.quantidade,
          saldoAtualVolume: item.volume,
          quantidadeSolicitada: pedido.quantidade,
          volumeSolicitado: pedido.volume,
        };
      }
      return null;
    }
    if (noProjeto && pedido.quantidade > noProjeto.quantidade) {
      return {
        codigo: "SALDO_INSUFICIENTE_NO_PROJETO",
        saldoNoProjeto: noProjeto.quantidade,
        quantidadeSolicitada: pedido.quantidade,
        projetoCodigo: noProjeto.codigo,
        projetoNome: noProjeto.nome,
      };
    }
    // Devolver soma no principal: item com NP é unidade única.
    if (efeitoNoEstoque(pedido) === 1 && item.possuiNp && arredonda3(item.quantidade + pedido.quantidade) > 1) {
      return { codigo: "ITEM_UNIDADE_UNICA", saldoAtualQuantidade: item.quantidade };
    }
    return null;
  }

  if (pedido.tipo === "SAIDA") {
    if (pedido.quantidade > item.quantidade || pedido.volume > item.volume) {
      return {
        codigo: "SALDO_INSUFICIENTE",
        saldoAtualQuantidade: item.quantidade,
        saldoAtualVolume: item.volume,
        quantidadeSolicitada: pedido.quantidade,
        volumeSolicitado: pedido.volume,
      };
    }
    if (noProjeto && pedido.quantidade > noProjeto.quantidade) {
      return {
        codigo: "SALDO_INSUFICIENTE_NO_PROJETO",
        saldoNoProjeto: noProjeto.quantidade,
        quantidadeSolicitada: pedido.quantidade,
        projetoCodigo: noProjeto.codigo,
        projetoNome: noProjeto.nome,
      };
    }
    return null;
  }

  if (item.possuiNp && arredonda3(item.quantidade + pedido.quantidade) > 1) {
    return { codigo: "ITEM_UNIDADE_UNICA", saldoAtualQuantidade: item.quantidade };
  }
  return null;
}

/**
 * O volume que a movimentação leva. Entrada guarda o informado. Saída que informa volume guarda o
 * informado (a regra já recusou acima do saldo). Saída SEM volume leva a parte proporcional do volume
 * do item, arredondada a inteiro (volume conta caixas, nunca é fração), e todo o volume quando zera o
 * saldo. Item sem volume ou sem saldo não tem o que levar.
 */
export function volumeDaMovimentacao(item: Pick<ItemMovimentavel, "quantidade" | "volume">, pedido: PedidoMovimentacao): number {
  if (pedido.tipo !== "SAIDA" || pedido.volume > 0 || item.volume <= 0 || item.quantidade <= 0) return pedido.volume;
  if (pedido.quantidade >= item.quantidade) return item.volume;
  const proporcional = Math.round((item.volume * pedido.quantidade) / item.quantidade);
  return Math.min(proporcional, Math.floor(item.volume));
}
