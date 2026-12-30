import { depsDeItens } from "@/lib/server/auth/dependencias";
import { rota } from "@/lib/server/auth/rota";
import { fornecedoresDasNotas } from "@/lib/server/casos-de-uso/itens";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /v1/itens/fornecedores: os emitentes das NF-e importadas (cnpj e nome), por nome: as opções do filtro Fornecedor. */
export const GET = rota({}, async () => {
  return Response.json(await fornecedoresDasNotas(depsDeItens()));
});
