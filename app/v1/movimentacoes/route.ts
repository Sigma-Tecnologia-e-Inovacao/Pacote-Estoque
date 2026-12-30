import { depsDeMovimentacoes } from "@/lib/server/auth/dependencias";
import { rota } from "@/lib/server/auth/rota";
import { listarMovimentacoes } from "@/lib/server/casos-de-uso/movimentacoes";
import { dtoDaListaDeMovimentacoes } from "@/lib/server/http/dtos-movimentacao";
import { esquemaDeListaDeMovimentacoes } from "@/lib/server/validacao/movimentacoes";
import { queryComoObjeto, validar } from "@/lib/server/validacao/validar";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /v1/movimentacoes: lista geral (filtros, período, ordenação), mais recentes primeiro. */
export const GET = rota({}, async ({ req }) => {
  const { page, pageSize, ...consulta } = validar(esquemaDeListaDeMovimentacoes, queryComoObjeto(req.url));
  return Response.json(dtoDaListaDeMovimentacoes(await listarMovimentacoes(depsDeMovimentacoes(), consulta, { page, pageSize })));
});
