/*
   Configuration module: it exports cadastro definitions (data), whose table
   columns happen to use small JSX renderers. There is no component to hot-reload. */
import { ApiError, callApi } from '../../api/apiError';
import {
  categoriasApi,
  fabricantesApi,
  localizacoesApi,
  projetosApi,
  unidadesApi,
} from '../../api/client';
import type {
  CategoriaResponseDto,
  FabricanteResponseDto,
  LocalizacaoResponseDto,
  ProjetoResponseDto,
  UnidadeResponseDto,
} from '../../api/generated';
import { Ausente } from '../../components/Ausente';
import type { ColunaApp } from '../../lib/tabela';
import type { Usos } from '../../lib/usos';

/** What every cadastro entry has in common. */
export interface Registro {
  id: number;
  ativo: boolean;
  usos: Usos;
}

/** One choice of an `opcoes` field; `bloqueio` is the reason it cannot be picked right now. */
export interface OpcaoDeCampo {
  valor: string;
  rotulo: string;
  bloqueio?: string;
}

export interface Campo {
  nome: string;
  label: string;
  obrigatorio?: boolean;
  maxLength?: number;
  dica?: string;
  /**
   * `booleano` is a switch whose value is kept as 'true'/'false'; `opcoes` is a group of radio
   * buttons (choices from `opcoes()`). Default: text.
   */
  tipo?: 'texto' | 'booleano' | 'opcoes';
  /** Starting value of a new entry (default: empty). */
  padrao?: string;
  /** The choices of an `opcoes` field; the entry being edited, or null when creating. */
  opcoes?: (registro: Registro | null) => OpcaoDeCampo[];
}

export type Valores = Record<string, string>;

/**
 * Everything the generic management panel needs to administer one cadastro:
 * its fields and columns, and how to list, create, edit and delete it through
 * the generated client. One panel serves all the cadastros.
 */
export interface CadastroDef<T extends Registro = Registro> {
  id: 'localizacoes' | 'projetos' | 'categorias' | 'unidades' | 'fabricantes';
  titulo: string;
  /** "usuário", used in messages ("Nenhum usuário cadastrado"). */
  singular: string;
  /** Gender of the noun, for "Novo usuário" / "Nova categoria". */
  feminino?: boolean;
  campos: Campo[];
  colunas: ColunaApp<T>[];
  listar: (busca: string) => Promise<T[]>;
  criar: (valores: Valores) => Promise<T>;
  editar: (id: number, valores: Valores, ativo: boolean) => Promise<T>;
  excluir: (id: number) => Promise<void>;
  valores: (registro: T) => Valores;
  /** Text identifying an entry in messages. */
  rotulo: (registro: T) => string;
  /** When set, the field is locked while editing, with this reason. */
  campoBloqueado?: (registro: T, campo: string) => string | undefined;
  /** Hint under the form when editing. */
  dicaEdicao?: string;
  /** Maps an API error to the field that caused it. */
  erroDoCampo: (error: unknown) => Valores;
}

const texto = (valor: string | null | undefined) => valor ?? '';

const duplicado =
  (campo: string, mensagem: string, codigo: string) =>
  (error: unknown): Valores =>
    error instanceof ApiError && error.code === codigo
      ? { [campo]: mensagem }
      : {};

export const LOCALIZACOES: CadastroDef<LocalizacaoResponseDto> = {
  id: 'localizacoes',
  titulo: 'Localizações',
  singular: 'localização',
  feminino: true,
  campos: [{ nome: 'nome', label: 'Nome', obrigatorio: true, maxLength: 120 }],
  colunas: [
    {
      key: 'nome',
      header: 'Nome',
      sortable: true,
      ordem: l => l.nome,
      render: l => <span className="app-strong">{l.nome}</span>,
      exportar: { valor: l => l.nome },
    },
  ],
  listar: busca =>
    callApi(() =>
      localizacoesApi.localizacoesControllerFindAll({
        busca: busca || undefined,
      }),
    ),
  criar: v =>
    callApi(() =>
      localizacoesApi.localizacoesControllerCreate({
        createLocalizacaoDto: { nome: v.nome },
      }),
    ),
  editar: (id, v, ativo) =>
    callApi(() =>
      localizacoesApi.localizacoesControllerUpdate({
        id,
        updateLocalizacaoDto: { nome: v.nome, ativo },
      }),
    ),
  excluir: async id => {
    await callApi(() => localizacoesApi.localizacoesControllerRemove({ id }));
  },
  valores: l => ({ nome: l.nome }),
  rotulo: l => l.nome,
  dicaEdicao:
    'Ao renomear, os itens que estão nesta localização passam a usar o novo nome.',
  erroDoCampo: duplicado(
    'nome',
    'Já existe uma localização com este nome.',
    'LOCALIZACAO_DUPLICADA',
  ),
};

