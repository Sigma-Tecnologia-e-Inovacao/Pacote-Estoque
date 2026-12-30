import { depsDeMovimentacoes } from "@/lib/server/auth/dependencias";
import { rota } from "@/lib/server/auth/rota";
import { registrarNoProjeto } from "@/lib/server/casos-de-uso/movimentacoes";
import { lerCorpoJson } from "@/lib/server/http/corpo";
import { dtoDeMovimentacao } from "@/lib/server/http/dtos-movimentacao";
import { lerChaveIdempotencia } from "@/lib/server/http/idempotencia";
import { esquemaDeEntradaNoProjeto } from "@/lib/server/validacao/movimentacoes";
import { validar, validarId } from "@/lib/server/validacao/validar";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Contexto = { params: Promise<{ id: string; itemId: string }> };

/** POST /v1/projetos/{id}/itens/{itemId}/entrada: aloca do estoque principal ao projeto. */
export const POST = rota<Contexto>({}, async ({ req, usuario, contexto }) => {
  const p = await contexto.params;
  const projetoId = validarId(p.id);
  const itemId = validarId(p.itemId);
  const dados = validar(esquemaDeEntradaNoProjeto, await lerCorpoJson(req));
  const mov = await registrarNoProjeto(depsDeMovimentacoes(), "ENTRADA", {
    itemId,
    projetoId,
    motivo: "ALOCACAO",
    quantidade: dados.quantidade,
    volume: dados.volume ?? 0,
    responsavel: dados.responsavel ?? null,
    documento: dados.documento ?? null,
    destino: null,
    observacao: dados.observacao ?? null,
    usuario: usuario.nome,
    localizacaoId: dados.localizacaoId ?? null,
    chaveIdempotencia: lerChaveIdempotencia(req),
  });
  return Response.json(dtoDeMovimentacao(mov), { status: 201 });
});
