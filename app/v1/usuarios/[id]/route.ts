import { depsDeUsuarios } from "@/lib/server/auth/dependencias";
import { rota } from "@/lib/server/auth/rota";
import { atualizarUsuario, excluirUsuario } from "@/lib/server/casos-de-uso/usuarios";
import { lerCorpoJson } from "@/lib/server/http/corpo";
import { dtoDeUsuario } from "@/lib/server/http/dtos-usuario";
import { esquemaDeAlteracaoDeUsuario } from "@/lib/server/validacao/auth";
import { validar, validarId } from "@/lib/server/validacao/validar";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Contexto = { params: Promise<{ id: string }> };

/** PATCH /v1/usuarios/{id}: altera dados, perfil ou senha; inativa ou reativa (só admin). */
export const PATCH = rota<Contexto>({ perfil: "ADMIN" }, async ({ req, contexto }) => {
  const id = validarId((await contexto.params).id);
  const dados = validar(esquemaDeAlteracaoDeUsuario, await lerCorpoJson(req));
  return Response.json(dtoDeUsuario(await atualizarUsuario(depsDeUsuarios(), id, dados)));
});

/** DELETE /v1/usuarios/{id}: exclui um usuário que não consta em nenhum item ou movimentação (só admin). */
export const DELETE = rota<Contexto>({ perfil: "ADMIN" }, async ({ contexto }) => {
  await excluirUsuario(depsDeUsuarios(), validarId((await contexto.params).id));
  return new Response(null, { status: 204 });
});
