import { rotasDoItemDeProjetos } from "@/lib/server/http/rotas-de-cadastro";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const rotas = rotasDoItemDeProjetos();

/** PATCH /v1/projetos/{id}: edita (editor). DELETE: exclui só o que nenhum item ou movimentação usa. */
export const PATCH = rotas.PATCH;
export const DELETE = rotas.DELETE;
