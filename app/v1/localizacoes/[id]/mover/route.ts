import { rotaDeMoverLocal } from "@/lib/server/http/rotas-de-local";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /v1/localizacoes/{id}/mover: troca o pai (`{ paiId }`, null = raiz). Só admin; não mexe em estoque. */
export const POST = rotaDeMoverLocal();
