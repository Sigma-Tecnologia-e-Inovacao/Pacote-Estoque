import { depsDeAuth } from "@/lib/server/auth/dependencias";
import { rota } from "@/lib/server/auth/rota";
import { logout } from "@/lib/server/casos-de-uso/auth";
import { obterConfig } from "@/lib/server/config";
import { cookieDeSaida } from "@/lib/server/http/cliente";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /v1/auth/logout: encerra a sessão atual e apaga o cookie. */
export const POST = rota({ perfil: "VISUALIZADOR" }, async ({ token }) => {
  await logout(depsDeAuth(), token);
  return new Response(null, {
    status: 204,
    headers: { "Set-Cookie": cookieDeSaida({ seguro: obterConfig().cookieSeguro }), "Cache-Control": "no-store" },
  });
});
