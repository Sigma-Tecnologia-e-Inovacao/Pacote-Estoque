import { sanitizarParaLatin1 } from './latin1';

/**
 * Escapes `\`, `%` and `_` so user input is matched literally by LIKE (always
 * with `ESCAPE '\'`). The text is also made to fit ISO-8859-1, like what is stored.
 */
export const escapeLike = (value: string): string =>
  sanitizarParaLatin1(value).replace(/[\\%_]/g, '\\$&');
