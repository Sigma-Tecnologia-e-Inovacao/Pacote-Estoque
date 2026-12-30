import { depsDeNotasFiscais } from "@/lib/server/auth/dependencias";
import { rota } from "@/lib/server/auth/rota";
import { previaDaNota } from "@/lib/server/casos-de-uso/notas-fiscais";
import { lerCorpoJson } from "@/lib/server/http/corpo";
import { dtoDaPrevia } from "@/lib/server/http/dtos-nota-fiscal";
import { esquemaDaPrevia } from "@/lib/server/validacao/notas-fiscais";
import { validar } from "@/lib/server/validacao/validar";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /v1/notas-fiscais/previa: lê o XML e devolve a conferência (cabeçalho, avisos, sugestão por linha). Não grava nada. */
export const POST = rota({}, async ({ req }) => {
  const { xml } = validar(esquemaDaPrevia, await lerCorpoJson(req));
  return Response.json(dtoDaPrevia(await previaDaNota(depsDeNotasFiscais(), xml)), { status: 200 });
});
