import { rotasDaColecaoDeLocais } from "@/lib/server/http/rotas-de-local";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const rotas = rotasDaColecaoDeLocais();

/**
 * GET /v1/localizacoes: lista plana (filtros ativo e busca), com uso, código, pai, tipo, caminho e
 * temFilhosAtivos. POST: cria (editor); só `nome` continua válido, com pai, tipo, código e descrição opcionais.
 */
export const GET = rotas.GET;
export const POST = rotas.POST;
