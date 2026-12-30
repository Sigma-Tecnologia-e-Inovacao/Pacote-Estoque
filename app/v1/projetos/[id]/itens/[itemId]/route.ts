import { depsDeItens } from "@/lib/server/auth/dependencias";
import { rota } from "@/lib/server/auth/rota";
import { desvincularItemDoProjeto } from "@/lib/server/casos-de-uso/itens";
import { validarId } from "@/lib/server/validacao/validar";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** DELETE /v1/projetos/{id}/itens/{itemId}: desvincula o item do projeto, só com quantidade zero nele. Não apaga o item. */
export const DELETE = rota<{ params: Promise<{ id: string; itemId: string }> }>({}, async ({ contexto }) => {
  const { id, itemId } = await contexto.params;
  await desvincularItemDoProjeto(depsDeItens(), validarId(id), validarId(itemId));
  return new Response(null, { status: 204 });
});
