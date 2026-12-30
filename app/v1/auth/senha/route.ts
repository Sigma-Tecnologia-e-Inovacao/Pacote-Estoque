import { depsDeAuth } from "@/lib/server/auth/dependencias";
import { rota } from "@/lib/server/auth/rota";
import { alterarSenha } from "@/lib/server/casos-de-uso/auth";
import { obterConfig } from "@/lib/server/config";
import { ipDoCliente } from "@/lib/server/http/cliente";
import { lerCorpoJson } from "@/lib/server/http/corpo";
import { esquemaDeAlterarSenha } from "@/lib/server/validacao/auth";
import { validar } from "@/lib/server/validacao/validar";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /v1/auth/senha: o próprio usuário troca a senha (atual, nova e confirmação). As outras
 * sessões terminam. Senha atual errada conta no mesmo freio do login (429 com Retry-After).
 */
export const POST = rota({ perfil: "VISUALIZADOR" }, async ({ req, usuario, token }) => {
  const dados = validar(esquemaDeAlterarSenha, await lerCorpoJson(req));
  await alterarSenha(depsDeAuth(), usuario, dados, token, ipDoCliente(req.headers, obterConfig().trustProxy));
  return new Response(null, { status: 204 });
});
