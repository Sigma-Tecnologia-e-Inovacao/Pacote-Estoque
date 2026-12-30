import { depsDeMovimentacoes } from "@/lib/server/auth/dependencias";
import { rota } from "@/lib/server/auth/rota";
import { listarMovimentacoesDoItem } from "@/lib/server/casos-de-uso/movimentacoes";
import { dtoDaListaDeMovimentacoes } from "@/lib/server/http/dtos-movimentacao";
import { esquemaDoHistoricoDoItem } from "@/lib/server/validacao/movimentacoes";
import { queryComoObjeto, validar, validarId } from "@/lib/server/validacao/validar";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Contexto = { params: Promise<{ id: string }> };

/** GET /v1/itens/{id}/movimentacoes: histórico do item, mais recente primeiro. */
export const GET = rota<Contexto>({}, async ({ req, contexto }) => {
  const id = validarId((await contexto.params).id);
  const { page, pageSize, ...ordem } = validar(esquemaDoHistoricoDoItem, queryComoObjeto(req.url));
  return Response.json(dtoDaListaDeMovimentacoes(await listarMovimentacoesDoItem(depsDeMovimentacoes(), id, { page, pageSize }, ordem)));
});
