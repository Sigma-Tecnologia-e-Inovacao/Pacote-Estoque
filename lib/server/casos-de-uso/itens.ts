import type { NovoEventoAuditoria } from "@/lib/server/auditoria/evento";
import {
  type PreviaExclusao,
  eventoDeCriacaoDeItem,
  eventoDeEdicaoDeItem,
  eventoDeExclusaoDeItem,
  eventoDeVinculoDeItem,
} from "@/lib/server/auditoria/item";
import {
  DuplicidadeError,
  ReferenciaInvalidaError,
  UnidadeComQuantidadeFracionadaError,
  ViolacaoCheckError,
} from "@/lib/server/db/erros-oracle";
import type { FornecedorDaNota, Item } from "@/lib/server/dominio/item";
import {
  ItemInexistenteError,
  ItemJaVinculadoError,
  ItemNaoVinculadoError,
  ItemVinculadoAProjetoError,
  LocalizacaoDoItemInvalidaError,
  QuantidadeNoProjetoError,
} from "@/lib/server/dominio/item-erros";
import type { Perfil } from "@/lib/server/dominio/perfil";
import { ehFracionada } from "@/lib/server/dominio/quantidade";
import { conflito, naoEncontrado, naoProcessavel } from "@/lib/server/erros/http";
import type { Page, PageRequest } from "@/lib/server/paginacao/pagina";
import type {
  AlteracaoDeItem,
  ItemDoProjeto,
  ItemFiltro,
  NovoItem,
  RepositorioDeItens,
  SaldoFiltro,
} from "@/lib/server/repositorios/itens";
import { type DadosDeCatalogoDoItem, catalogoParaAlteracao, catalogoParaCriacao, slugDuplicado } from "./catalogo-do-item";

/**
 * Casos de uso do módulo de Item (porte de `itens.service.ts` da mesclagem anterior). Dependem só do
 * repositório. NADA aqui toca no saldo do item: ele é só de leitura para este módulo.
 */

export interface DepsDeItens {
  itens: RepositorioDeItens;
  registrar: (evento: NovoEventoAuditoria | null) => Promise<void>;
  /** Apaga um arquivo de item do disco (imagem ou manual). A falha só vai para o log. */
  removerArquivo: (nome: string) => Promise<void>;
}

/** FK de LAB_EST_ITEM para LAB_EST_CATEGORIA (a outra, para LAB_EST_PROJETO, é FK_LAB_EST_ITEM_PRJ). */
const FK_ITEM_CATEGORIA = "FK_LAB_EST_ITEM_CAT";

/** Os campos do corpo do item, com os do catálogo (a ordem de leitura é a do contrato da develop). */
export type DadosDoNovoItem = Omit<NovoItem, "noCatalogo" | "slug" | "descricaoCurta" | "descricaoCompleta" | "anoLancamento" | "catalogoAtivo" | "destaque" | "ordemDestaque"> &
  DadosDeCatalogoDoItem;
export type DadosDaAlteracaoDoItem = Omit<AlteracaoDeItem, keyof DadosDeCatalogoDoItem> & DadosDeCatalogoDoItem;

