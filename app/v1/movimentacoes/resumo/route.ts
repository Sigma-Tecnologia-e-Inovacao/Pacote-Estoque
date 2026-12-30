import { depsDeMovimentacoes } from "@/lib/server/auth/dependencias";
import { rota } from "@/lib/server/auth/rota";
import { resumirMovimentacoes } from "@/lib/server/casos-de-uso/movimentacoes";
import { dtoDoResumo } from "@/lib/server/http/dtos-movimentacao";
import { esquemaDoResumo } from "@/lib/server/validacao/movimentacoes";
import { queryComoObjeto, validar } from "@/lib/server/validacao/validar";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /v1/movimentacoes/resumo: entradas contra saídas por período e unidade (relatório). */
export const GET = rota({}, async ({ req }) =>
  Response.json(dtoDoResumo(await resumirMovimentacoes(depsDeMovimentacoes(), validar(esquemaDoResumo, queryComoObjeto(req.url))))),
);
