import { rotasDoItemDeCategorias } from "@/lib/server/http/rotas-de-cadastro";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const rotas = rotasDoItemDeCategorias();

/** PATCH /v1/categorias/{id}: edita (editor). DELETE: exclui só o que nenhum item usa (409 com as contagens). */
export const PATCH = rotas.PATCH;
export const DELETE = rotas.DELETE;