function traduzirErro(deps: DepsDeItens, erro: unknown): unknown {
  void deps;
  if (erro instanceof UnidadeComQuantidadeFracionadaError) {
    return conflito({
      error: "UNIDADE_COM_QUANTIDADE_FRACIONADA",
      message: `O item tem saldo ou movimentação fracionada: a unidade ${erro.unidade} só aceita números inteiros.`,
      unidade: erro.unidade,
    });
  }
  if (erro instanceof LocalizacaoDoItemInvalidaError) {
    return naoProcessavel({ error: erro.codigo, message: erro.mensagem });
  }
  if (erro instanceof ItemJaVinculadoError) {
    return conflito({ error: "ITEM_JA_VINCULADO", message: `O item ${erro.codigo} já está vinculado a este projeto.` });
  }
  if (erro instanceof ItemInexistenteError) return naoEncontrado(`Item "${erro.itemId}" não encontrado.`);
  if (erro instanceof ItemNaoVinculadoError) {
    return conflito({ error: "ITEM_NAO_VINCULADO", message: "Este item não está vinculado a este projeto." });
  }
  if (erro instanceof QuantidadeNoProjetoError) {
    return conflito({
      error: "QUANTIDADE_NO_PROJETO",
      message: `O item ainda tem ${erro.quantidade} ${erro.unidade} ${
        erro.projetoCodigo ? `no projeto ${erro.projetoCodigo}` : "neste projeto"
      }. Zere a quantidade com uma saída antes de desvincular.`,
      quantidadeNoProjeto: erro.quantidade,
      unidade: erro.unidade,
    });
  }
  if (erro instanceof DuplicidadeError) {
    if (erro.constraint.includes("SLUG")) return slugDuplicado();
    return erro.constraint === "UK_ITM_NP"
      ? conflito({ error: "NP_DUPLICADO", message: "Este número de patrimônio já está em uso." })
      : conflito({ error: "CODIGO_DUPLICADO", message: "Já existe um item com este código." });
  }
  // A checagem de saldo em `atualizarItem` lê o item sem trava. Se uma entrada passar no meio, o
  // CHECK do banco é quem segura: responde com o mesmo erro de negócio, em vez de um 500.
  if (erro instanceof ViolacaoCheckError && erro.constraint === "CK_ITM_NP_UNIDADE") {
    return conflito({
      error: "ITEM_UNIDADE_UNICA",
      message: "Item com patrimônio (NP) é unidade única: o saldo do item é maior que 1.",
    });
  }
  if (erro instanceof ReferenciaInvalidaError) {
    const categoria = erro.constraint === FK_ITEM_CATEGORIA;
    return naoProcessavel({
      error: categoria ? "CATEGORIA_INEXISTENTE" : "PROJETO_INEXISTENTE",
      message: categoria ? "A categoria informada não existe." : "O projeto informado não existe.",
    });
  }
  return erro;
}

/** O que a exclusão do item apagaria, e se algo a bloqueia. */
export async function previaDeExclusaoDoItem(deps: DepsDeItens, id: number): Promise<PreviaExclusao> {
  const previa = await deps.itens.previaExclusao(id);
  if (!previa) throw naoEncontrado(`Item "${id}" não encontrado.`);
  return previa;
}

/**
 * Exclui o item com o histórico (ADR 0008). A parte do banco é UMA transação (tudo ou nada). Só
 * DEPOIS do commit os arquivos são removidos: se a transação falha nada se perde, e um arquivo que
 * não pôde ser removido só vai para o log (o item já foi; o arquivo órfão é inofensivo e está nomeado
 * no registro de auditoria).
 */
export async function excluirItem(deps: DepsDeItens, id: number, quem: { id: number; nome: string }): Promise<void> {
  let apagado: PreviaExclusao | null;
  try {
    apagado = await deps.itens.excluirComHistorico(id, quem, eventoDeExclusaoDeItem);
  } catch (erro) {
    if (erro instanceof ItemVinculadoAProjetoError) {
      const lista = erro.projetos
        .filter((p) => p.bloqueia)
        .map((p) => p.codigo)
        .join(", ");
      throw conflito({
        error: "ITEM_VINCULADO_A_PROJETO",
        message: `O item está vinculado a projeto(s): ${lista}. Remova o vínculo antes de excluir; nada foi apagado.`,
        projetos: erro.projetos,
      });
    }
    throw erro;
  }
  if (!apagado) throw naoEncontrado(`Item "${id}" não encontrado.`);
  for (const arquivo of [apagado.imagemArquivo, apagado.manualArquivo]) {
    if (!arquivo) continue;
    try {
      await deps.removerArquivo(arquivo);
    } catch (erro) {
      console.warn(
        JSON.stringify({
          nivel: "aviso",
          msg: `Item ${apagado.codigo} excluído, mas o arquivo "${arquivo}" não pôde ser removido`,
          erro: erro instanceof Error ? erro.message : String(erro),
        }),
      );
    }
  }
}

export function listarItens(deps: DepsDeItens, filtro: ItemFiltro, pagina: PageRequest): Promise<Page<Item>> {
  return deps.itens.listar(filtro, pagina);
}

/** Saldo atual dos itens que não estão baixados, do maior para o menor. */
/** Os emitentes de NF-e importadas (as opções do filtro Fornecedor da lista de itens). */
export function fornecedoresDasNotas(deps: DepsDeItens): Promise<FornecedorDaNota[]> {
  return deps.itens.fornecedoresDasNotas();
}

export function saldosDosItens(deps: DepsDeItens, filtro: SaldoFiltro): Promise<Item[]> {
  return deps.itens.saldos(filtro);
}

