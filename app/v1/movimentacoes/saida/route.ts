import { depsDeMovimentacoes } from "@/lib/server/auth/dependencias";
import { exigirPerfilParaMotivo } from "@/lib/server/auth/motivo-restrito";
import { rota } from "@/lib/server/auth/rota";
import { registrarSaida } from "@/lib/server/casos-de-uso/movimentacoes";
import { lerCorpoJson } from "@/lib/server/http/corpo";
import { dtoDeMovimentacao } from "@/lib/server/http/dtos-movimentacao";
import { lerChaveIdempotencia } from "@/lib/server/http/idempotencia";
import { esquemaDeSaida } from "@/lib/server/validacao/movimentacoes";
import { validar } from "@/lib/server/validacao/validar";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /v1/movimentacoes/saida: subtrai do saldo (409 se faltar estoque). `Idempotency-Key` (UUID) torna o envio repetível. */
export const POST = rota({}, async ({ req, usuario }) => {
  const dados = validar(esquemaDeSaida, await lerCorpoJson(req));
  exigirPerfilParaMotivo(dados.motivo, usuario.perfil);
  const chave = lerChaveIdempotencia(req);
  const mov = await registrarSaida(depsDeMovimentacoes(), {
    itemId: dados.itemId,
    motivo: dados.motivo,
    quantidade: dados.quantidade,
    volume: dados.volume ?? 0,
    projetoId: dados.projetoId ?? null,
    responsavel: dados.responsavel ?? null,
    documento: dados.documento ?? null,
    destino: dados.destino ?? null,
    observacao: dados.observacao ?? null,
    usuario: usuario.nome,
    localizacaoId: dados.localizacaoId ?? null,
    chaveIdempotencia: chave,
  });
  return Response.json(dtoDeMovimentacao(mov), { status: 201 });
});
