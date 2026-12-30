import { CADASTROS } from "@/lib/server/dominio/cadastro";
import { rotasDoItem } from "@/lib/server/http/rotas-de-cadastro";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const rotas = rotasDoItem(CADASTROS.fabricante);

/** PATCH /v1/fabricantes/{id}: edita (editor). DELETE: exclui só o que nenhum item usa (409 com as contagens). */
export const PATCH = rotas.PATCH;
export const DELETE = rotas.DELETE;