export async function buscarItem(deps: DepsDeItens, id: number): Promise<Item> {
  const item = await deps.itens.buscarPorId(id);
  if (!item) throw naoEncontrado(`Item "${id}" não encontrado.`);
  return item;
}

/** Um estoque mínimo fracionado só cabe numa unidade que aceita fração (ADR 0014). */
async function conferirEstoqueMinimo(deps: DepsDeItens, estoqueMinimo: number | null | undefined, unidade: string): Promise<void> {
  if (estoqueMinimo !== null && estoqueMinimo !== undefined && ehFracionada(estoqueMinimo) && !(await deps.itens.unidadeFracionavel(unidade))) {
    throw naoProcessavel({
      error: "QUANTIDADE_FRACIONADA_NAO_PERMITIDA",
      message: `A unidade ${unidade} só aceita estoque mínimo inteiro.`,
      unidade,
    });
  }
}

const CAMPOS_DO_CATALOGO = ["noCatalogo", "slug", "descricaoCurta", "descricaoCompleta", "anoLancamento", "catalogoAtivo", "destaque", "ordemDestaque"] as const;

function separar<T extends DadosDeCatalogoDoItem>(dados: T): { cadastro: Omit<T, keyof DadosDeCatalogoDoItem>; catalogo: DadosDeCatalogoDoItem } {
  const catalogo: DadosDeCatalogoDoItem = {};
  const cadastro = { ...dados } as Record<string, unknown>;
  for (const campo of CAMPOS_DO_CATALOGO) {
    if (dados[campo] !== undefined) (catalogo as Record<string, unknown>)[campo] = (dados as DadosDeCatalogoDoItem)[campo];
    delete cadastro[campo];
  }
  return { cadastro: cadastro as Omit<T, keyof DadosDeCatalogoDoItem>, catalogo };
}

export async function criarItem(deps: DepsDeItens, dados: DadosDoNovoItem, ator: { perfil: Perfil }): Promise<Item> {
  const { cadastro, catalogo: dadosDoCatalogo } = separar(dados);
  await conferirEstoqueMinimo(deps, cadastro.estoqueMinimo, cadastro.unidade);
  const catalogo = await catalogoParaCriacao(deps.itens, dadosDoCatalogo, {
    descricao: cadastro.descricao,
    categoriaId: cadastro.categoriaId,
    perfil: ator.perfil,
    fabricante: cadastro.fabricante,
    modelo: cadastro.modelo,
  });

  let criado: Item;
  try {
    criado = await deps.itens.criar({ ...cadastro, ...catalogo });
  } catch (erro) {
    throw traduzirErro(deps, erro);
  }
  await deps.registrar(eventoDeCriacaoDeItem(criado));
  // Um registro "Vinculado" por projeto em que o item nasceu, como quando ligado pelo projeto.
  for (const projeto of criado.projetos) await deps.registrar(eventoDeVinculoDeItem(criado, projeto, true));
  return criado;
}

