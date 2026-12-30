import { depsDeItens } from "@/lib/server/auth/dependencias";
import { rota } from "@/lib/server/auth/rota";
import { atualizarItem, buscarItem, excluirItem } from "@/lib/server/casos-de-uso/itens";
import { lerCorpoJson } from "@/lib/server/http/corpo";
import { dtoDeItem } from "@/lib/server/http/dtos-item";
import { esquemaDeAlteracaoDeItem } from "@/lib/server/validacao/itens";
import { validar, validarId } from "@/lib/server/validacao/validar";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Contexto = { params: Promise<{ id: string }> };

/** GET /v1/itens/{id}: um item, com a ficha do catálogo e os derivados. */
export const GET = rota<Contexto>({}, async ({ contexto }) =>
  Response.json(dtoDeItem(await buscarItem(depsDeItens(), validarId((await contexto.params).id)))),
);

/** PATCH /v1/itens/{id}: altera dados de cadastro (editor). Recusa quantidade e volume. */
export const PATCH = rota<Contexto>({}, async ({ req, usuario, contexto }) => {
  const id = validarId((await contexto.params).id);
  // `usuario` do corpo é ignorado: o autor é quem está logado.
  const { usuario: ignorado, ...dados } = validar(esquemaDeAlteracaoDeItem, await lerCorpoJson(req));
  void ignorado;
  // Só as chaves que o cliente mandou: o que falta não é tocado e `null` explícito limpa a coluna.
  const alteracao = Object.fromEntries(Object.entries(dados).filter(([, valor]) => valor !== undefined));
  return Response.json(dtoDeItem(await atualizarItem(depsDeItens(), id, alteracao, { perfil: usuario.perfil })));
});

/** DELETE /v1/itens/{id}: exclui o item e TODO o histórico de movimentações, definitivamente e de forma atômica (só admin). */
export const DELETE = rota<Contexto>({ perfil: "ADMIN" }, async ({ usuario, contexto }) => {
  await excluirItem(depsDeItens(), validarId((await contexto.params).id), { id: usuario.id, nome: usuario.nome });
  return new Response(null, { status: 204 });
});
