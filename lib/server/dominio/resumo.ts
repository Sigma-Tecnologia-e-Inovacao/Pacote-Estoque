import type { TipoMovimentacao } from "./movimentacao";

/** Resumo de movimentações para o relatório (porte de `resumo.ts` da develop): totais e série no tempo. */

export const GRUPOS_RESUMO = ["GERAL", "PROJETO", "LOCALIZACAO"] as const;
export type GrupoResumo = (typeof GRUPOS_RESUMO)[number];

export const AGRUPAMENTOS_RESUMO = ["DIA", "SEMANA", "MES"] as const;
export type Agrupamento = (typeof AGRUPAMENTOS_RESUMO)[number];

export interface LinhaResumo {
  periodo: string;
  unidade: string;
  tipo: TipoMovimentacao;
  lancamentos: number;
  quantidade: number;
  volume: number;
}

export interface LinhaGrupo {
  chave: string | null;
  rotulo: string;
  unidade: string;
  tipo: TipoMovimentacao;
  lancamentos: number;
  quantidade: number;
  volume: number;
}

export interface TotaisTipo {
  lancamentos: number;
  quantidade: number;
  volume: number;
}

export interface TotalPorUnidade {
  unidade: string;
  entradas: TotaisTipo;
  saidas: TotaisTipo;
}

export interface ResumoMovimentacoes {
  agrupar: Agrupamento;
  grupo: GrupoResumo;
  porGrupo: LinhaGrupo[];
  lancamentos: { entradas: number; saidas: number };
  totais: TotalPorUnidade[];
  serie: LinhaResumo[];
}

const arredonda3 = (valor: number): number => Math.round(valor * 1000) / 1000;
const vazio = (): TotaisTipo => ({ lancamentos: 0, quantidade: 0, volume: 0 });

/** Soma a série por unidade (entradas e saídas à parte) e conta os lançamentos. */
export function consolidarResumo(
  agrupar: Agrupamento,
  serie: LinhaResumo[],
  grupo: GrupoResumo = "GERAL",
  porGrupo: LinhaGrupo[] = [],
): ResumoMovimentacoes {
  const lancamentos = { entradas: 0, saidas: 0 };
  const porUnidade = new Map<string, TotalPorUnidade>();

  for (const linha of serie) {
    // Só entrada e saída mexem no estoque; a transferência (só muda de endereço) não entra nos totais.
    if (linha.tipo !== "ENTRADA" && linha.tipo !== "SAIDA") continue;
    const total = porUnidade.get(linha.unidade) ?? { unidade: linha.unidade, entradas: vazio(), saidas: vazio() };
    porUnidade.set(linha.unidade, total);
    const alvo = linha.tipo === "ENTRADA" ? total.entradas : total.saidas;
    alvo.lancamentos += linha.lancamentos;
    alvo.quantidade = arredonda3(alvo.quantidade + linha.quantidade);
    alvo.volume = arredonda3(alvo.volume + linha.volume);
    if (linha.tipo === "ENTRADA") lancamentos.entradas += linha.lancamentos;
    else lancamentos.saidas += linha.lancamentos;
  }

  return {
    agrupar,
    grupo,
    porGrupo,
    lancamentos,
    totais: [...porUnidade.values()].sort((a, b) => a.unidade.localeCompare(b.unidade, "pt-BR")),
    serie,
  };
}
