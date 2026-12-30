const numberFormat = new Intl.NumberFormat('pt-BR', {
  maximumFractionDigits: 3,
});

const dateTimeFormat = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

/** 1234.5 -> "1.234,5". Up to 3 decimals, like the API's numeric(12,3). */
export function formatNumber(value: number): string {
  return numberFormat.format(value);
}

/** 120, "UN" -> "120 UN". */
export function formatQuantity(value: number, unit: string): string {
  return `${formatNumber(value)} ${unit}`;
}

/** Signed quantity for the history: "+50" / "−10" (a real minus sign). */
export function formatSigned(value: number, sign: 1 | -1): string {
  return `${sign === 1 ? '+' : '−'}${formatNumber(value)}`;
}

const dayFormat = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

/** dd/MM/yyyy in the browser's local time. */
export function formatDate(value: Date): string {
  return dayFormat.format(value);
}

/** "12345678000195" -> "12.345.678/0001-95"; anything that is not 14 digits comes back as it was. */
export function formatCnpj(value: string): string {
  const d = value.replace(/\D/g, '');
  if (d.length !== 14) return value;
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}

/** The 44-digit chave de acesso in groups of 4 ("3526 0912 ..."), easier to read and to compare. */
export function formatChave(value: string): string {
  const d = value.replace(/\D/g, '');
  return d.length === 44 ? d.replace(/(\d{4})(?=\d)/g, '$1 ') : value;
}

/** dd/MM/yyyy HH:mm in the browser's local time. */
export function formatDateTime(value: Date): string {
  return dateTimeFormat.format(value).replace(',', '');
}

/** "1 lançamento", "2 lançamentos": the noun agrees with the number. */
export const comPlural = (
  n: number,
  singular: string,
  plural: string,
): string => `${n} ${n === 1 ? singular : plural}`;

/**
 * Parses what the user typed in a numeric field. Accepts "1,5" and "1.5".
 * Returns `null` for an empty field and `NaN` for an invalid one.
 */
export function parseDecimal(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed === '') {
    return null;
  }
  return Number(trimmed.replace(',', '.'));
}

const moneyFormat = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

const moneyInputFormat = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  useGrouping: false,
});

/** True when there is an amount to show (an item without a unit price has none). */
export const temValor = (valor: number | null | undefined): valor is number =>
  typeof valor === 'number' && Number.isFinite(valor);

/** 1234.5 -> "R$ 1.234,50". */
export function formatMoney(value: number): string {
  return moneyFormat.format(value);
}

/** 12.5 -> "12,50": the editable text of a money field (no symbol, no thousands separator). */
export function formatMoneyInput(value: number | null): string {
  return value === null ? '' : moneyInputFormat.format(value);
}

/**
 * Parses what the user typed in a money field ("12,5", "12.50", "R$ 12,50").
 * Returns `null` for an empty field and `NaN` for anything that is not a
 * non-negative amount with at most two decimal places. A thousands separator
 * is not accepted: "1.234,50" is ambiguous, so the field says to type "1234,50".
 */
export function parseMoney(text: string): number | null {
  const cleaned = text.replace(/^\s*R\$\s*/i, '').trim();
  if (cleaned === '') {
    return null;
  }
  if (!/^\d+([.,]\d{1,2})?$/.test(cleaned)) {
    return Number.NaN;
  }
  return Number(cleaned.replace(',', '.'));
}
