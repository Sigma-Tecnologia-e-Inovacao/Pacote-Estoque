import { type Movimentacao, valorDaMovimentacao } from "@/lib/server/dominio/movimentacao";
import type { ResumoMovimentacoes } from "@/lib/server/dominio/resumo";
import type { Page } from "@/lib/server/paginacao/pagina";

/** MovimentacaoResponseDto da develop. */
export const dtoDeMovimentacao = (m: Movimentacao) => ({
  id: m.id,
  itemId: m.item.id,
  item: { id: m.item.id, codigo: m.item.codigo, descricao: m.item.descricao, unidade: m.item.unidade, localizacao: m.item.localizacao, valorUnitario: m.item.valorUnitario },
  tipo: m.tipo,
  motivo: m.motivo,
  quantidade: m.quantidade,
  volume: m.volume,
  valor: valorDaMovimentacao(m),
  projeto: m.projeto ? { id: m.projeto.id, codigo: m.projeto.codigo, nome: m.projeto.nome } : null,
  notaFiscal: m.notaFiscal ? { id: m.notaFiscal.id, numero: m.notaFiscal.numero, serie: m.notaFiscal.serie } : null,
  responsavel: m.responsavel,
  documento: m.documento,
  destino: m.destino,
  observacao: m.observacao,
  localizacaoId: m.localizacaoId,
  localizacaoDestinoId: m.localizacaoDestinoId,
  dataMov: m.dataMov,
  usuario: m.usuario,
  saldoAposQuantidade: m.saldoAposQuantidade,
  saldoAposVolume: m.saldoAposVolume,
});

export const dtoDaListaDeMovimentacoes = (p: Page<Movimentacao>) => ({ items: p.items.map(dtoDeMovimentacao), meta: p.meta });

/** O resumo já sai no formato do DTO (é um objeto simples). */
export const dtoDoResumo = (r: ResumoMovimentacoes) => ({
  agrupar: r.agrupar,
  grupo: r.grupo,
  porGrupo: r.porGrupo,
  lancamentos: r.lancamentos,
  totais: r.totais,
  serie: r.serie,
});
