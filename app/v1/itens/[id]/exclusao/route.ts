import { depsDeItens } from "@/lib/server/auth/dependencias";
import { rota } from "@/lib/server/auth/rota";
import { previaDeExclusaoDoItem } from "@/lib/server/casos-de-uso/itens";
import { dtoDaPrevia } from "@/lib/server/http/dtos-item";
import { validarId } from "@/lib/server/validacao/validar";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /v1/itens/{id}/exclusao: o que a exclusão apagaria (histórico, projetos vinculados, arquivos). Só admin. */
export const GET = rota<{ params: Promise<{ id: string }> }>({ perfil: "ADMIN" }, async ({ contexto }) =>
  Response.json(dtoDaPrevia(await previaDeExclusaoDoItem(depsDeItens(), validarId((await contexto.params).id)))),
);
