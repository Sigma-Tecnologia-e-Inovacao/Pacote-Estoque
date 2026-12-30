import { depsDeUsuarios } from "@/lib/server/auth/dependencias";
import { rota } from "@/lib/server/auth/rota";
import { criarUsuario, listarUsuarios } from "@/lib/server/casos-de-uso/usuarios";
import { lerCorpoJson } from "@/lib/server/http/corpo";
import { dtoDeUsuario } from "@/lib/server/http/dtos-usuario";
import { esquemaDeListaDeUsuarios, esquemaDeNovoUsuario } from "@/lib/server/validacao/auth";
import { queryComoObjeto, validar } from "@/lib/server/validacao/validar";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /v1/usuarios: lista os usuários (só admin), com a busca e o uso de cada um. */
export const GET = rota({ perfil: "ADMIN" }, async ({ req }) => {
  const filtro = validar(esquemaDeListaDeUsuarios, queryComoObjeto(req.url));
  return Response.json((await listarUsuarios(depsDeUsuarios(), filtro)).map(dtoDeUsuario));
});

/** POST /v1/usuarios: cria um usuário com e-mail, perfil e senha inicial (só admin). */
export const POST = rota({ perfil: "ADMIN" }, async ({ req }) => {
  const dados = validar(esquemaDeNovoUsuario, await lerCorpoJson(req));
  return Response.json(dtoDeUsuario(await criarUsuario(depsDeUsuarios(), dados)), { status: 201 });
});
