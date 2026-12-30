import { depsDeMovimentacoes } from "@/lib/server/auth/dependencias";
import { exigirPerfilParaMotivo } from "@/lib/server/auth/motivo-restrito";
import { rota } from "@/lib/server/auth/rota";
import { registrarNoProjeto } from "@/lib/server/casos-de-uso/movimentacoes";
import { lerCorpoJson } from "@/lib/server/http/corpo";
import { dtoDeMovimentacao } from "@/lib/server/http/dtos-movimentacao";
import { lerChaveIdempotencia } from "@/lib/server/http/idempotencia";
import { esquemaDeSaidaDoProjeto } from "@/lib/server/validacao/movimentacoes";
import { validar, validarId } from "@/lib/server/validacao/validar";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Contexto = { params: Promise<{ id: string; itemId: string }> };

/** POST /v1/projetos/{id}/itens/{itemId}/saida: devolve ao estoque (DEVOLUCAO_AO_ESTOQUE) ou tira do projeto de vez. */
export const POST = rota<Contexto>({}, async ({ req, usuario, contexto }) => {
  const p = await contexto.params;
  const projetoId = validarId(p.id);
  const itemId = validarId(p.itemId);
  const dados = validar(esquemaDeSaidaDoProjeto, await lerCorpoJson(req));
  exigirPerfilParaMotivo(dados.motivo, usuario.perfil);
  const mov = await registrarNoProjeto(depsDeMovimentacoes(), "SAIDA", {
    itemId,
    projetoId,
    motivo: dados.motivo,
    quantidade: dados.quantidade,
    volume: dados.volume ?? 0,
    responsavel: dados.responsavel ?? null,
    documento: null,
    destino: dados.destino ?? null,
    observacao: dados.observacao ?? null,
    usuario: usuario.nome,
    localizacaoId: dados.localizacaoId ?? null,
    chaveIdempotencia: lerChaveIdempotencia(req),
  });
  return Response.json(dtoDeMovimentacao(mov), { status: 201 });
});
