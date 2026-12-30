/** How many items and movements point at a cadastro entry. */
export interface Usos {
  itens: number;
  movimentacoes: number;
}

export const emUso = (usos: Usos): boolean =>
  usos.itens + usos.movimentacoes > 0;

const plural = (n: number, singular: string, pluralForm: string) =>
  `${n} ${n === 1 ? singular : pluralForm}`;

/** "3 itens e 5 movimentações" (empty string when nothing uses it). */
export function descreverUsos(usos: Usos): string {
  const partes: string[] = [];
  if (usos.itens > 0) {
    partes.push(plural(usos.itens, 'item', 'itens'));
  }
  if (usos.movimentacoes > 0) {
    partes.push(plural(usos.movimentacoes, 'movimentação', 'movimentações'));
  }
  return partes.join(' e ');
}
