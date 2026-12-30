import type { Usos } from "./usos";

/**
 * Definição de um cadastro de apoio "simples" (id + nome + ativo): fabricante, localização e
 * unidade. Os três têm as mesmas regras na develop, e só diferem em tabela, tamanho do nome,
 * mensagens e em um detalhe (unidade tem `fracionavel`). Os três guardam o NOME como texto nos
 * itens, então renomear também renomeia lá. Categoria (slug, uso, equipamentos do catálogo) e
 * projeto (código, responsável) têm módulo próprio.
 */
export type TipoDeCadastro = "fabricante" | "localizacao" | "unidade";

export interface DefinicaoDeCadastro {
  tipo: TipoDeCadastro;
  /** Rótulo nas frases do log e das mensagens ("Categoria cadastrada"). */
  rotulo: string;
  /** "O fornecedor", "A unidade": começa a frase de EM_USO. */
  rotuloComArtigo: string;
  /** Para a mensagem 404: `Unidade "7" não encontrada.` */
  naoEncontrada: (id: number) => string;
  tabela: string;
  colunaId: string;
  nomeMax: number;
  /** Os itens guardam o NOME como texto nesta coluna de LAB_EST_ITEM. */
  colunaDoItem: "FABRICANTE" | "LOCALIZACAO" | "UNIDADE";
  duplicada: { error: string; message: string; constraint: string };
  /** Só a unidade. */
  temFracionavel: boolean;
}

export const CADASTROS: Record<TipoDeCadastro, DefinicaoDeCadastro> = {
  fabricante: {
    tipo: "fabricante",
    rotulo: "Fornecedor",
    rotuloComArtigo: "O fornecedor",
    naoEncontrada: (id) => `Fornecedor "${id}" não encontrado.`,
    tabela: "LAB_EST_FABRICANTE",
    colunaId: "FABRICANTE_ID",
    nomeMax: 120,
    colunaDoItem: "FABRICANTE",
    duplicada: { error: "FABRICANTE_DUPLICADO", message: "Já existe um fornecedor com este nome.", constraint: "UK_FAB_NOME_LOWER" },
    temFracionavel: false,
  },
  localizacao: {
    tipo: "localizacao",
    rotulo: "Localização",
    rotuloComArtigo: "A localização",
    naoEncontrada: (id) => `Localização "${id}" não encontrada.`,
    tabela: "LAB_EST_LOCALIZACAO",
    colunaId: "LOCALIZACAO_ID",
    nomeMax: 120,
    colunaDoItem: "LOCALIZACAO",
    duplicada: { error: "LOCALIZACAO_DUPLICADA", message: "Já existe uma localização com este nome.", constraint: "UK_LOC_NOME_LOWER" },
    temFracionavel: false,
  },
  unidade: {
    tipo: "unidade",
    rotulo: "Unidade",
    rotuloComArtigo: "A unidade",
    naoEncontrada: (id) => `Unidade "${id}" não encontrada.`,
    tabela: "LAB_EST_UNIDADE",
    colunaId: "UNIDADE_ID",
    nomeMax: 20,
    colunaDoItem: "UNIDADE",
    duplicada: { error: "UNIDADE_DUPLICADA", message: "Já existe uma unidade com este nome.", constraint: "UK_UNI_NOME_LOWER" },
    temFracionavel: true,
  },
};

/** Um registro de fabricante, localização ou unidade. */
export interface Cadastro {
  id: number;
  nome: string;
  ativo: boolean;
  /** Itens (e, no projeto, movimentações) que usam este cadastro. */
  usos: Usos;
  /** Só a unidade: aceita quantidade fracionada (até 3 casas). */
  fracionavel?: boolean;
}

export function nomeValido(nome: string, rotulo: string): string {
  const aparado = nome?.trim();
  if (!aparado) throw new Error(`${rotulo}: o nome não pode ser vazio.`);
  return aparado;
}

/** Projeto: código, nome e responsável (texto livre, opcional). */
export interface Projeto {
  id: number;
  codigo: string;
  nome: string;
  responsavel: string | null;
  ativo: boolean;
  usos: Usos;
}

export function textoObrigatorio(valor: string, campo: string): string {
  const aparado = valor?.trim();
  if (!aparado) throw new Error(`Projeto: ${campo} não pode ser vazio.`);
  return aparado;
}
