import { eventoDeCriacaoDeCadastro, eventoDeEdicaoDeCadastro, eventoDeExclusaoDeCadastro } from "@/lib/server/auditoria/cadastro";
import type { NovoEventoAuditoria } from "@/lib/server/auditoria/evento";
import { DuplicidadeError, ReferenciaInvalidaError } from "@/lib/server/db/erros-oracle";
import { type Categoria, type UsoDaCategoria, itensSemCatalogo, nomeDeCategoriaValido } from "@/lib/server/dominio/categoria";
import { TAMANHO_SLUG_CATEGORIA, gerarSlugUnico, slugValido } from "@/lib/server/dominio/slug";
import { SEM_USO, descreverUsos, emUso } from "@/lib/server/dominio/usos";
import { conflito, naoEncontrado, requisicaoInvalida } from "@/lib/server/erros/http";
import type { FiltroDeCategoria, RepositorioDeCategorias } from "@/lib/server/repositorios/categorias";

/**
 * Casos de uso do cadastro de Categoria (porte de `categorias.service.ts` da mesclagem anterior,
 * que estendeu o da develop com slug, uso e equipamentos do catálogo).
 *
 * As categorias são compartilhadas pelos itens do estoque e pelos equipamentos do catálogo: os
 * dois apontam para ela por id, então renomear não precisa de cascata. O slug é gerado do nome
 * quando não informado e NÃO acompanha uma renomeação (links e filtros públicos dependem dele);
 * só muda quando enviado. Excluir é recusado enquanto itens ou equipamentos usam a categoria, e o
 * `uso` não pode deixar de fora algo que já a usa.
 */

export interface DepsDeCategorias {
  categorias: RepositorioDeCategorias;
  registrar: (evento: NovoEventoAuditoria | null) => Promise<void>;
}

const CAMPOS_CATEGORIA: Record<string, string> = { nome: "Nome", ativo: "Ativo", slug: "Slug", uso: "Uso" };

const instantaneo = (c: Categoria) => ({ nome: c.nome, ativo: c.ativo, slug: c.slug, uso: c.uso });

const TENTATIVAS_DE_SLUG = 3;

function slugExplicito(slug: string | undefined): string | undefined {
  if (slug === undefined) return undefined;
  const limpo = slug.trim();
  if (!slugValido(limpo, TAMANHO_SLUG_CATEGORIA)) {
    throw requisicaoInvalida("Slug inválido: use letras minúsculas, números e hífens (até 140 caracteres).");
  }
  return limpo;
}

function traduzirErro(erro: unknown): unknown {
  if (erro instanceof DuplicidadeError) {
    return erro.constraint.includes("SLUG")
      ? conflito({ error: "CATEGORIA_SLUG_DUPLICADO", message: "Já existe uma categoria com este slug." })
      : conflito({ error: "CATEGORIA_DUPLICADA", message: "Já existe uma categoria com este nome." });
  }
  return erro;
}

function conflitoDeExclusao(c: Categoria) {
  const eq = c.equipamentos;
  const doCatalogo = eq > 0 ? ` (${eq} ${eq === 1 ? "deles é equipamento" : "deles são equipamentos"} do catálogo)` : "";
  return conflito({
    error: "EM_USO",
    message: `A categoria "${c.nome}" está em uso por ${descreverUsos(c.usos)}${doCatalogo} e não pode ser excluída. Para tirá-la das listas sem apagar dados, inative-a.`,
    usos: c.usos,
    equipamentos: eq,
  });
}

/** Mudar o `uso` não pode deixar um item ou equipamento numa categoria que não o atende mais. */
function exigirUsoCompativel(atual: Categoria, novo: UsoDaCategoria): void {
  if (novo === "ITEM" && atual.equipamentos > 0) {
    throw conflito({
      error: "USO_EM_CONFLITO",
      message: `A categoria "${atual.nome}" é usada por ${atual.equipamentos} equipamento(s) do catálogo e não pode passar a ser só de itens.`,
      equipamentos: atual.equipamentos,
    });
  }
  const semCatalogo = itensSemCatalogo(atual);
  if (novo === "EQUIPAMENTO" && semCatalogo > 0) {
    throw conflito({
      error: "USO_EM_CONFLITO",
      message: `A categoria "${atual.nome}" é usada por ${semCatalogo} item(ns) de estoque que não são equipamentos e não pode passar a ser só de equipamentos.`,
      itens: semCatalogo,
    });
  }
}

