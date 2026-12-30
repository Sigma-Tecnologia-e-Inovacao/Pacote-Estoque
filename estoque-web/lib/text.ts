/**
 * Lower-cases and strips accents, so "Peças", "PECAS" and "pecas" compare as
 * equal. Used to filter option lists as the user types and to decide whether
 * what was typed already exists.
 */
export const norm = (text: string): string =>
  text.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
