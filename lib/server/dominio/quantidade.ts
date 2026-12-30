/** Most decimals a quantity may have (the columns are numeric(12,3)). */
export const CASAS_DA_QUANTIDADE = 3;

/**
 * The rule of a quantity (pure): above zero, at most 3 decimals, and a WHOLE number when the
 * unit does not allow fractions (UN, PC, CX...). Units marked `fracionavel` (M, KG, L...) take
 * up to 3 decimals (ADR 0014). The volume is always whole and does not use this rule.
 */
export function quantidadeValida(
  valor: number,
  { fracionavel }: { fracionavel: boolean },
): boolean {
  if (!Number.isFinite(valor) || valor <= 0) {
    return false;
  }
  if (temMaisCasasQue(valor, CASAS_DA_QUANTIDADE)) {
    return false;
  }
  return fracionavel || Number.isInteger(valor);
}

/** `true` when the number is not whole (a fraction). */
export const ehFracionada = (valor: number): boolean =>
  !Number.isInteger(valor);

function temMaisCasasQue(valor: number, casas: number): boolean {
  const fator = 10 ** casas;
  return Math.abs(Math.round(valor * fator) - valor * fator) > 1e-6;
}

/**
 * Units that are continuous measures (M, KG, L...): a unit created WITHOUT saying whether it takes
 * fractions is fractional when its name is one of these (same list as the migration of ADR 0014).
 * Any other name starts as whole-numbers-only, and the cadastro can change it.
 */
const MEDIDAS_CONTINUAS = new Set([
  'm',
  'mt',
  'cm',
  'mm',
  'km',
  'kg',
  'g',
  'l',
  'ml',
  'm2',
  'm²',
  'm3',
  'm³',
]);

export const nomeDeMedidaContinua = (nome: string): boolean =>
  MEDIDAS_CONTINUAS.has(nome.trim().toLowerCase());
