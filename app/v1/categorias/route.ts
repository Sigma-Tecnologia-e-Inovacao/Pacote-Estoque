import { rotasDaColecaoDeCategorias } from "@/lib/server/http/rotas-de-cadastro";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const rotas = rotasDaColecaoDeCategorias();

/** GET /v1/categorias: lista (filtros ativo e busca, com o uso de cada categoria). POST: cria (editor). */
export const GET = rotas.GET;
export const POST = rotas.POST;
