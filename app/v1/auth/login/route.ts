import { depsDeAuth } from "@/lib/server/auth/dependencias";
import { rotaPublica } from "@/lib/server/auth/rota";
import { login } from "@/lib/server/casos-de-uso/auth";
import { obterConfig } from "@/lib/server/config";
import { cookieDeSessao, ipDoCliente } from "@/lib/server/http/cliente";
import { lerCorpoJson } from "@/lib/server/http/corpo";
import { dtoDeUsuarioLogado } from "@/lib/server/http/dtos-usuario";
import { esquemaDeLogin } from "@/lib/server/validacao/auth";
import { validar } from "@/lib/server/validacao/validar";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /v1/auth/login: entra com e-mail e senha e abre a sessão (cookie HttpOnly). */
export const POST = rotaPublica(async ({ req }) => {
  const config = obterConfig();
  const dados = validar(esquemaDeLogin, await lerCorpoJson(req));
  const { token, usuario } = await login(depsDeAuth(), dados.email, dados.senha, ipDoCliente(req.headers, config.trustProxy));
  return Response.json(dtoDeUsuarioLogado(usuario), {
    status: 200,
    headers: {
      "Set-Cookie": cookieDeSessao(token, config.sessaoHoras, { seguro: config.cookieSeguro }),
      "Cache-Control": "no-store",
    },
  });
});