export async function atualizarItem(deps: DepsDeItens, id: number, dados: DadosDaAlteracaoDoItem, ator: { perfil: Perfil }): Promise<Item> {
  const { cadastro, catalogo: dadosDoCatalogo } = separar(dados);
  const atual = await buscarItem(deps, id);

  const catalogo = await catalogoParaAlteracao(
    deps.itens,
    dadosDoCatalogo,
    {
      id,
      noCatalogo: atual.noCatalogo,
      categoriaId: atual.categoria.id,
      ficha: atual.catalogo
        ? {
            descricaoCurta: atual.catalogo.descricaoCurta,
            descricaoCompleta: atual.catalogo.descricaoCompleta,
            anoLancamento: atual.catalogo.anoLancamento,
          }
        : null,
    },
    cadastro.categoriaId ?? atual.categoria.id,
    {
      descricao: cadastro.descricao ?? atual.descricao,
      fabricante: cadastro.fabricante !== undefined ? cadastro.fabricante : atual.fabricante,
      modelo: cadastro.modelo !== undefined ? cadastro.modelo : atual.modelo,
      mudou: cadastro.descricao !== undefined || cadastro.fabricante !== undefined || cadastro.modelo !== undefined,
    },
    ator.perfil,
  );

  // Frações (ADR 0014): o estoque mínimo precisa caber na unidade, e um item não vai para uma
  // unidade só de inteiros enquanto tem saldo ou movimentação fracionados.
  const unidadeResultante = cadastro.unidade ?? atual.unidade;
  if (cadastro.estoqueMinimo !== undefined || cadastro.unidade !== undefined) {
    await conferirEstoqueMinimo(deps, cadastro.estoqueMinimo === undefined ? atual.estoqueMinimo : cadastro.estoqueMinimo, unidadeResultante);
  }
  if (
    cadastro.unidade !== undefined &&
    cadastro.unidade.trim().toLowerCase() !== atual.unidade.trim().toLowerCase() &&
    !(await deps.itens.unidadeFracionavel(cadastro.unidade)) &&
    (await deps.itens.temQuantidadeFracionada(id))
  ) {
    throw traduzirErro(deps, new UnidadeComQuantidadeFracionadaError(cadastro.unidade));
  }

  // Um item com NP é unidade única: não recebe NP enquanto o saldo passa de 1 (o CHECK do banco também recusaria).
  const npResultante = cadastro.np === undefined ? atual.np : cadastro.np;
  if (npResultante !== null && atual.quantidade > 1) {
    throw conflito({ error: "ITEM_UNIDADE_UNICA", message: "Item com patrimônio (NP) é unidade única: o saldo atual é maior que 1." });
  }

  // Trocar ou limpar o projeto próprio do item o tira daquele projeto, então segue a regra de
  // desvincular: a quantidade lá precisa ser zero antes.
  if (cadastro.projetoId !== undefined && atual.projeto && cadastro.projetoId !== atual.projeto.id) {
    const noProjeto = await deps.itens.quantidadeQueFicariaSemVinculo(id, atual.projeto.id);
    if (noProjeto > 0) throw traduzirErro(deps, new QuantidadeNoProjetoError(noProjeto, atual.unidade));
  }

  let atualizado: Item | null;
  try {
    atualizado = await deps.itens.atualizar(id, { ...cadastro, ...catalogo });
  } catch (erro) {
    throw traduzirErro(deps, erro);
  }
  if (!atualizado) throw naoEncontrado(`Item "${id}" não encontrado.`);

  await deps.registrar(eventoDeEdicaoDeItem(atual, atualizado));
  // Os projetos que entraram ou saíram são registrados um a um (o registro de edição acima deixa o
  // campo "Projetos" de fora, então nada é registrado duas vezes).
  const antes = new Set(atual.projetos.map((p) => p.id));
  const depois = new Set(atualizado.projetos.map((p) => p.id));
  for (const projeto of atualizado.projetos) if (!antes.has(projeto.id)) await deps.registrar(eventoDeVinculoDeItem(atualizado, projeto, true));
  for (const projeto of atual.projetos) if (!depois.has(projeto.id)) await deps.registrar(eventoDeVinculoDeItem(atualizado, projeto, false));
  return atualizado;
}

/** Os itens ligados a um projeto, com a quantidade deles nele (derivada das movimentações). */
export async function listarItensDoProjeto(deps: DepsDeItens, projetoId: number): Promise<ItemDoProjeto[]> {
  const itens = await deps.itens.listarDoProjeto(projetoId);
  if (!itens) throw naoEncontrado(`Projeto "${projetoId}" não encontrado.`);
  return itens;
}

/**
 * Só vincula (o item pode estar em vários projetos, todos ao mesmo tempo): não cria movimentação
 * nenhuma, então a quantidade no projeto vem só das movimentações.
 */
export async function vincularItensAoProjeto(deps: DepsDeItens, projetoId: number, itemIds: number[]): Promise<Item[]> {
  let resultado;
  try {
    resultado = await deps.itens.vincularAoProjeto(itemIds, projetoId);
  } catch (erro) {
    throw traduzirErro(deps, erro);
  }
  for (const item of resultado.itens) await deps.registrar(eventoDeVinculoDeItem(item, resultado.projeto, true));
  return resultado.itens;
}

/** Recusado enquanto o item ainda tem quantidade no projeto; nunca apaga o item nem o histórico. */
export async function desvincularItemDoProjeto(deps: DepsDeItens, projetoId: number, itemId: number): Promise<Item> {
  let resultado;
  try {
    resultado = await deps.itens.desvincularDoProjeto(itemId, projetoId);
  } catch (erro) {
    throw traduzirErro(deps, erro);
  }
  if (!resultado) throw naoEncontrado(`Item "${itemId}" não encontrado.`);
  await deps.registrar(eventoDeVinculoDeItem(resultado.item, resultado.projeto, false));
  return resultado.item;
}
