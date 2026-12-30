import { depsDeMovimentacoes } from "@/lib/server/auth/dependencias";
import { exigirPerfilParaMotivo } from "@/lib/server/auth/motivo-restrito";
import { rota } from "@/lib/server/auth/rota";
import { registrarEntrada } from "@/lib/server/casos-de-uso/movimentacoes";
import { lerCorpoJson } from "@/lib/server/http/corpo";
import { dtoDeMovimentacao } from "@/lib/server/http/dtos-movimentacao";
import { lerChaveIdempotencia } from "@/lib/server/http/idempotencia";
import { esquemaDeEntrada } from "@/lib/server/validacao/movimentacoes";
import { validar } from "@/lib/server/validacao/validar";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /v1/movimentacoes/entrada: soma no saldo do item (com projeto, ALOCA do estoque principal).
 * `Idempotency-Key` (UUID) torna o envio repetível sem duplicar.
 */
export const POST = rota({}, async ({ req, usuario }) => {
  const dados = validar(esquemaDeEntrada, await lerCorpoJson(req));
  exigirPerfilParaMotivo(dados.motivo, usuario.perfil);
  const chave = lerChaveIdempotencia(req);
  const mov = await registrarEntrada(depsDeMovimentacoes(), {
    itemId: dados.itemId,
    motivo: dados.motivo,
    quantidade: dados.quantidade,
    volume: dados.volume ?? 0,
    projetoId: dados.projetoId ?? null,
    responsavel: dados.responsavel ?? null,
    documento: dados.documento ?? null,
    destino: null,
    observacao: dados.observacao ?? null,
    // `usuario` do corpo é ignorado: o autor é quem está logado.
    usuario: usuario.nome,
    localizacaoId: dados.localizacaoId ?? null,
    chaveIdempotencia: chave,
  });
  return Response.json(dtoDeMovimentacao(mov), { status: 201 });
});
