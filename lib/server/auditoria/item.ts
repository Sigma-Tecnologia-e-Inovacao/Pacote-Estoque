import { type NovoEventoAuditoria, mudancasDeCampos, resumoDeMudancas } from "./evento";
import type { Item } from "@/lib/server/dominio/item";

/** O que a exclusão de um item apagaria, e se algo a bloqueia (porte de `PreviaExclusao`). */
export interface ProjetoVinculado {
  id: number;
  codigo: string;
  nome: string;
  ativo: boolean;
  bloqueia: boolean;
}

export interface PreviaExclusao {
  id: number;
  codigo: string;
  descricao: string;
  saldo: number;
  unidade: string;
  volume: number;
  movimentacoes: number;
  projetos: ProjetoVinculado[];
  imagemArquivo: string | null;
  manualArquivo: string | null;
}

export type TipoArquivo = "imagem" | "manual";

/** Como um item aparece no log: `RES-10K — Resistor 10k`. */
export const rotuloDoItem = (item: { codigo: string; descricao: string }): string => `${item.codigo} — ${item.descricao}`;

/** Os campos de cadastro do item que o log compara, com seus rótulos. */
const CAMPOS_ITEM: Record<string, string> = {
  codigo: "Código",
  descricao: "Descrição",
  categoria: "Categoria",
  np: "NP",
  numeroSerie: "Nº de série",
  fabricante: "Fornecedor",
  modelo: "Modelo",
  unidade: "Unidade",
  estoqueMinimo: "Estoque mínimo",
  valorUnitario: "Valor unitário",
  localizacao: "Localização",
  projetos: "Projetos",
  status: "Status",
  observacao: "Observação",
  notaFiscal: "Nota fiscal",
};

/** Os campos comparados de um item, já legíveis (nomes no lugar de ids). */
function camposDoItem(item: Item): Record<string, unknown> {
  return {
    codigo: item.codigo,
    descricao: item.descricao,
    categoria: item.categoria.nome,
    np: item.np,
    numeroSerie: item.numeroSerie,
    fabricante: item.fabricante,
    modelo: item.modelo,
    unidade: item.unidade,
    estoqueMinimo: item.estoqueMinimo,
    valorUnitario: item.valorUnitario,
    localizacao: item.localizacao,
    projetos: item.projetos.map((p) => p.codigo).join(", "),
    status: item.status,
    observacao: item.observacao,
    notaFiscal: item.notaFiscal,
  };
}

export function eventoDeCriacaoDeItem(item: Item): NovoEventoAuditoria {
  return {
    acao: "CRIACAO",
    entidade: "item",
    entidadeId: item.id,
    rotulo: rotuloDoItem(item),
    resumo: `Item cadastrado (categoria ${item.categoria.nome}, unidade ${item.unidade}).`,
    detalhes: { campos: camposDoItem(item) },
  };
}

/** `null` quando o salvamento não mudou campo algum: não há o que registrar. */
export function eventoDeEdicaoDeItem(antes: Item, depois: Item): NovoEventoAuditoria | null {
  // Os projetos são registrados à parte, um "Vinculado"/"Desvinculado" para cada.
  const camposDaEdicao = Object.fromEntries(Object.entries(CAMPOS_ITEM).filter(([campo]) => campo !== "projetos"));
  const mudancas = mudancasDeCampos(camposDoItem(antes), camposDoItem(depois), camposDaEdicao);
  if (mudancas.length === 0) return null;
  return {
    acao: "EDICAO",
    entidade: "item",
    entidadeId: depois.id,
    rotulo: rotuloDoItem(depois),
    resumo: resumoDeMudancas(mudancas),
    detalhes: { mudancas },
  };
}

/** Item ligado a (ou solto de) um projeto: nenhum campo do item muda, então tem registro próprio. */
export function eventoDeVinculoDeItem(
  item: Item,
  projeto: { id: number; codigo: string; nome: string },
  vinculou: boolean,
): NovoEventoAuditoria {
  const rotuloDoProjeto = `${projeto.codigo} — ${projeto.nome}`;
  return {
    acao: "EDICAO",
    entidade: "item",
    entidadeId: item.id,
    rotulo: rotuloDoItem(item),
    resumo: vinculou ? `Vinculado ao projeto ${rotuloDoProjeto}.` : `Desvinculado do projeto ${rotuloDoProjeto}.`,
    detalhes: { projeto, vinculou },
  };
}

const plural = (n: number, um: string, varios: string): string => `${n} ${n === 1 ? um : varios}`;

export function eventoDeExclusaoDeItem(previa: PreviaExclusao): NovoEventoAuditoria {
  const inativos = previa.projetos.filter((p) => !p.bloqueia);
  return {
    acao: "EXCLUSAO",
    entidade: "item",
    entidadeId: previa.id,
    rotulo: rotuloDoItem(previa),
    resumo:
      `Item excluído com ${plural(previa.movimentacoes, "movimentação", "movimentações")} no histórico (saldo ${previa.saldo} ${previa.unidade}).` +
      (inativos.length > 0 ? ` Projetos inativos ligados às movimentações: ${inativos.map((p) => p.codigo).join(", ")}.` : ""),
    detalhes: {
      codigo: previa.codigo,
      descricao: previa.descricao,
      saldo: previa.saldo,
      unidade: previa.unidade,
      volume: previa.volume,
      movimentacoesApagadas: previa.movimentacoes,
      projetos: previa.projetos,
      arquivos: [previa.imagemArquivo, previa.manualArquivo].filter(Boolean),
    },
  };
}

const ARQUIVO: Record<TipoArquivo, { nome: string; enviado: string; removido: string }> = {
  imagem: { nome: "Imagem", enviado: "enviada", removido: "removida" },
  manual: { nome: "Manual", enviado: "enviado", removido: "removido" },
};

export function eventoDeArquivoEnviado(item: Item, tipo: TipoArquivo, nome: string | null, substituiu: boolean): NovoEventoAuditoria {
  return {
    acao: "ARQUIVO_ENVIADO",
    entidade: "item",
    entidadeId: item.id,
    rotulo: rotuloDoItem(item),
    resumo: `${ARQUIVO[tipo].nome} ${nome ? `"${nome}" ` : ""}${ARQUIVO[tipo].enviado}${substituiu ? ", no lugar da versão anterior" : ""}.`,
    detalhes: { tipo, nome, substituiu },
  };
}

export function eventoDeArquivoRemovido(item: Item, tipo: TipoArquivo): NovoEventoAuditoria {
  return {
    acao: "ARQUIVO_REMOVIDO",
    entidade: "item",
    entidadeId: item.id,
    rotulo: rotuloDoItem(item),
    resumo: `${ARQUIVO[tipo].nome} ${ARQUIVO[tipo].removido}.`,
    detalhes: { tipo },
  };
}
