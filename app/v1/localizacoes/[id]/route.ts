import { rotasDoLocal } from "@/lib/server/http/rotas-de-local";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const rotas = rotasDoLocal();

/**
 * PATCH /v1/localizacoes/{id}: nome, descrição e tipo (editor); `ativo` só admin; o código nunca muda.
 * DELETE: exclui só o local sem itens e sem locais dentro (409 EM_USO / LOCAL_COM_FILHOS).
 */
export const PATCH = rotas.PATCH;
export const DELETE = rotas.DELETE;
