import { depsDeAuth } from "@/lib/server/auth/dependencias";
import { rota } from "@/lib/server/auth/rota";
import { atualizarPerfil } from "@/lib/server/casos-de-uso/auth";
import { lerCorpoJson } from "@/lib/server/http/corpo";
import { dtoDeUsuarioLogado } from "@/lib/server/http/dtos-usuario";
import { esquemaDeAtualizarPerfil } from "@/lib/server/validacao/auth";
import { validar } from "@/lib/server/validacao/validar";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** PATCH /v1/auth/perfil: o próprio usuário altera nome e profissão (nunca perfil, e-mail nem status). */
export const PATCH = rota({ perfil: "VISUALIZADOR" }, async ({ req, usuario }) => {
  const dados = validar(esquemaDeAtualizarPerfil, await lerCorpoJson(req));
  return Response.json(dtoDeUsuarioLogado(await atualizarPerfil(depsDeAuth(), usuario.id, dados)));
});
