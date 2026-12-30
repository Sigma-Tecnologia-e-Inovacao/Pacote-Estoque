import { depsDeTransferencias } from "@/lib/server/auth/dependencias";
import { rota } from "@/lib/server/auth/rota";
import { registrarTransferencia } from "@/lib/server/casos-de-uso/transferencias";
import { lerCorpoJson } from "@/lib/server/http/corpo";
import { dtoDeMovimentacao } from "@/lib/server/http/dtos-movimentacao";
import { lerChaveIdempotencia } from "@/lib/server/http/idempotencia";
import { esquemaDeTransferencia } from "@/lib/server/validacao/transferencias";
import { validar } from "@/lib/server/validacao/validar";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /v1/transferencias: move saldo de um endereço para outro (uma movimentação por item, tudo ou nada).
 * `Idempotency-Key` (UUID) torna o envio repetível; a chave de cada linha deriva dela e do item.
 */
export const POST = rota({}, async ({ req, usuario }) => {
  const dados = validar(esquemaDeTransferencia, await lerCorpoJson(req));
  const movimentacoes = await registrarTransferencia(depsDeTransferencias(), {
    origemId: dados.origemId,
    destinoId: dados.destinoId,
    observacao: dados.observacao ?? null,
    itens: dados.itens.map((i) => ({ itemId: i.itemId, quantidade: i.quantidade, volume: i.volume ?? 0 })),
    usuario: usuario.nome,
    chaveIdempotencia: lerChaveIdempotencia(req),
  });
  return Response.json({ movimentacoes: movimentacoes.map(dtoDeMovimentacao) }, { status: 201 });
});
