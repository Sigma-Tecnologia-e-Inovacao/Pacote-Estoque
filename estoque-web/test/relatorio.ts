import type { SaldoItemResponseDto } from '../api/generated';

/** A balance row (`GET /itens/saldos`) with sensible defaults; override what the test cares about. */
export const saldo = (
  over: Partial<SaldoItemResponseDto>,
): SaldoItemResponseDto => ({
  id: 1,
  codigo: 'A-1',
  descricao: 'Produto A',
  categoria: { id: 1, nome: 'Sensores' },
  unidade: 'UN',
  quantidade: 10,
  estoqueMinimo: null,
  abaixoDoMinimo: false,
  valorUnitario: null,
  valorTotal: null,
  ...over,
});

/**
 * 10 products: two ran out (one of them in KG, with a minimum), one below its
 * minimum and seven normal. In the order of the table: ZER-001, ZER-KG,
 * ABX-001, NOR-001 … NOR-007.
 */
export const ESTOQUE = [
  saldo({
    id: 1,
    codigo: 'ZER-001',
    descricao: 'Sensor zerado',
    quantidade: 0,
  }),
  saldo({
    id: 2,
    codigo: 'ZER-KG',
    descricao: 'Fio zerado',
    unidade: 'KG',
    quantidade: 0,
    estoqueMinimo: 5,
    abaixoDoMinimo: true,
  }),
  saldo({
    id: 3,
    codigo: 'ABX-001',
    descricao: 'Cilindro',
    quantidade: 2,
    estoqueMinimo: 10,
    abaixoDoMinimo: true,
  }),
  saldo({ id: 4, codigo: 'NOR-001', descricao: 'Normal 1', quantidade: 5 }),
  saldo({ id: 5, codigo: 'NOR-002', descricao: 'Normal 2', quantidade: 8 }),
  saldo({
    id: 6,
    codigo: 'NOR-003',
    descricao: 'Normal 3',
    quantidade: 12,
    estoqueMinimo: 3,
  }),
  saldo({ id: 7, codigo: 'NOR-004', descricao: 'Normal 4', quantidade: 20 }),
  saldo({ id: 8, codigo: 'NOR-005', descricao: 'Normal 5', quantidade: 30 }),
  saldo({ id: 9, codigo: 'NOR-006', descricao: 'Normal 6', quantidade: 45 }),
  saldo({ id: 10, codigo: 'NOR-007', descricao: 'Normal 7', quantidade: 60 }),
];

export const CATEGORIAS = [
  {
    id: 1,
    nome: 'Sensores',
    ativo: true,
    usos: { itens: 1, movimentacoes: 0 },
  },
];

export const PROJETOS = [
  {
    id: 1,
    codigo: 'INOV067',
    nome: 'Linha 2',
    responsavel: null,
    ativo: true,
  },
];

export const LOCALIZACOES = [{ id: 1, nome: 'Gaveta 3', ativo: true }];

export const PAGINA_VAZIA = {
  items: [],
  meta: { page: 1, pageSize: 50, totalItems: 0, totalPages: 0 },
};
