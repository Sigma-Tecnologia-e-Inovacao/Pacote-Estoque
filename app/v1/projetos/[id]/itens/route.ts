import { depsDeItens } from "@/lib/server/auth/dependencias";
import { rota } from "@/lib/server/auth/rota";
import { listarItensDoProjeto, vincularItensAoProjeto } from "@/lib/server/casos-de-uso/itens";
import { lerCorpoJson } from "@/lib/server/http/corpo";
import { dtoDeItem, dtoDeItemDoProjeto } from "@/lib/server/http/dtos-item";
import { esquemaDeVincularItens } from "@/lib/server/validacao/itens";
import { validar, validarId } from "@/lib/server/validacao/validar";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Contexto = { params: Promise<{ id: string }> };

/** GET /v1/projetos/{id}/itens: itens vinculados ao projeto, cada um com a quantidade que tem nele. */
export const GET = rota<Contexto>({}, async ({ contexto }) => {
  const itens = await listarItensDoProjeto(depsDeItens(), validarId((await contexto.params).id));
  return Response.json(itens.map(dtoDeItemDoProjeto));
});

/** POST /v1/projetos/{id}/itens: vincula um ou mais itens (tudo ou nada). Não cria movimentação. */
export const POST = rota<Contexto>({}, async ({ req, contexto }) => {
  const projetoId = validarId((await contexto.params).id);
  const { itemIds } = validar(esquemaDeVincularItens, await lerCorpoJson(req));
  const itens = await vincularItensAoProjeto(depsDeItens(), projetoId, itemIds);
  return Response.json(itens.map(dtoDeItem), { status: 201 });
});
