import { depsDeUsuarios } from "@/lib/server/auth/dependencias";
import { rota } from "@/lib/server/auth/rota";
import { listarResponsaveis } from "@/lib/server/casos-de-uso/usuarios";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /v1/usuarios/responsaveis: nomes dos usuários ativos para o campo Responsável (editor ou admin). */
export const GET = rota({ perfil: "EDITOR" }, async () => Response.json(await listarResponsaveis(depsDeUsuarios())));
