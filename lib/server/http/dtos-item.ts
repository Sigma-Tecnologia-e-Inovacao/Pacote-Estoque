import type { PreviaExclusao } from "@/lib/server/auditoria/item";
import { type Item, abaixoDoMinimo, valorTotalDe } from "@/lib/server/dominio/item";
import type { ItemDoProjeto } from "@/lib/server/repositorios/itens";

/** ItemResponseDto da mesclagem anterior: o item com a ficha do catálogo e os derivados (valor total, abaixo do mínimo). */
export const dtoDeItem = (item: Item) => ({
  id: item.id,
  codigo: item.codigo,
  descricao: item.descricao,
  categoriaId: item.categoria.id,
  categoria: { id: item.categoria.id, nome: item.categoria.nome },
  np: item.np,
  numeroSerie: item.numeroSerie,
  fabricante: item.fabricante,
  modelo: item.modelo,
  unidade: item.unidade,
  unidadeFracionavel: item.unidadeFracionavel,
  quantidade: item.quantidade,
  volume: item.volume,
  estoqueMinimo: item.estoqueMinimo,
  valorUnitario: item.valorUnitario,
  valorTotal: valorTotalDe(item.valorUnitario, item.quantidade),
  abaixoDoMinimo: abaixoDoMinimo(item),
  localizacao: item.localizacao,
  localizacaoId: item.localizacaoId,
  projetoId: item.projeto?.id ?? null,
  projeto: item.projeto ? { id: item.projeto.id, codigo: item.projeto.codigo, nome: item.projeto.nome } : null,
  projetos: item.projetos.map((p) => ({ id: p.id, codigo: p.codigo, nome: p.nome })),
  notasFiscais: item.notasFiscais.map((n) => ({
    id: n.id,
    numero: n.numero,
    serie: n.serie,
    chave: n.chave,
    emitenteCnpj: n.emitenteCnpj,
    emitenteNome: n.emitenteNome,
    vinculadaEm: n.vinculadaEm,
  })),
  catalogo: item.catalogo ? { ...item.catalogo } : null,
  noCatalogo: item.noCatalogo,
  status: item.status,
  observacao: item.observacao,
  notaFiscal: item.notaFiscal,
  temImagem: item.imagemArquivo !== null,
  imagemAtualizadaEm: item.imagemAtualizadaEm,
  imagemNome: item.imagemNome,
  temManual: item.manualArquivo !== null,
  manualNome: item.manualNome,
  manualTamanho: item.manualTamanho,
  criadoEm: item.criadoEm,
  criadoPor: item.criadoPor,
  alteradoEm: item.alteradoEm,
  alteradoPor: item.alteradoPor,
});

/** SaldoItemResponseDto: só o que os gráficos de estoque precisam. */
export const dtoDeSaldo = (item: Item) => ({
  id: item.id,
  codigo: item.codigo,
  descricao: item.descricao,
  categoria: { id: item.categoria.id, nome: item.categoria.nome },
  unidade: item.unidade,
  quantidade: item.quantidade,
  estoqueMinimo: item.estoqueMinimo,
  abaixoDoMinimo: abaixoDoMinimo(item),
  valorUnitario: item.valorUnitario,
  valorTotal: valorTotalDe(item.valorUnitario, item.quantidade),
  catalogo: item.catalogo ? { ...item.catalogo } : null,
});

/** PreviaExclusaoResponseDto: o que a exclusão apagaria e se algo a bloqueia. */
export const dtoDaPrevia = (p: PreviaExclusao) => ({
  codigo: p.codigo,
  descricao: p.descricao,
  saldo: p.saldo,
  unidade: p.unidade,
  volume: p.volume,
  movimentacoes: p.movimentacoes,
  projetos: p.projetos,
  temImagem: p.imagemArquivo !== null,
  temManual: p.manualArquivo !== null,
  bloqueado: p.projetos.some((projeto) => projeto.bloqueia),
});

/** ItemDoProjetoResponseDto: o item com a quantidade dele NESTE projeto (derivada das movimentações). */
export const dtoDeItemDoProjeto = ({ item, quantidadeNoProjeto }: ItemDoProjeto) => ({
  item: dtoDeItem(item),
  quantidadeNoProjeto,
  valorTotalNoProjeto: valorTotalDe(item.valorUnitario, quantidadeNoProjeto),
});
