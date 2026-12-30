/**
 * Item do estoque (porte de `item.entity.ts`). `quantidade` e `volume` são o saldo: este módulo
 * só os LÊ; eles mudam exclusivamente por uma movimentação (ADR 0002). Os dados da ficha do
 * catálogo moram nas colunas do próprio item (ADR 0024: não há tabela de extensão).
 */
export const STATUS_ITEM = ["DISPONIVEL", "EM_USO", "MANUTENCAO", "BAIXADO"] as const;
export type StatusItem = (typeof STATUS_ITEM)[number];

export interface CategoriaResumo {
  id: number;
  nome: string;
}

export interface ProjetoResumo {
  id: number;
  codigo: string;
  nome: string;
}

/** A ficha guardada no item, também enquanto ele está fora do catálogo (volta preenchida ao marcar de novo). */
export interface CatalogoResumo {
  slug: string;
  /** Visível nas páginas públicas (CATALOGO_ATIVO). */
  ativo: boolean;
  descricaoCurta: string | null;
  descricaoCompleta: string | null;
  anoLancamento: number | null;
  destaque: boolean;
  ordemDestaque: number;
  modelo3dNome: string | null;
}

/** Uma NF-e importada (XML) que deu entrada neste item: de qual emitente, e quando a entrada foi gravada. */
export interface NotaFiscalDoItem {
  id: number;
  numero: string;
  serie: string;
  chave: string;
  emitenteCnpj: string;
  emitenteNome: string;
  /** A primeira movimentação desta nota neste item (a mesma nota nunca entra duas vezes: uma linha por nota). */
  vinculadaEm: Date;
}

/** Um emitente de NF-e importada (o "fornecedor" do filtro da lista de itens). */
export interface FornecedorDaNota {
  cnpj: string;
  nome: string;
}

export interface Item {
  id: number;
  codigo: string;
  descricao: string;
  categoria: CategoriaResumo;
  np: string | null;
  numeroSerie: string | null;
  fabricante: string | null;
  modelo: string | null;
  unidade: string;
  /** A unidade do item aceita quantidade fracionada (até 3 casas). */
  unidadeFracionavel: boolean;
  quantidade: number;
  volume: number;
  estoqueMinimo: number | null;
  /** Preço de UMA unidade, em reais; null quando nunca foi informado. */
  valorUnitario: number | null;
  /** Texto de exibição do local: o caminho do endereço ("A > B > C"), mantido pelo servidor; nulo no Sem endereço. */
  localizacao: string | null;
  /** O local do item (o endereço, quando não é o de sistema Sem endereço). */
  localizacaoId: number | null;
  /** O projeto da coluna antiga PROJETO_ID. */
  projeto: ProjetoResumo | null;
  /** Todos os projetos do item (a coluna antiga e os vínculos de LAB_EST_ITEM_PROJETO), por código. */
  projetos: ProjetoResumo[];
  /** NF-e importadas ligadas ao item pelo histórico, por CNPJ do emitente e, dentro dele, da mais recente para a mais antiga. */
  notasFiscais: NotaFiscalDoItem[];
  /** No catálogo: marcado NO_CATALOGO. Fora dele, `catalogo` ainda guarda a ficha para quando voltar. */
  noCatalogo: boolean;
  catalogo: CatalogoResumo | null;
  status: StatusItem;
  observacao: string | null;
  /** Nota fiscal de entrada do item (texto livre, opcional). */
  notaFiscal: string | null;
  /** Nomes seguros guardados em disco, nunca o original (ver a etapa 5.1). */
  imagemArquivo: string | null;
  imagemNome: string | null;
  imagemAtualizadaEm: Date | null;
  manualArquivo: string | null;
  manualNome: string | null;
  manualTamanho: number | null;
  manualAtualizadoEm: Date | null;
  criadoEm: Date;
  criadoPor: string;
  alteradoEm: Date;
  alteradoPor: string;
}

/** Preço unitário × quantidade em reais, ao centavo; null sem preço unitário. Centavos inteiros evitam erro de ponto flutuante. */
export function valorTotalDe(valorUnitario: number | null, quantidade: number): number | null {
  if (valorUnitario === null) return null;
  return Math.round(Math.round(valorUnitario * 100) * quantidade) / 100;
}

/** Derivado, nunca gravado: saldo estritamente abaixo do mínimo configurado. */
export const abaixoDoMinimo = (item: Pick<Item, "estoqueMinimo" | "quantidade">): boolean =>
  item.estoqueMinimo !== null && item.quantidade < item.estoqueMinimo;

/** Mesma normalização do cadastro de unidades: aparado e em minúsculas. */
export const normalizarUnidade = (nome: string): string => nome.trim().toLowerCase();

/** Tamanhos das colunas de LAB_EST_ITEM que a ficha usa. */
export const TAMANHOS_DO_ITEM = {
  descricaoCurta: 500,
  slug: 160,
  ordemDestaqueMaxima: 99999,
} as const;
