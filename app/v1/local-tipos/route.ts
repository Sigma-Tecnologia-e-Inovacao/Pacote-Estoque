import { rotasDaColecaoDeTiposDeLocal } from "@/lib/server/http/rotas-de-local";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const rotas = rotasDaColecaoDeTiposDeLocal();

/** GET /v1/local-tipos: `{ itens }` (query incluirInativos). POST: cria (editor), sigla opcional de 2 a 4 letras. */
export const GET = rotas.GET;
export const POST = rotas.POST;
