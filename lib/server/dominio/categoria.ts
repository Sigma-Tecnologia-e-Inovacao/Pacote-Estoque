import { SEM_USO, type Usos } from "./usos";

/** Onde uma categoria pode ser escolhida: itens de estoque, equipamentos do catálogo ou ambos. */
export const USOS_DA_CATEGORIA = ["ITEM", "EQUIPAMENTO", "AMBOS"] as const;
export type UsoDaCategoria = (typeof USOS_DA_CATEGORIA)[number];

/**
 * Categoria. É compartilhada pelos itens do estoque e pelos equipamentos do catálogo (um
 * equipamento é um item): os dois apontam para ela por id, então renomear não precisa de cascata.
 * O `slug` é o nome da categoria em forma de URL (o catálogo público filtra por ele).
 */
export interface Categoria {
  id: number;
  nome: string;
  ativo: boolean;
  /** Itens que usam a categoria (os equipamentos já estão contados aqui). */
  usos: Usos;
  slug: string;
  uso: UsoDaCategoria;
  /** Quantos dos itens que usam a categoria são equipamentos do catálogo (parte de `usos.itens`). */
  equipamentos: number;
  /** Quando a linha foi inserida (DTHR_INCLUSAO); null se o banco não tem o valor. */
  criadoEm: Date | null;
}

export const semUso = (): Usos => ({ ...SEM_USO });

/** Itens que não são equipamentos. */
export const itensSemCatalogo = (c: Pick<Categoria, "usos" | "equipamentos">): number =>
  Math.max(0, c.usos.itens - c.equipamentos);

export function nomeDeCategoriaValido(nome: string): string {
  const aparado = nome?.trim();
  if (!aparado) throw new Error("Categoria: o nome não pode ser vazio.");
  return aparado;
}
