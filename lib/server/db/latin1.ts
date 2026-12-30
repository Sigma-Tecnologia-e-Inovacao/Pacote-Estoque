/**
 * Text that fits ISO-8859-1 (WE8ISO8859P1), the character set of the Oracle
 * database. Anything the database cannot store would come back as "¿", so every
 * string is sanitized BEFORE it is written (see `prepararBinds` in consulta.ts and
 * `consultar`).
 *
 * Rules, in order:
 *  1. NFC: a letter written as base + combining accent becomes the single
 *     accented letter (which Latin-1 has, for the Portuguese alphabet).
 *  2. Typographic punctuation becomes ASCII (see `SUBSTITUICOES`): dashes -> "-",
 *     curly quotes -> straight quotes, ellipsis -> "...", euro -> "EUR", no-break
 *     and other exotic spaces -> " ", bullet -> "*", etc.
 *  3. What Latin-1 has is kept as it is (letters with accents, ç, º, ª, ², ...).
 *  4. A character with a decomposition whose base is Latin-1 loses its mark
 *     ("ž" -> "z", "ő" -> "o").
 *  5. Whatever is left (emoji, CJK, symbols, lone surrogates, zero-width
 *     characters) is REMOVED.
 *
 * Only characters outside Latin-1 (and the no-break space) are ever touched, so
 * ASCII text such as ids, hashes, keys, e-mails and the markup of an XML is
 * returned unchanged.
 *
 * A copy of these rules, for the data extractor that cannot import TypeScript,
 * is `a carga de dados (backend/scripts/migracao-catalogo da mesclagem anterior)`: keep them identical (the
 * table below and the code).
 */
export const SUBSTITUICOES: Readonly<Record<string, string>> = {
  // dashes and minus
  '\u2010': '-',
  '\u2011': '-',
  '\u2012': '-',
  '\u2013': '-',
  '\u2014': '-',
  '\u2015': '-',
  '\u2212': '-',
  // quotes
  '\u2018': "'",
  '\u2019': "'",
  '\u201A': "'",
  '\u201B': "'",
  '\u2032': "'",
  '\u201C': '"',
  '\u201D': '"',
  '\u201E': '"',
  '\u201F': '"',
  '\u2033': '"',
  '\u2039': '<',
  '\u203A': '>',
  // symbols
  '\u2026': '...',
  '\u20AC': 'EUR',
  '\u2022': '*',
  '\u2122': 'TM',
  '\u2190': '<-',
  '\u2192': '->',
  '\u2264': '<=',
  '\u2265': '>=',
  '\u2260': '!=',
  // spaces
  '\u00A0': ' ',
  '\u2002': ' ',
  '\u2003': ' ',
  '\u2004': ' ',
  '\u2005': ' ',
  '\u2006': ' ',
  '\u2007': ' ',
  '\u2008': ' ',
  '\u2009': ' ',
  '\u200A': ' ',
  '\u202F': ' ',
  '\u205F': ' ',
  '\u3000': ' ',
  // letters with no decomposition
  '\u0152': 'OE',
  '\u0153': 'oe',
  '\u0141': 'L',
  '\u0142': 'l',
  '\u0110': 'D',
  '\u0111': 'd',
  '\u0131': 'i',
};

/** Everything Latin-1 except the no-break space (which becomes a plain space). */
const JA_E_LATIN1 = /^[\u0000-\u009F\u00A1-\u00FF]*$/;
const MARCAS = /[\u0300-\u036F]/g;

/** `texto` as ISO-8859-1-safe text. Non-strings are not accepted: use `sanitizarValor`. */
export function sanitizarParaLatin1(texto: string): string {
  if (JA_E_LATIN1.test(texto)) {
    return texto;
  }
  let saida = '';
  for (const caractere of texto.normalize('NFC')) {
    const codigo = caractere.codePointAt(0) as number;
    const trocado = SUBSTITUICOES[caractere];
    if (trocado !== undefined) {
      saida += trocado;
    } else if (codigo <= 0xff) {
      saida += caractere;
    } else {
      // keep the base letter of a decomposable character, drop the rest
      const base = caractere.normalize('NFD').replace(MARCAS, '');
      if (base.length > 0 && JA_E_LATIN1.test(base)) {
        saida += base;
      }
    }
  }
  return saida;
}

/**
 * Sanitizes every string inside a value: strings, arrays and plain objects
 * (keys too, as a JSON column holds them). Dates, numbers, booleans, Buffers
 * and null go back untouched.
 */
export function sanitizarValor<T>(valor: T): T {
  if (typeof valor === 'string') {
    return sanitizarParaLatin1(valor) as unknown as T;
  }
  if (Array.isArray(valor)) {
    return valor.map(item => sanitizarValor(item)) as unknown as T;
  }
  if (
    valor !== null &&
    typeof valor === 'object' &&
    Object.getPrototypeOf(valor) === Object.prototype
  ) {
    const saida: Record<string, unknown> = {};
    for (const [chave, item] of Object.entries(valor)) {
      saida[sanitizarParaLatin1(chave)] = sanitizarValor(item);
    }
    return saida as T;
  }
  return valor;
}
