import type { NovoEventoAuditoria } from "@/lib/server/auditoria/evento";
import { clob } from "@/lib/server/db/consulta";
import { comTransacao, saidaNumero, type Sessao } from "@/lib/server/db/transacao";
import { planejarTransferencia } from "@/lib/server/dominio/endereco";
import { type Movimentacao, volumeDaMovimentacao } from "@/lib/server/dominio/movimentacao";
import { normalizarUnidade } from "@/lib/server/dominio/item";
import { ehFracionada } from "@/lib/server/dominio/quantidade";
import { TransferenciaRecusadaError, chaveDaLinha } from "@/lib/server/dominio/transferencia";
import { type AtorDoEvento, inserirEventoAuditoria } from "./auditoria";
import { aplicarNoEndereco, caminhosDosLocais, localDoEnderecoAceitaSaldo, recalcularTextoDoItem, travarEnderecosDoItem } from "./item-enderecos";
import { SQL_MOVIMENTACAO, lerMovimentacaoPorChave, lerMovimentacaoPorId } from "./movimentacoes";

/**
 * Transferência de saldo entre endereços (etapa 3 do endereçamento). Muda só as linhas de endereço dos itens: o saldo
 * do item não se mexe (a movimentação `TRANSFERENCIA` tem efeito 0 no estoque). Tudo numa transação: se um item não
 * puder, nenhum se move. Ordem de travas contra deadlock: ITEM por id crescente, depois as linhas de endereço.
 */

export interface NovaTransferencia {
  itens: Array<{ itemId: number; quantidade: number; volume: number }>;
  origemId: number;
  destinoId: number;
  observacao: string | null;
  usuario: string;
  /** `Idempotency-Key` do pedido; a de cada linha deriva dela e do item (`chaveDaLinha`). */
  chaveIdempotencia: string | null;
}

export interface AuditoriaDaTransferencia {
  ator: AtorDoEvento;
  evento: (movimentacao: Movimentacao, locais: { origem: string; destino: string }) => NovoEventoAuditoria;
}

interface ItemTravado {
  item_id: number;
  status: string;
  np: string | null;
  unidade: string;
}

/** A transferência já gravada é a MESMA que o pedido descreve? Senão a chave pertence a outro lançamento. */
const mesmaTransferencia = (m: Movimentacao, nova: NovaTransferencia, pedido: NovaTransferencia["itens"][number]): boolean =>
  m.tipo === "TRANSFERENCIA" &&
  m.item.id === pedido.itemId &&
  m.quantidade === pedido.quantidade &&
  m.localizacaoId === nova.origemId &&
  m.localizacaoDestinoId === nova.destinoId;

