import { rota } from "@/lib/server/auth/rota";
import { dtoDeUsuarioLogado } from "@/lib/server/http/dtos-usuario";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /v1/auth/me: o usuário da sessão atual (401 sem sessão). */
export const GET = rota({}, ({ usuario }) =>
  Response.json(dtoDeUsuarioLogado(usuario), { headers: { "Cache-Control": "no-store" } }),
);
