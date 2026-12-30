import { depsDeEnderecosDoItem } from "@/lib/server/auth/dependencias";
import { rota } from "@/lib/server/auth/rota";
import { enderecosDoItem } from "@/lib/server/casos-de-uso/item-enderecos";
import { dtoDaListaDeEnderecos } from "@/lib/server/http/dtos-endereco";
import { validarId } from "@/lib/server/validacao/validar";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Contexto = { params: Promise<{ id: string }> };

/** GET /v1/itens/{id}/enderecos: onde está o saldo do item (só os endereços com saldo, por caminho). */
export const GET = rota<Contexto>({}, async ({ contexto }) => {
  const id = validarId((await contexto.params).id);
  return Response.json(dtoDaListaDeEnderecos(await enderecosDoItem(depsDeEnderecosDoItem(), id)));
});
