import { escapeLike } from './escape-like';
import { sanitizarParaLatin1 } from './latin1';

/**
 * Accent-insensitive search (F-05), done in plain SQL so it needs no database
 * feature or migration.
 *
 * The column is compared as `lower(translate(col, <accented>, <plain>))` and
 * the typed text is normalised the same way in Node (`termoDeBusca`), so
 * "botao" finds "Botão" and "BOTÃO" and the other way around. `translate` runs
 * BEFORE `lower` and lists the upper-case accented letters too, so it works in
 * any database locale (with a `C` locale `lower` alone leaves "Ã" untouched).
 * Letters outside the list (not used in Portuguese) are compared as they are.
 */
const GRUPOS = [
  'aáàâãäå',
  'eéèêë',
  'iíìîï',
  'oóòôõö',
  'uúùûü',
  'cç',
  'nñ',
  'yýÿ',
];

const COM_ACENTO = GRUPOS.flatMap(([, ...acentuadas]) =>
  acentuadas.flatMap(letra => [letra, letra.toUpperCase()]),
).join('');
const SEM_ACENTO = GRUPOS.flatMap(([base, ...acentuadas]) =>
  acentuadas.flatMap(() => [base, base]),
).join('');

/** SQL that reads `coluna` without accents and in lower case. */
export const semAcentoSql = (coluna: string): string =>
  `LOWER(TRANSLATE(${coluna}, '${COM_ACENTO}', '${SEM_ACENTO}'))`;

/**
 * The LIKE pattern of a typed search: partial, no accents, `%` and `_` literal.
 * The text is also made to fit ISO-8859-1, like what is stored (a typed
 * "—" is looked for as the "-" it was saved as).
 */
export const termoDeBusca = (texto: string): string => {
  const semAcento = texto
    .trim()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
  return `%${escapeLike(sanitizarParaLatin1(semAcento))}%`;
};

/**
 * `semAcentoSql(coluna) LIKE :busca`, with the explicit ESCAPE Oracle needs
 * (the pattern of `termoDeBusca` escapes `\`, `%` and `_` with a backslash).
 */
export const buscaSemAcentoSql = (coluna: string): string =>
  `${semAcentoSql(coluna)} LIKE :busca ESCAPE '\\'`;
