import { Perfil, ResponseError, StatusItem } from '../api/generated';
import type {
  EventoAuditoriaResponseDto,
  ItemResponseDto,
  UsuarioLogadoDto,
  UsuarioResponseDto,
  MovimentacaoResponseDto,
  ResumoMovimentacoesResponseDto,
} from '../api/generated';

/** An item as the API returns it; override what the test cares about. */
export function makeItem(
  overrides: Partial<ItemResponseDto> = {},
): ItemResponseDto {
  return {
    id: 1,
    codigo: 'RES-10K',
    descricao: 'Resistor 10k 1/4W',
    categoriaId: 1,
    categoria: { id: 1, nome: 'Eletrônica' },
    np: null,
    numeroSerie: null,
    fabricante: null,
    modelo: null,
    unidade: 'UN',
    unidadeFracionavel: false,
    quantidade: 3,
    volume: 1,
    estoqueMinimo: null,
    valorUnitario: null,
    valorTotal: null,
    abaixoDoMinimo: false,
    localizacao: null,
    localizacaoId: null,
    projetoId: null,
    projeto: null,
    projetos: [],
    notasFiscais: [],
    status: StatusItem.Disponivel,
    observacao: null,
    notaFiscal: null,
    temImagem: false,
    imagemAtualizadaEm: null,
    imagemNome: null,
    temManual: false,
    manualNome: null,
    manualTamanho: null,
    criadoEm: new Date('2026-10-01T10:00:00Z'),
    criadoPor: 'ana',
    alteradoEm: new Date('2026-10-01T10:00:00Z'),
    alteradoPor: 'ana',
    ...overrides,
  };
}

/** The signed-in usuário (`GET /auth/me`); an administrator unless the test says otherwise. */
export function makeLogado(
  overrides: Partial<UsuarioLogadoDto> = {},
): UsuarioLogadoDto {
  return {
    id: 1,
    nome: 'Ana Souza',
    email: 'ana@empresa.com.br',
    profissao: 'Engenheira',
    perfil: Perfil.Admin,
    ...overrides,
  };
}

/** A usuário of the admin page (`GET /usuarios`). */
export function makeUsuario(
  overrides: Partial<UsuarioResponseDto> = {},
): UsuarioResponseDto {
  return {
    id: 2,
    nome: 'Bruno Lima',
    ativo: true,
    email: 'bruno@empresa.com.br',
    profissao: 'Técnico',
    perfil: Perfil.Editor,
    temAcesso: true,
    usos: { itens: 0, movimentacoes: 0 },
    ...overrides,
  };
}

/** A record of the activity log (`GET /auditoria`). */
export function makeEventoLog(
  overrides: Partial<EventoAuditoriaResponseDto> = {},
): EventoAuditoriaResponseDto {
  return {
    id: 1,
    ocorridoEm: new Date(2026, 9, 20, 14, 30, 0),
    usuarioId: 1,
    usuarioNome: 'Ana Souza',
    acao: 'CRIACAO',
    entidade: 'item',
    entidadeId: 1,
    rotulo: 'RES-10K — Resistor 10k',
    resumo: 'Item cadastrado (categoria Eletrônica, unidade UN).',
    detalhes: {},
    ...overrides,
  };
}

/** The response of a registered movement (POST entrada/saida). */
export function makeMovimentacao(
  overrides: Partial<MovimentacaoResponseDto> = {},
): MovimentacaoResponseDto {
  return {
    id: 1,
    itemId: 1,
    item: {
      id: 1,
      codigo: 'RES-10K',
      descricao: 'Resistor 10k 1/4W',
      unidade: 'UN',
      localizacao: null,
      valorUnitario: null,
    },
    valor: null,
    tipo: 'SAIDA',
    motivo: 'CONSUMO',
    quantidade: 2,
    volume: 0,
    projeto: null,
    notaFiscal: null,
    responsavel: null,
    documento: null,
    destino: null,
    observacao: null,
    localizacaoId: null,
    localizacaoDestinoId: null,
    dataMov: new Date('2026-10-14T12:00:00Z'),
    usuario: 'bruno',
    saldoAposQuantidade: 1,
    saldoAposVolume: 1,
    ...overrides,
  };
}

/** The error the generated client throws for a non-2xx HTTP response. */
export function httpError(status: number, body: Record<string, unknown>) {
  return new ResponseError(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    }),
    'Response returned an error code',
  );
}

/** A report summary as the API returns it (`GET /movimentacoes/resumo`). */
export function makeResumo(
  overrides: Partial<ResumoMovimentacoesResponseDto> = {},
): ResumoMovimentacoesResponseDto {
  return {
    agrupar: 'DIA',
    grupo: 'GERAL',
    porGrupo: [],
    lancamentos: { entradas: 0, saidas: 0 },
    totais: [],
    serie: [],
    ...overrides,
  };
}

/** A summary with data in two units, for the report tests. */
export function makeResumoComDados(): ResumoMovimentacoesResponseDto {
  return makeResumo({
    lancamentos: { entradas: 3, saidas: 2 },
    totais: [
      {
        unidade: 'MM',
        entradas: { lancamentos: 1, quantidade: 8, volume: 5 },
        saidas: { lancamentos: 0, quantidade: 0, volume: 0 },
      },
      {
        unidade: 'UN',
        entradas: { lancamentos: 2, quantidade: 150, volume: 2 },
        saidas: { lancamentos: 2, quantidade: 40, volume: 0 },
      },
    ],
    serie: [
      {
        periodo: '2026-10-12',
        unidade: 'UN',
        tipo: 'ENTRADA',
        lancamentos: 2,
        quantidade: 150,
        volume: 2,
      },
      {
        periodo: '2026-10-13',
        unidade: 'UN',
        tipo: 'SAIDA',
        lancamentos: 2,
        quantidade: 40,
        volume: 0,
      },
      {
        periodo: '2026-10-13',
        unidade: 'MM',
        tipo: 'ENTRADA',
        lancamentos: 1,
        quantidade: 8,
        volume: 5,
      },
    ],
  });
}
