import { depsDeItens } from "@/lib/server/auth/dependencias";
import { rota } from "@/lib/server/auth/rota";
import { saldosDosItens } from "@/lib/server/casos-de-uso/itens";
import { dtoDeSaldo } from "@/lib/server/http/dtos-item";
import { esquemaDeSaldos } from "@/lib/server/validacao/itens";
import { queryComoObjeto, validar } from "@/lib/server/validacao/validar";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /v1/itens/saldos: saldo atual de cada item que não está baixado, do maior para o menor (base dos gráficos). */
export const GET = rota({}, async ({ req }) => {
  const filtro = validar(esquemaDeSaldos, queryComoObjeto(req.url));
  return Response.json((await saldosDosItens(depsDeItens(), filtro)).map(dtoDeSaldo));
});
