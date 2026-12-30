import type { Periodo } from './report';

/** Every filter of the report page. Empty text (or a null id) means "all". */
export interface FiltrosRelatorio {
  periodo: Periodo;
  /** Produto (item id). */
  itemId: number | null;
  categoriaId: number | null;
  projetoId: number | null;
  /** Local (id) and everything inside it: what moved there, or from/to there in a transfer. */
  localizacaoId: number | null;
  /** Only the history with no address (from before the addressing, or not moving any address). */
  semEndereco: boolean;
  /** Nota fiscal, partial match. */
  notaFiscal: string;
}

export type ChaveFiltro = keyof FiltrosRelatorio;

/** The 12 months, cut by month, are the opening view. */
export const FILTROS_PADRAO: FiltrosRelatorio = {
  periodo: '12m',
  itemId: null,
  categoriaId: null,
  projetoId: null,
  localizacaoId: null,
  semEndereco: false,
  notaFiscal: '',
};

/** The filters that differ from the opening view, in a stable order. */
export function filtrosAtivos(filtros: FiltrosRelatorio): ChaveFiltro[] {
  return (Object.keys(FILTROS_PADRAO) as ChaveFiltro[]).filter(chave => {
    const atual = filtros[chave];
    return (
      (typeof atual === 'string' ? atual.trim() : atual) !==
      FILTROS_PADRAO[chave]
    );
  });
}

/** How many of the filters behind the "Filtros" button (projeto, localização, nota fiscal) are active. */
export function contarFiltrosAvancados(filtros: FiltrosRelatorio): number {
  return (
    (filtros.projetoId !== null ? 1 : 0) +
    (filtros.localizacaoId !== null || filtros.semEndereco ? 1 : 0) +
    (filtros.notaFiscal.trim() ? 1 : 0)
  );
}
