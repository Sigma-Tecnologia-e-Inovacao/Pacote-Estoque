import type { Usos } from "./usos";
import { type Local, caminhoDe, filhosAtivosDe } from "./local";

/**
 * Leitura dos locais (endereçamento, etapa 1): a partir da lista PLANA que o repositório devolve,
 * monta o caminho ("Armário A > Gaveta 3"), o `temFilhosAtivos` e a árvore. Funções puras: a tabela
 * de locais é pequena e é lida inteira; dado quebrado (pai ausente, ciclo) nunca trava a leitura.
 */

/** Um local como o repositório o lê: o do domínio, mais o nome do tipo e os itens que o usam. */
export interface LocalDoCadastro extends Local {
  tipoNome: string | null;
  usos: Usos;
}

/** O local pronto para a resposta plana. */
export interface VisaoDeLocal extends LocalDoCadastro {
  caminho: string;
  temFilhosAtivos: boolean;
}

/** Nó da árvore: o local plano mais os filhos. */
export interface NoDeLocal extends VisaoDeLocal {
  filhos: NoDeLocal[];
}

export const SEPARADOR_DO_CAMINHO = " > ";

/** Ordem por nome sem diferenciar maiúsculas nem acentos. */
export const compararPorNome = (a: { nome: string }, b: { nome: string }): number =>
  a.nome.localeCompare(b.nome, "pt-BR", { sensitivity: "base" }) || a.nome.localeCompare(b.nome);

export function visoesDosLocais(locais: LocalDoCadastro[]): VisaoDeLocal[] {
  return locais.map((l) => ({
    ...l,
    caminho: caminhoDe(locais, l.id)
      .map((x) => x.nome)
      .join(SEPARADOR_DO_CAMINHO),
    temFilhosAtivos: filhosAtivosDe(locais, l.id).length > 0,
  }));
}

/**
 * Só as raízes no primeiro nível, filhos aninhados e ordenados por nome. Sem `incluirInativos`, o
 * local inativo some com tudo que estiver abaixo dele. Um local cujo pai não existe vira raiz; um
 * ciclo (dado quebrado) é cortado: cada local aparece uma vez só.
 */
export function montarArvore(visoes: VisaoDeLocal[], opcoes: { incluirInativos: boolean }): NoDeLocal[] {
  const visiveis = opcoes.incluirInativos ? visoes : visoes.filter((v) => v.ativo);
  const ids = new Set(visoes.map((v) => v.id));
  const filhosPorPai = new Map<number, VisaoDeLocal[]>();
  const raizes: VisaoDeLocal[] = [];
  for (const v of visiveis) {
    if (v.paiId === null || !ids.has(v.paiId)) raizes.push(v);
    else (filhosPorPai.get(v.paiId) ?? filhosPorPai.set(v.paiId, []).get(v.paiId)!).push(v);
  }

  const usados = new Set<number>();
  const montar = (v: VisaoDeLocal): NoDeLocal => {
    usados.add(v.id);
    const filhos = (filhosPorPai.get(v.id) ?? []).filter((f) => !usados.has(f.id)).sort(compararPorNome);
    return { ...v, filhos: filhos.map(montar) };
  };
  const arvore = raizes.sort(compararPorNome).map(montar);

  // Num ciclo nenhum dos locais chega a uma raiz: entram como raízes, um por vez, sem repetir.
  if (opcoes.incluirInativos) {
    const sobra = visiveis.filter((v) => !usados.has(v.id)).sort(compararPorNome);
    for (const v of sobra) if (!usados.has(v.id)) arvore.push(montar(v));
  } else {
    const sobra = visiveis.filter((v) => !usados.has(v.id) && cicloSemRaiz(v, visoes)).sort(compararPorNome);
    for (const v of sobra) if (!usados.has(v.id)) arvore.push(montar(v));
  }
  return arvore;
}

/** Subindo pelos pais, o local volta a ele mesmo (ou a outro já visto) sem passar por inativo? */
function cicloSemRaiz(v: VisaoDeLocal, todos: VisaoDeLocal[]): boolean {
  const porId = new Map(todos.map((x) => [x.id, x]));
  const vistos = new Set<number>();
  let atual: VisaoDeLocal | undefined = v;
  while (atual) {
    if (!atual.ativo) return false;
    if (vistos.has(atual.id)) return true;
    vistos.add(atual.id);
    atual = atual.paiId === null ? undefined : porId.get(atual.paiId);
  }
  return false;
}

const semAcento = (texto: string): string =>
  (texto ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .trim();

/** Filtros da listagem plana (`?ativo`, `?busca` no nome e no código), em ordem de nome. */
export function filtrarLocais<T extends VisaoDeLocal>(visoes: T[], filtro: { ativo?: boolean; busca?: string }): T[] {
  const termo = filtro.busca ? semAcento(filtro.busca) : "";
  return visoes
    .filter((v) => filtro.ativo === undefined || v.ativo === filtro.ativo)
    .filter((v) => !termo || semAcento(v.nome).includes(termo) || semAcento(v.codigo).includes(termo))
    .sort(compararPorNome);
}
