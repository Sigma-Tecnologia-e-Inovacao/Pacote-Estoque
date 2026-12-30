import { depsDeItens } from "@/lib/server/auth/dependencias";
import { rota } from "@/lib/server/auth/rota";
import { criarItem, listarItens } from "@/lib/server/casos-de-uso/itens";
import { lerCorpoJson } from "@/lib/server/http/corpo";
import { dtoDeItem } from "@/lib/server/http/dtos-item";
import { esquemaDeListaDeItens, esquemaDeNovoItem } from "@/lib/server/validacao/itens";
import { queryComoObjeto, validar } from "@/lib/server/validacao/validar";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /v1/itens: lista com busca, filtros, ordenação e paginação (ordenada por código). */
export const GET = rota({}, async ({ req }) => {
  const { page, pageSize, ...filtro } = validar(esquemaDeListaDeItens, queryComoObjeto(req.url));
  const pagina = await listarItens(depsDeItens(), filtro, { page, pageSize });
  return Response.json({ items: pagina.items.map(dtoDeItem), meta: pagina.meta });
});

/** POST /v1/itens: cadastra um item (editor). Recusa quantidade e volume: o saldo só muda por movimentação. */
export const POST = rota({}, async ({ req, usuario }) => {
  // `usuario` do corpo é ignorado: o autor é quem está logado.
  const { usuario: ignorado, ...dados } = validar(esquemaDeNovoItem, await lerCorpoJson(req));
  void ignorado;
  const item = await criarItem(
    depsDeItens(),
    {
      ...dados,
      np: dados.np ?? null,
      numeroSerie: dados.numeroSerie ?? null,
      fabricante: dados.fabricante ?? null,
      modelo: dados.modelo ?? null,
      estoqueMinimo: dados.estoqueMinimo ?? null,
      valorUnitario: dados.valorUnitario ?? null,
      localizacao: dados.localizacao ?? null,
      projetoId: dados.projetoId ?? null,
      status: dados.status ?? "DISPONIVEL",
      observacao: dados.observacao ?? null,
      notaFiscal: dados.notaFiscal ?? null,
    },
    { perfil: usuario.perfil },
  );
  return Response.json(dtoDeItem(item), { status: 201 });
});
