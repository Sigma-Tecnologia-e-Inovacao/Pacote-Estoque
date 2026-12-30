import { norm } from './text';

/** Units that are counted in whole numbers: they take no decimal separator. */
const UNIDADES_INTEIRAS = new Set([
  'un',
  'und',
  'unid',
  'unidade',
  'pc',
  'pca',
  'peca',
  'par',
  'cx',
  'caixa',
  'kit',
  'jg',
  'jogo',
]);

export const unidadeInteira = (unidade?: string | null): boolean =>
  !!unidade &&
  UNIDADES_INTEIRAS.has(norm(unidade.trim()).replace(/[.\s]/g, ''));

interface Opcoes {
  /**
   * Keeps a leading minus sign instead of dropping it silently, so a negative
   * value stays on screen and validation can refuse it with a message.
   */
  sinal?: boolean;
}

/**
 * What a numeric field keeps from what was typed or pasted: digits, the
 * decimal separators (comma or point) and, when asked, a leading minus. Letters
 * and symbols are dropped as they are typed. A digit or a separator is NEVER
 * dropped or rewritten: a value the field does not accept stays on screen and
 * `validarNumero` refuses it with a message (F-01). The server validates too.
 */
export function filtrarNumero(
  texto: string,
  { sinal = false }: Opcoes = {},
): string {
  let saida = '';
  for (const c of texto) {
    if (c === '-' && sinal && saida === '') {
      saida = '-';
    } else if ((c >= '0' && c <= '9') || c === ',' || c === '.') {
      saida += c;
    }
  }
  return saida;
}

interface OpcoesValidacao {
  /** Whole numbers only (units counted in pieces). */
  inteiro?: boolean;
  /** Decimal places allowed (default 3, like the API). */
  casas?: number;
}

/**
 * The message that refuses what a numeric field cannot take, or `null` when
 * the text is empty or a valid number. It runs on what is on screen, so the
 * person sees why, and nothing is saved with a different value from the one
 * typed: "2,5" in a whole-number unit is refused, not turned into 25. The
 * minus sign is left to the rule of the sign of each field.
 */
export function validarNumero(
  texto: string,
  { inteiro = false, casas = 3 }: OpcoesValidacao = {},
): string | null {
  const bruto = texto.trim();
  const digitado = bruto.startsWith('-') ? bruto.slice(1) : bruto;
  if (digitado === '') {
    return null;
  }
  if (!/^\d+([.,]\d*)?$/.test(digitado)) {
    if (inteiro) {
      return 'Informe um número inteiro, sem vírgula nem ponto.';
    }
    return 'Informe um número válido, com vírgula para os decimais e sem ponto de milhar (ex.: 2,5).';
  }
  const separador = digitado.search(/[.,]/);
  if (inteiro && separador !== -1) {
    return 'Informe um número inteiro, sem vírgula nem ponto.';
  }
  if (separador !== -1 && digitado.length - separador - 1 > casas) {
    return `Use no máximo ${casas} ${
      casas === 1 ? 'casa decimal' : 'casas decimais'
    }.`;
  }
  if (/^\d+\.\d{3}$/.test(digitado)) {
    return 'Ponto com três dígitos é ambíguo: para milhar digite só os números (1234); para decimal use vírgula (1,234).';
  }
  return null;
}

/** Selects the content on focus, so typing replaces it instead of adding to it. */
export const selecionarAoFocar = (event: { currentTarget: HTMLInputElement }) =>
  event.currentTarget.select();
