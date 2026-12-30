import { depsDeNotasFiscais } from "@/lib/server/auth/dependencias";
import { rota } from "@/lib/server/auth/rota";
import { importarNota } from "@/lib/server/casos-de-uso/notas-fiscais";
import { lerCorpoJson } from "@/lib/server/http/corpo";
import { dtoDaImportacao } from "@/lib/server/http/dtos-nota-fiscal";
import { lerChaveIdempotencia } from "@/lib/server/http/idempotencia";
import { esquemaDaImportacao } from "@/lib/server/validacao/notas-fiscais";
import { validar } from "@/lib/server/validacao/validar";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /v1/notas-fiscais/importar: numa transação só, cria os itens novos, dá a entrada de cada linha
 * (e a alocação ao projeto, quando há) e grava a nota. Tudo ou nada. `Idempotency-Key` (UUID) torna o
 * envio repetível.
 */
export const POST = rota({}, async ({ req, usuario }) => {
  const pedido = validar(esquemaDaImportacao, await lerCorpoJson(req));
  const chave = lerChaveIdempotencia(req);
  return Response.json(dtoDaImportacao(await importarNota(depsDeNotasFiscais(), pedido, usuario.nome, chave)), { status: 201 });
});
