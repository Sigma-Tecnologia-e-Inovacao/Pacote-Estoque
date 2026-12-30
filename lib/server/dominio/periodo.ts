const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Upper bound (EXCLUSIVE) of a period given by the user. The API says "ate"
 * is inclusive, and a date without time means "until the end of that day":
 * "2026-10-31" -> 2026-11-01T00:00:00Z. A full timestamp is inclusive to the
 * millisecond.
 */
export function fimExclusivoDoPeriodo(ate: string): Date {
  const date = new Date(ate);
  return new Date(date.getTime() + (DATE_ONLY.test(ate) ? DAY_MS : 1));
}

/** True for a plain calendar date ("2026-10-14"), as opposed to a timestamp. */
export const ehSoData = (valor: string): boolean => DATE_ONLY.test(valor);

/**
 * How a period boundary typed by the user reaches the database.
 *
 * - A plain date is a CALENDAR day, so it is cut in the user's time zone by the
 *   database ("2026-10-14" is that day from 00:00 to 24:00 where the user is),
 *   which is also how the report buckets the days. It goes as `data`.
 * - A full timestamp is an exact instant and goes as `instante` (`ate` is
 *   then exclusive, one millisecond after what was typed).
 */
export interface LimitePeriodo {
  /** Calendar day, `YYYY-MM-DD`, cut in the time zone. */
  data?: string;
  /** Exact instant. */
  instante?: Date;
}

export function limiteInicial(de?: string): LimitePeriodo {
  if (!de) {
    return {};
  }
  return ehSoData(de) ? { data: de } : { instante: new Date(de) };
}

/** `ate` is inclusive for the user; the returned bound is exclusive. */
export function limiteFinal(ate?: string): LimitePeriodo {
  if (!ate) {
    return {};
  }
  return ehSoData(ate)
    ? { data: ate }
    : { instante: fimExclusivoDoPeriodo(ate) };
}