export async function transferirNa(sessao: Sessao, nova: NovaTransferencia, auditoria?: AuditoriaDaTransferencia): Promise<Movimentacao[]> {
  const ids = nova.itens.map((i) => i.itemId);
  if (new Set(ids).size !== ids.length) {
    throw new TransferenciaRecusadaError("ITEM_REPETIDO", "Um item aparece mais de uma vez na transferência: junte as quantidades numa linha só.");
  }
  if (nova.origemId === nova.destinoId) {
    throw new TransferenciaRecusadaError("MESMO_ENDERECO", "A origem e o destino são o mesmo endereço.");
  }
  if (!(await localDoEnderecoAceitaSaldo(sessao, nova.destinoId))) {
    throw new TransferenciaRecusadaError("DESTINO_INVALIDO", "O destino não existe ou não pode receber saldo (inativo ou com locais dentro dele).");
  }

  // Primeira passada: trava os itens em ordem crescente e vê se a chave já foi usada (um pedido repetido).
  const ordenados = [...nova.itens].sort((a, b) => a.itemId - b.itemId);
  const travados = new Map<number, ItemTravado>();
  const previas: Movimentacao[] = [];
  for (const pedido of ordenados) {
    const [item] = await sessao.consultar<ItemTravado>(SQL_MOVIMENTACAO.travarItem, { itemId: pedido.itemId });
    if (!item) throw new TransferenciaRecusadaError("ITEM_INEXISTENTE", `Item "${pedido.itemId}" não encontrado.`, { itemId: pedido.itemId });
    travados.set(pedido.itemId, item);
    if (nova.chaveIdempotencia) {
      const previa = await lerMovimentacaoPorChave(sessao, nova.usuario, chaveDaLinha(nova.chaveIdempotencia, pedido.itemId));
      if (previa) {
        if (!mesmaTransferencia(previa, nova, pedido)) throw chaveReutilizada();
        previas.push(previa);
      }
    }
  }
  if (previas.length === ordenados.length && previas.length > 0) return previas;
  if (previas.length > 0) throw chaveReutilizada();

  // Segunda passada: valida e grava, item a item.
  const caminhos = await caminhosDosLocais(sessao, [nova.origemId, nova.destinoId]);
  const locais = { origem: caminhos.get(nova.origemId) ?? String(nova.origemId), destino: caminhos.get(nova.destinoId) ?? String(nova.destinoId) };
  const gravadas: Movimentacao[] = [];
  for (const pedido of ordenados) {
    const item = travados.get(pedido.itemId) as ItemTravado;
    if (item.status === "BAIXADO") {
      throw new TransferenciaRecusadaError("ITEM_BAIXADO", "O item está baixado e não pode ser movimentado.", { itemId: pedido.itemId });
    }
    const [{ fracionavel }] = await sessao.consultar<{ fracionavel: number }>(SQL_MOVIMENTACAO.fracionavel, { unidade: normalizarUnidade(item.unidade) });
    if (fracionavel !== 1 && ehFracionada(pedido.quantidade)) {
      throw new TransferenciaRecusadaError("QUANTIDADE_FRACIONADA_NAO_PERMITIDA", `A unidade "${item.unidade}" não aceita quantidade fracionada.`, { itemId: pedido.itemId, unidade: item.unidade });
    }

    const linhas = await travarEnderecosDoItem(sessao, pedido.itemId);
    const naOrigem = linhas.find((l) => l.localizacaoId === nova.origemId) ?? null;
    // Sem volume informado leva a parte proporcional do volume que a ORIGEM tem (como a saída).
    const volume = pedido.volume > 0 ? pedido.volume : volumeDaMovimentacao({ quantidade: naOrigem?.quantidade ?? 0, volume: naOrigem?.volume ?? 0 }, { tipo: "SAIDA", quantidade: pedido.quantidade, volume: 0 });
    const plano = planejarTransferencia(linhas, { origemId: nova.origemId, destinoId: nova.destinoId, quantidade: pedido.quantidade, volume, possuiNp: item.np !== null });
    if (!plano.ok) {
      if (plano.motivo === "ORIGEM_SEM_SALDO") {
        throw new TransferenciaRecusadaError("ORIGEM_SEM_SALDO", `A origem não tem saldo suficiente: disponível ${plano.quantidadeNaOrigem} ${item.unidade}.`, {
          itemId: pedido.itemId,
          saldoNaOrigemQuantidade: plano.quantidadeNaOrigem,
          saldoNaOrigemVolume: plano.volumeNaOrigem,
          quantidadeSolicitada: pedido.quantidade,
        });
      }
      if (plano.motivo === "NP_INDIVISIVEL") {
        throw new TransferenciaRecusadaError("NP_INDIVISIVEL", "Item com patrimônio (NP) é unidade única: só se transfere inteiro.", { itemId: pedido.itemId });
      }
      throw new TransferenciaRecusadaError("MESMO_ENDERECO", "A origem e o destino são o mesmo endereço.");
    }

    const { saidas } = await sessao.executar(SQL_MOVIMENTACAO.inserir, {
      itemId: pedido.itemId,
      tipo: "TRANSFERENCIA",
      motivo: "TRANSFERENCIA",
      quantidade: pedido.quantidade,
      volume,
      projetoId: null,
      responsavel: nova.usuario,
      documento: null,
      destino: null,
      observacao: clob(nova.observacao),
      usuario: nova.usuario,
      deProjeto: false,
      notaFiscalId: null,
      chave: nova.chaveIdempotencia ? chaveDaLinha(nova.chaveIdempotencia, pedido.itemId) : null,
      localizacaoId: nova.origemId,
      localizacaoDestinoId: nova.destinoId,
      novoId: saidaNumero(),
    });
    await aplicarNoEndereco(sessao, { itemId: pedido.itemId, localizacaoId: nova.origemId, deltaQuantidade: -pedido.quantidade, deltaVolume: -volume });
    await aplicarNoEndereco(sessao, { itemId: pedido.itemId, localizacaoId: nova.destinoId, deltaQuantidade: pedido.quantidade, deltaVolume: volume });
    await recalcularTextoDoItem(sessao, pedido.itemId);

    const registrada = await lerMovimentacaoPorId(sessao, Number(saidas.novoId));
    if (auditoria) await inserirEventoAuditoria(auditoria.ator, auditoria.evento(registrada, locais), sessao);
    gravadas.push(registrada);
  }
  return gravadas;
}

const chaveReutilizada = () =>
  new TransferenciaRecusadaError("CHAVE_IDEMPOTENCIA_REUTILIZADA", "Esta chave de idempotência já foi usada por outro lançamento. Gere uma chave nova para um lançamento diferente.");

export interface RepositorioDeTransferencias {
  transferir(nova: NovaTransferencia, auditoria?: AuditoriaDaTransferencia): Promise<Movimentacao[]>;
}

export const repositorioDeTransferencias: RepositorioDeTransferencias = {
  transferir: (nova, auditoria) => comTransacao((sessao) => transferirNa(sessao, nova, auditoria)),
};
