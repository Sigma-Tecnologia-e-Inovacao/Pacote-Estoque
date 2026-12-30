/**
 * Ids da API são inteiros positivos (até 10 dígitos). O que vem de texto (URL, query string,
 * `<select>`, armazenamento do navegador) é convertido aqui; qualquer outra coisa (inclusive um
 * uuid antigo guardado no navegador) vira `null`.
 */
export function idDoTexto(texto: string | null | undefined): number | null {
  if (!texto || !/^\d{1,10}$/.test(texto)) return null;
  const id = Number(texto);
  return id > 0 ? id : null;
}

/** Lista de ids em texto separados por vírgula (ou já em array): descarta o que não é id. */
export function idsDoTexto(textos: readonly string[]): number[] {
  return textos.map(idDoTexto).filter((id): id is number => id !== null);
}

/** O que um `MultiSelectPopover` devolve (número ou texto) como lista de ids. */
export function idsDaSelecao(
  valores: ReadonlyArray<string | number>,
): number[] {
  return valores.map(Number).filter(id => Number.isInteger(id) && id > 0);
}
