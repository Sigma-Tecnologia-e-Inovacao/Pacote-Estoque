/**
 * The activity log (ADR 0010): one immutable record for each thing a usuário
 * does that changes data. Pure types and helpers, no framework.
 */

/** What was done. Entradas and saídas have their own kind, as asked for the log. */
export const ACOES_LOG = [
  'CRIACAO',
  'EDICAO',
  'EXCLUSAO',
  'ENTRADA',
  'SAIDA',
  'ARQUIVO_ENVIADO',
  'ARQUIVO_REMOVIDO',
  'IMPORTACAO_NF',
  'TRANSFERENCIA',
] as const;
export type AcaoLog = typeof ACOES_LOG[number];

/** The kind of record that was affected (an entrada or saída affects its `item`). */
export const ENTIDADES_LOG = [
  'item',
  'categoria',
  'fabricante',
  'localizacao',
  'local_tipo',
  'unidade',
  'projeto',
  'usuario',
  'nota_fiscal',
  'equipamento',
  'tv',
  'video_demo',
  'apresentacao',
] as const;
export type EntidadeLog = typeof ENTIDADES_LOG[number];

/** What a use case reports; who did it comes from the request (see `AtorDaRequisicao`). */
export interface NovoEventoAuditoria {
  acao: AcaoLog;
  entidade: EntidadeLog;
  /** Id of the affected record (it may no longer exist, e.g. after a deletion). */
  entidadeId: number | null;
  /** How the record is called at that moment, e.g. `RES-10K — Resistor 10k`. */
  rotulo: string;
  /** Short sentence with what changed. */
  resumo: string;
  /** Structured facts (previous and new values, quantities...). Never passwords. */
  detalhes?: Record<string, unknown>;
}

/** A record of the log, as stored and listed. */
export interface EventoAuditoria extends NovoEventoAuditoria {
  id: number;
  ocorridoEm: Date;
  usuarioId: number | null;
  usuarioNome: string;
  detalhes: Record<string, unknown>;
}

/** One field that changed: its label, and how it was and is now (already readable). */
export interface MudancaDeCampo {
  campo: string;
  antes: string;
  depois: string;
}

const VAZIO = '—';
const OCULTO = '(oculto)';

/** A value as a person reads it in the log. */
export function valorLegivel(valor: unknown): string {
  if (valor === null || valor === undefined || valor === '') return VAZIO;
  if (typeof valor === 'boolean') return valor ? 'sim' : 'não';
  return String(valor);
}

/**
 * The fields that differ between two versions of a record. `campos` maps the
 * property name to the label shown in the log and says which properties are
 * compared (the others are ignored); a property absent from `depois` was not
 * touched. Fields in `ocultos` are reported as changed but their values are
 * never written (passwords).
 */
export function mudancasDeCampos(
  antes: Record<string, unknown> | null,
  depois: Record<string, unknown>,
  campos: Record<string, string>,
  ocultos: readonly string[] = [],
): MudancaDeCampo[] {
  const mudancas: MudancaDeCampo[] = [];
  for (const [chave, rotulo] of Object.entries(campos)) {
    if (depois[chave] === undefined) continue;
    if (ocultos.includes(chave)) {
      mudancas.push({ campo: rotulo, antes: OCULTO, depois: '(alterado)' });
      continue;
    }
    const valorNovo = valorLegivel(depois[chave]);
    const valorAntigo = antes ? valorLegivel(antes[chave]) : VAZIO;
    if (antes && valorAntigo === valorNovo) continue;
    mudancas.push({ campo: rotulo, antes: valorAntigo, depois: valorNovo });
  }
  return mudancas;
}

/**
 * `Nome: de A para B; Outro: de C para D` — the one-line summary of the changes.
 * A save that changed nothing has no summary (it is not recorded at all).
 */
export function resumoDeMudancas(mudancas: MudancaDeCampo[]): string {
  return mudancas
    .map(m =>
      m.antes === OCULTO
        ? `${m.campo}: alterado`
        : `${m.campo}: de ${m.antes} para ${m.depois}`,
    )
    .join('; ');
}
