import type { Item } from "@/lib/server/dominio/item";
import type { PreviaDaNota } from "@/lib/server/dominio/nfe/previa";
import type { ResultadoDaImportacao } from "@/lib/server/repositorios/notas-fiscais";
import { dtoDeItem } from "./dtos-item";
import { dtoDeMovimentacao } from "./dtos-movimentacao";

/** PreviaNotaFiscalResponseDto da develop: o cabeçalho da nota, o aviso de já importada, os avisos e as linhas com sugestão. */
export const dtoDaPrevia = (p: PreviaDaNota) => ({
  nota: {
    chave: p.chave,
    numero: p.numero,
    serie: p.serie,
    emitidaEm: p.emitidaEm,
    emitente: p.emitente,
    destinatarioCnpj: p.destinatarioCnpj,
    valorTotal: p.valorTotal,
    autorizada: p.autorizada,
  },
  jaImportada: p.jaImportada,
  avisos: p.avisos,
  linhas: p.linhas,
});

/** ImportacaoNotaFiscalResponseDto da develop. */
export const dtoDaImportacao = (r: ResultadoDaImportacao) => ({
  notaFiscal: r.notaFiscal,
  itensCriados: r.itensCriados.map((i: Item) => dtoDeItem(i)),
  entradas: r.entradas.map(dtoDeMovimentacao),
});
