import { rotasDaColecaoDeProjetos } from "@/lib/server/http/rotas-de-cadastro";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const rotas = rotasDaColecaoDeProjetos();

/** GET /v1/projetos: lista (filtros ativo e busca, com o uso de cada projeto). POST: cria (editor). */
export const GET = rotas.GET;
export const POST = rotas.POST;
