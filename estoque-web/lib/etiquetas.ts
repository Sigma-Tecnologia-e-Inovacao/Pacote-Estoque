/** O que a etiqueta guarda no QR: `END:<código>` no local e `ITM:<id>` no item (id interno, que não muda). */
export const conteudoDoLocal = (codigo: string) => `END:${codigo}`;
export const conteudoDoItem = (id: number) => `ITM:${id}`;

export type TipoDeEtiqueta = 'local' | 'item';

/** Uma etiqueta pronta para imprimir: o texto do QR, a linha principal e a linha do código. */
export interface Etiqueta {
  chave: string;
  qr: string;
  titulo: string;
  codigo: string;
}

/** Folha A4 com 3 colunas por 7 linhas (~39 mm de altura cada: cabem o QR, o título e o código sem cortar). */
export const ETIQUETAS_POR_FOLHA = 21;

/** O máximo que a tela monta de uma vez (o endereço da página e o tempo de montar a folha). */
export const MAXIMO_DE_ETIQUETAS = 200;

export function etiquetaDoLocal(local: {
  id: number;
  codigo: string;
  caminho: string;
}): Etiqueta {
  return {
    chave: `local-${local.id}`,
    qr: conteudoDoLocal(local.codigo),
    titulo: local.caminho,
    codigo: local.codigo,
  };
}

export function etiquetaDoItem(item: {
  id: number;
  codigo: string;
  descricao: string;
}): Etiqueta {
  return {
    chave: `item-${item.id}`,
    qr: conteudoDoItem(item.id),
    titulo: item.descricao,
    codigo: item.codigo,
  };
}

/** Limita a lista ao máximo de uma vez: ids repetidos saem; `cortado` diz se sobrou etiqueta de fora. */
export function limitarEtiquetas(ids: readonly number[]): { ids: number[]; cortado: boolean } {
  const unicos = [...new Set(ids)];
  return { ids: unicos.slice(0, MAXIMO_DE_ETIQUETAS), cortado: unicos.length > MAXIMO_DE_ETIQUETAS };
}

/** Divide as etiquetas em folhas (a prévia mostra uma folha por bloco). */
export function emFolhas<T>(
  etiquetas: readonly T[],
  porFolha = ETIQUETAS_POR_FOLHA,
): T[][] {
  const folhas: T[][] = [];
  for (let i = 0; i < etiquetas.length; i += porFolha)
    folhas.push(etiquetas.slice(i, i + porFolha));
  return folhas;
}
