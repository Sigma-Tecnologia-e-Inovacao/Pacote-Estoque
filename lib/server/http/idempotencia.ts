import { requisicaoInvalida } from "@/lib/server/erros/http";

/** Cabeçalho com a chave que torna uma requisição segura de repetir (ADR 0009). */
export const CHAVE_IDEMPOTENCIA = "Idempotency-Key";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Cabeçalho ausente: `null`; presente mas não UUID: 400. */
export function lerChaveIdempotencia(req: Request): string | null {
  const valor = req.headers.get(CHAVE_IDEMPOTENCIA);
  if (valor === null) return null;
  if (!UUID.test(valor)) throw requisicaoInvalida(`O cabeçalho ${CHAVE_IDEMPOTENCIA} deve ser um UUID.`);
  return valor.toLowerCase();
}
