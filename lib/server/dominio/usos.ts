import { ErroHttp } from "@/lib/server/erros/http";

/**
 * Quantos registros apontam para uma entrada de cadastro (categoria, projeto, localização,
 * usuário...). Define a regra de "em uso": entrada usada por itens ou movimentações nunca é
 * excluída (nem renomeada, quando o histórico é imutável): dado relacionado nunca some em silêncio.
 */
export interface Usos {
  itens: number;
  movimentacoes: number;
}

export const SEM_USO: Usos = { itens: 0, movimentacoes: 0 };

export const emUso = (usos: Usos): boolean => usos.itens + usos.movimentacoes > 0;

const plural = (n: number, singular: string, pluralForm: string) => `${n} ${n === 1 ? singular : pluralForm}`;

/** "3 itens e 5 movimentações". */
export function descreverUsos(usos: Usos): string {
  const partes: string[] = [];
  if (usos.itens > 0) partes.push(plural(usos.itens, "item", "itens"));
  if (usos.movimentacoes > 0) partes.push(plural(usos.movimentacoes, "movimentação", "movimentações"));
  return partes.join(" e ");
}

/** 409 `EM_USO` com as contagens, para a tela dizer exatamente o que depende da entrada. */
export function conflitoEmUso(rotulo: string, usos: Usos, acao: "excluir" | "renomear" = "excluir"): ErroHttp {
  const dica =
    acao === "excluir"
      ? "Para tirá-lo das listas sem apagar dados, inative-o."
      : "Para não reescrever o histórico, inative-o em vez de renomear.";
  return new ErroHttp(409, {
    error: "EM_USO",
    message: `${rotulo} está em uso por ${descreverUsos(usos)} e não pode ser ${
      acao === "excluir" ? "excluído" : "renomeado"
    }. ${dica}`,
    usos,
  });
}
