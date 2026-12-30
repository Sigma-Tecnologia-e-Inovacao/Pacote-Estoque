import { rotasDoTipoDeLocal } from "@/lib/server/http/rotas-de-local";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const rotas = rotasDoTipoDeLocal();

/** PATCH /v1/local-tipos/{id}: nome e sigla (editor); `ativo` só admin. */
export const PATCH = rotas.PATCH;
