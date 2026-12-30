import { createHash } from "node:crypto";

/**
 * Transferência de saldo entre endereços (etapa 3 do endereçamento): o item continua com a mesma quantidade, só
 * muda de lugar. Uma movimentação `TRANSFERENCIA` por item, na mesma transação.
 */

export type CodigoDaTransferenciaRecusada =
  | "ITEM_REPETIDO"
  | "ITEM_INEXISTENTE"
  | "ITEM_BAIXADO"
  | "QUANTIDADE_FRACIONADA_NAO_PERMITIDA"
  | "MESMO_ENDERECO"
  | "DESTINO_INVALIDO"
  | "ORIGEM_SEM_SALDO"
  | "NP_INDIVISIVEL"
  | "CHAVE_IDEMPOTENCIA_REUTILIZADA";

/** A regra do domínio recusou a transferência; o caso de uso traduz o código na resposta HTTP. Nada foi gravado. */
export class TransferenciaRecusadaError extends Error {
  constructor(
    readonly codigo: CodigoDaTransferenciaRecusada,
    readonly mensagem: string,
    readonly extras: Record<string, unknown> = {},
  ) {
    super(mensagem);
    this.name = "TransferenciaRecusadaError";
  }
}

/**
 * A chave de idempotência de UMA linha da transferência: derivada da chave do pedido e do id do item, no mesmo
 * formato de UUID (36 caracteres) que a coluna aceita. Determinística: repetir o pedido repete as chaves.
 */
export function chaveDaLinha(chaveDoPedido: string, itemId: number): string {
  const h = createHash("sha256").update(`${chaveDoPedido.toLowerCase()}:${itemId}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}