export const PROJETOS: CadastroDef<ProjetoResponseDto> = {
  id: 'projetos',
  titulo: 'Projetos',
  singular: 'projeto',
  campos: [
    { nome: 'codigo', label: 'Código', obrigatorio: true, maxLength: 40 },
    { nome: 'nome', label: 'Nome', obrigatorio: true, maxLength: 200 },
    {
      nome: 'responsavel',
      label: 'Responsável',
      maxLength: 120,
      dica: 'Opcional.',
    },
  ],
  colunas: [
    {
      key: 'codigo',
      header: 'Código',
      sortable: true,
      ordem: p => p.codigo,
      render: p => <span className="app-code">{p.codigo}</span>,
      exportar: { valor: p => p.codigo },
    },
    {
      key: 'nome',
      header: 'Nome',
      sortable: true,
      ordem: p => p.nome,
      exportar: { valor: p => p.nome },
    },
    {
      key: 'responsavel',
      header: 'Responsável',
      sortable: true,
      ordem: p => p.responsavel,
      render: p => p.responsavel ?? <Ausente />,
      exportar: { valor: p => p.responsavel },
    },
  ],
  listar: busca =>
    callApi(() =>
      projetosApi.projetosControllerFindAll({ busca: busca || undefined }),
    ),
  criar: v =>
    callApi(() =>
      projetosApi.projetosControllerCreate({
        createProjetoDto: {
          codigo: v.codigo,
          nome: v.nome,
          responsavel: v.responsavel.trim() || undefined,
        },
      }),
    ),
  editar: (id, v, ativo) =>
    callApi(() =>
      projetosApi.projetosControllerUpdate({
        id,
        updateProjetoDto: {
          codigo: v.codigo,
          nome: v.nome,
          // An emptied field clears the responsável.
          responsavel: v.responsavel.trim() || null,
          ativo,
        },
      }),
    ),
  excluir: async id => {
    await callApi(() => projetosApi.projetosControllerRemove({ id }));
  },
  valores: p => ({
    codigo: p.codigo,
    nome: p.nome,
    responsavel: texto(p.responsavel),
  }),
  rotulo: p => `${p.codigo} — ${p.nome}`,
  erroDoCampo: duplicado(
    'codigo',
    'Já existe um projeto com este código.',
    'PROJETO_DUPLICADO',
  ),
};

export const CATEGORIAS: CadastroDef<CategoriaResponseDto> = {
  id: 'categorias',
  titulo: 'Categorias',
  singular: 'categoria',
  feminino: true,
  campos: [
    { nome: 'nome', label: 'Nome', obrigatorio: true, maxLength: 120 },
  ],
  colunas: [
    {
      key: 'nome',
      header: 'Nome',
      sortable: true,
      ordem: c => c.nome,
      render: c => <span className="app-strong">{c.nome}</span>,
      exportar: { valor: c => c.nome },
    },
  ],
  listar: busca =>
    callApi(() =>
      categoriasApi.categoriasControllerFindAll({ busca: busca || undefined }),
    ),
  criar: v =>
    callApi(() =>
      categoriasApi.categoriasControllerCreate({
        createCategoriaDto: { nome: v.nome },
      }),
    ),
  editar: (id, v, ativo) =>
    callApi(() =>
      categoriasApi.categoriasControllerUpdate({
        id,
        updateCategoriaDto: { nome: v.nome, ativo },
      }),
    ),
  excluir: async id => {
    await callApi(() => categoriasApi.categoriasControllerRemove({ id }));
  },
  valores: c => ({ nome: c.nome }),
  rotulo: c => c.nome,
  erroDoCampo: duplicado(
    'nome',
    'Já existe uma categoria com este nome.',
    'CATEGORIA_DUPLICADA',
  ),
};

