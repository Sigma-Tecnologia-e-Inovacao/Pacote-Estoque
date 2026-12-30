import { CADASTROS } from "@/lib/server/dominio/cadastro";
import { rotasDaColecao } from "@/lib/server/http/rotas-de-cadastro";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const rotas = rotasDaColecao(CADASTROS.fabricante);

/** GET /v1/fabricantes: lista (filtros ativo e busca, com o uso de cada fabricante). POST: cria (editor). */
export const GET = rotas.GET;
export const POST = rotas.POST;
