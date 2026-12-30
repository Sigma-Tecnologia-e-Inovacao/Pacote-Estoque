import { AvisoDaNota, LinhaDaNota, NotaFiscalLida } from './nota-fiscal';

/** The item of the stock a line of the note may go to, as the preview shows it. */
export interface ItemSugerido {
  id: number;
  codigo: string;
  descricao: string;
  unidade: string;
  unidadeFracionavel: boolean;
  status: string;
  possuiNp: boolean;
  /** Current main balance. */
  quantidade: number;
  /** Projetos the item is already linked to (ADR 0011). */
  projetos: Array<{ id: number; codigo: string; nome: string }>;
}

/** What would be created if the line becomes a new item (always editable by the user). */
export interface ItemNovoSugerido {
  codigo: string;
  descricao: string;
  unidade: string;
  unidadeFracionavel: boolean;
  valorUnitario: number;
}

export type TipoSugestao = 'VINCULO' | 'CODIGO' | 'NENHUMA';

export type CodigoDoImpedimento =
  | 'ITEM_BAIXADO'
  | 'ITEM_NP_UNIDADE_UNICA'
  | 'QUANTIDADE_FRACIONADA_EM_UNIDADE_INTEIRA';

export interface ImpedimentoDaLinha {
  codigo: CodigoDoImpedimento;
  mensagem: string;
}

export interface LinhaDaPrevia extends LinhaDaNota {
  sugestao: {
    tipo: TipoSugestao;
    /** An existing item (VINCULO and CODIGO). */
    item?: ItemSugerido;
    /** The new item that would be created (NENHUMA). */
    itemNovo?: ItemNovoSugerido;
  };
  /** Why the line cannot enter as it is; the screen shows it unmarked. */
  impedimentos: ImpedimentoDaLinha[];
  marcadaPorPadrao: boolean;
}

/** The preview of a note: read, never saved. */
export interface PreviaDaNota
  extends Omit<NotaFiscalLida, 'linhas' | 'avisos'> {
  /** When and by whom the same note was already imported; null when it was not. */
  jaImportada: { em: Date; por: string } | null;
  avisos: AvisoDaNota[];
  linhas: LinhaDaPrevia[];
}
