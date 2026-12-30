/**
 * Domain types of a NF-e read from its XML (see `backend/docs/design/importacao-nfe.md`). Pure:
 * no framework, no database. Numbers are already converted (the XML text is never trusted as a
 * number by the rest of the code).
 */

/** What the reader accepts (all limits come from configuration, never fixed in the reader). */
export interface OpcoesDaLeitura {
  /** Largest XML, in KB (default 1024). */
  limiteKb?: number;
  /** Most `det` lines in a nota (default 500). */
  limiteLinhas?: number;
  /** CNPJs of the company (digits only); empty or absent = the destinatário is not checked. */
  cnpjsEmpresa?: string[];
}

export type CodigoDoAviso =
  | 'SEM_PROTOCOLO'
  | 'NAO_AUTORIZADA'
  | 'DESTINATARIO_FORA_DA_EMPRESA'
  | 'QUANTIDADE_FRACIONADA'
  | 'QUANTIDADE_ARREDONDADA';

/** Something to show the user that does not stop the reading. */
export interface AvisoDaNota {
  codigo: CodigoDoAviso;
  mensagem: string;
  /** The line it is about, when it is about one. */
  nItem?: number;
}

export interface LinhaDaNota {
  /** `det@nItem`. */
  nItem: number;
  /** `cProd`: the supplier's code (text: leading zeros are kept). */
  codigoFornecedor: string;
  /** `xProd`. */
  descricao: string;
  /** `cEAN`; null for "SEM GTIN" or empty. */
  ean: string | null;
  ncm: string | null;
  cfop: string | null;
  /** `uCom`, trimmed. */
  unidade: string;
  /** `qCom` with up to 3 decimals (the app's precision), half up. */
  quantidade: number;
  /** `qCom` exactly as it came in the XML ("2.5000"). */
  quantidadeOriginal: string;
  /** `qCom` has no fraction (1.0000 is whole). */
  quantidadeInteira: boolean;
  /** `vUnCom` in reais, 2 decimals, half up. */
  valorUnitario: number;
  /** `vProd` in reais, 2 decimals; null when absent. */
  valorTotal: number | null;
  /** `xPed`: the supplier's purchase order number. */
  pedido: string | null;
}

export interface NotaFiscalLida {
  /** 44 digits; check digit conferred. */
  chave: string;
  numero: string;
  serie: string;
  emitidaEm: Date;
  emitente: { cnpj: string; nome: string };
  /** CNPJ/CPF of the destinatário, digits only; null when the note has none. */
  destinatarioCnpj: string | null;
  /** `vNF`, in reais. */
  valorTotal: number;
  /** The protocol says "autorizada" (cStat 100 or 150). */
  autorizada: boolean;
  linhas: LinhaDaNota[];
  avisos: AvisoDaNota[];
}

/** The text is not a NF-e the system accepts; the message is meant for the user. */
export class NfeInvalidaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NfeInvalidaError';
  }
}