/** Salva com o slug explícito ou com um livre gerado do nome; repete se outra requisição pegou o slug antes. */
async function comSlug(
  deps: DepsDeCategorias,
  nome: string,
  explicito: string | undefined,
  salvar: (slug: string) => Promise<Categoria>,
): Promise<Categoria> {
  for (let tentativa = 1; ; tentativa += 1) {
    const slug =
      explicito ??
      (await gerarSlugUnico(nome, (s) => deps.categorias.slugExiste(s), { max: TAMANHO_SLUG_CATEGORIA, padrao: "categoria" }));
    if (explicito && (await deps.categorias.slugExiste(explicito))) {
      throw new DuplicidadeError("UK_LAB_EST_CATEGORIA_SLUG");
    }
    try {
      return await salvar(slug);
    } catch (erro) {
      const slugRepetido = erro instanceof DuplicidadeError && erro.constraint.includes("SLUG");
      if (!slugRepetido || explicito || tentativa >= TENTATIVAS_DE_SLUG) throw erro;
    }
  }
}

export function listarCategorias(deps: DepsDeCategorias, filtro: FiltroDeCategoria): Promise<Categoria[]> {
  return deps.categorias.listar(filtro);
}

export async function criarCategoria(
  deps: DepsDeCategorias,
  dados: { nome: string; slug?: string; uso?: UsoDaCategoria },
): Promise<Categoria> {
  const nome = nomeDeCategoriaValido(dados.nome);
  const explicito = slugExplicito(dados.slug);
  const uso = dados.uso ?? "ITEM";
  try {
    const criada = await comSlug(deps, nome, explicito, (slug) => deps.categorias.criar({ nome, slug, uso }));
    await deps.registrar(eventoDeCriacaoDeCadastro("categoria", criada.id, criada.nome, instantaneo(criada)));
    return criada;
  } catch (erro) {
    throw traduzirErro(erro);
  }
}

export async function atualizarCategoria(
  deps: DepsDeCategorias,
  id: number,
  dados: { nome?: string; ativo?: boolean; slug?: string; uso?: UsoDaCategoria },
): Promise<Categoria> {
  const antes = await deps.categorias.buscarPorId(id);
  if (!antes) throw naoEncontrado(`Categoria "${id}" não encontrada.`);
  if (dados.uso !== undefined && dados.uso !== antes.uso) exigirUsoCompativel(antes, dados.uso);
  const slug = slugExplicito(dados.slug);
  try {
    if (slug && slug !== antes.slug && (await deps.categorias.slugExiste(slug, id))) {
      throw new DuplicidadeError("UK_LAB_EST_CATEGORIA_SLUG");
    }
    const atualizada = await deps.categorias.atualizar(id, {
      nome: dados.nome === undefined ? undefined : nomeDeCategoriaValido(dados.nome),
      ativo: dados.ativo,
      slug: slug && slug !== antes.slug ? slug : undefined,
      uso: dados.uso,
    });
    if (!atualizada) throw naoEncontrado(`Categoria "${id}" não encontrada.`);
    await deps.registrar(
      eventoDeEdicaoDeCadastro("categoria", atualizada.id, atualizada.nome, instantaneo(antes), instantaneo(atualizada), CAMPOS_CATEGORIA),
    );
    return atualizada;
  } catch (erro) {
    throw traduzirErro(erro);
  }
}

/** Nunca apaga categoria que itens ou equipamentos ainda usam, nem nada relacionado: responde 409 com as contagens. */
export async function excluirCategoria(deps: DepsDeCategorias, id: number): Promise<void> {
  const categoria = await deps.categorias.buscarPorId(id);
  if (!categoria) throw naoEncontrado(`Categoria "${id}" não encontrada.`);
  if (emUso(categoria.usos)) throw conflitoDeExclusao(categoria);
  try {
    await deps.categorias.remover(id);
    await deps.registrar(eventoDeExclusaoDeCadastro("categoria", id, categoria.nome));
  } catch (erro) {
    // Um item foi ligado entre a checagem e a exclusão: a mesma resposta.
    if (erro instanceof ReferenciaInvalidaError) throw conflitoDeExclusao({ ...categoria, usos: { ...SEM_USO, itens: 1 }, equipamentos: 0 });
    throw erro;
  }
}