export const UNIDADES: CadastroDef<UnidadeResponseDto> = {
  id: 'unidades',
  titulo: 'Unidades',
  singular: 'unidade',
  feminino: true,
  campos: [
    { nome: 'nome', label: 'Nome', obrigatorio: true, maxLength: 20 },
    {
      nome: 'fracionavel',
      label: 'Permite quantidade fracionada',
      tipo: 'booleano',
      dica: 'Marque para medidas como M, KG e L (até 3 casas decimais). Sem marcar, só números inteiros (UN, PC, CX).',
    },
  ],
  colunas: [
    {
      key: 'nome',
      header: 'Nome',
      sortable: true,
      ordem: registro => registro.nome,
      render: registro => <span className="app-strong">{registro.nome}</span>,
      exportar: { valor: registro => registro.nome },
    },
    {
      key: 'fracionavel',
      header: 'Quantidade',
      sortable: true,
      ordem: registro => (registro.fracionavel ? 1 : 0),
      render: registro =>
        registro.fracionavel ? 'Fracionada (até 3 casas)' : 'Inteira',
      exportar: {
        valor: registro => (registro.fracionavel ? 'Fracionada' : 'Inteira'),
      },
    },
  ],
  listar: busca =>
    callApi(() =>
      unidadesApi.unidadesControllerFindAll({
        busca: busca || undefined,
      }),
    ),
  criar: v =>
    callApi(() =>
      unidadesApi.unidadesControllerCreate({
        createUnidadeDto: {
          nome: v.nome,
          fracionavel: v.fracionavel === 'true',
        },
      }),
    ),
  editar: (id, v, ativo) =>
    callApi(() =>
      unidadesApi.unidadesControllerUpdate({
        id,
        updateUnidadeDto: {
          nome: v.nome,
          ativo,
          fracionavel: v.fracionavel === 'true',
        },
      }),
    ),
  excluir: async id => {
    await callApi(() => unidadesApi.unidadesControllerRemove({ id }));
  },
  valores: registro => ({
    nome: registro.nome,
    fracionavel: String(registro.fracionavel),
  }),
  rotulo: registro => registro.nome,
  dicaEdicao:
    'Ao renomear, os itens que usam esta unidade passam a usar o novo nome.',
  erroDoCampo: (error: unknown): Valores => {
    if (error instanceof ApiError && error.code === 'UNIDADE_DUPLICADA') {
      return { nome: 'Já existe uma unidade com este nome.' };
    }
    if (
      error instanceof ApiError &&
      error.code === 'UNIDADE_COM_QUANTIDADE_FRACIONADA'
    ) {
      return {
        fracionavel:
          'Há itens nesta unidade com saldo ou movimentação fracionada: ela não pode voltar a aceitar só números inteiros.',
      };
    }
    return {};
  },
};

export const FABRICANTES: CadastroDef<FabricanteResponseDto> = {
  id: 'fabricantes',
  titulo: 'Fornecedores',
  singular: 'fornecedor',
  campos: [{ nome: 'nome', label: 'Nome', obrigatorio: true, maxLength: 120 }],
  colunas: [
    {
      key: 'nome',
      header: 'Nome',
      sortable: true,
      ordem: registro => registro.nome,
      render: registro => <span className="app-strong">{registro.nome}</span>,
      exportar: { valor: registro => registro.nome },
    },
  ],
  listar: busca =>
    callApi(() =>
      fabricantesApi.fabricantesControllerFindAll({
        busca: busca || undefined,
      }),
    ),
  criar: v =>
    callApi(() =>
      fabricantesApi.fabricantesControllerCreate({
        createFabricanteDto: { nome: v.nome },
      }),
    ),
  editar: (id, v, ativo) =>
    callApi(() =>
      fabricantesApi.fabricantesControllerUpdate({
        id,
        updateFabricanteDto: { nome: v.nome, ativo },
      }),
    ),
  excluir: async id => {
    await callApi(() => fabricantesApi.fabricantesControllerRemove({ id }));
  },
  valores: registro => ({ nome: registro.nome }),
  rotulo: registro => registro.nome,
  dicaEdicao:
    'Ao renomear, os itens deste fornecedor passam a usar o novo nome.',
  erroDoCampo: duplicado(
    'nome',
    'Já existe um fornecedor com este nome.',
    'FABRICANTE_DUPLICADO',
  ),
};

export const CADASTROS = [
  LOCALIZACOES,
  PROJETOS,
  CATEGORIAS,
  UNIDADES,
  FABRICANTES,
] as unknown as CadastroDef[];
