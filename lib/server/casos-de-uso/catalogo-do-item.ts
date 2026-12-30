import { type Perfil, podeAtuarComo } from "@/lib/server/dominio/perfil";
import {
  type DadosObrigatoriosDaFicha,
  anoValido,
  categoriaServeEquipamento,
  problemasDaFicha,
  textoOuNulo,
  type UsoDeCategoria,
} from "@/lib/server/dominio/ficha";
import { TAMANHO_SLUG_EQUIPAMENTO, gerarSlugUnico, slugValido } from "@/lib/server/dominio/slug";
import { acessoNegado, conflito, naoProcessavel, requisicaoInvalida } from "@/lib/server/erros/http";
import type { ColunasDeCatalogo } from "@/lib/server/repositorios/itens";

/**
 * Regras da ficha do catálogo que mora no item (`LAB_EST_ITEM`; porte de `catalogo-do-item.service`
 * da mesclagem anterior): o item é cadastrado no estoque e, com a flag `noCatalogo`, também no
 * catálogo do laboratório. O slug é gerado da descrição, é único, nunca muda sozinho e só o ADMIN
 * pode definir ou trocar (um QR impresso depende dele). Desmarcar a flag só OCULTA o equipamento: a
 * ficha, os vídeos e o modelo 3D ficam e voltam quando a flag é marcada de novo.
 */

/** O que estas regras perguntam ao repositório. */
export interface PerguntasDoCatalogo {
  slugExiste(slug: string, ignorarId?: number): Promise<boolean>;
  slugDoItem(itemId: number): Promise<string | null>;
  usoDaCategoria(categoriaId: number): Promise<UsoDeCategoria | null>;
}

/** Os campos de catálogo do corpo do item (criar e alterar). */
export interface DadosDeCatalogoDoItem {
  noCatalogo?: boolean;
  /** Só o ADMIN pode escolher; senão é gerado da descrição. */
  slug?: string;
  descricaoCurta?: string | null;
  descricaoCompleta?: string | null;
  anoLancamento?: number | null;
  catalogoAtivo?: boolean;
  destaque?: boolean;
  ordemDestaque?: number;
}

export interface ContextoDoItem {
  descricao: string;
  categoriaId: number;
  perfil: Perfil;
  fabricante?: string | null;
  modelo?: string | null;
}

/** O item como está antes de uma alteração (só o que as regras leem). */
export interface ItemAtual {
  id: number;
  noCatalogo: boolean;
  categoriaId: number;
  /** A ficha guardada no item (também enquanto fora do catálogo). */
  ficha: { descricaoCurta: string | null; descricaoCompleta: string | null; anoLancamento: number | null } | null;
}

/** Os campos de cadastro do item como ficarão depois da alteração. */
export interface DadosFinaisDoItem {
  descricao: string;
  fabricante: string | null;
  modelo: string | null;
  /** A alteração mexe em descrição, fabricante ou modelo. */
  mudou: boolean;
}

const CAMPOS_DA_FICHA = ["slug", "descricaoCurta", "descricaoCompleta", "anoLancamento", "catalogoAtivo", "destaque", "ordemDestaque"] as const;

export const slugDuplicado = () => conflito({ error: "SLUG_DUPLICADO", message: "Já existe um equipamento com este slug." });

function recusarFichaSemFlag(dados: DadosDeCatalogoDoItem): void {
  const enviados = CAMPOS_DA_FICHA.filter((campo) => dados[campo] !== undefined);
  if (enviados.length > 0) {
    throw requisicaoInvalida({
      error: "CATALOGO_SEM_FLAG",
      message: `Os campos do catálogo (${enviados.join(", ")}) só valem com noCatalogo marcado.`,
    });
  }
}

/** 400 CATALOGO_CAMPOS_OBRIGATORIOS com o mapa campo -> mensagem, quando falta algum campo obrigatório. */
function exigirCamposDaFicha(dados: DadosObrigatoriosDaFicha): void {
  const campos = problemasDaFicha(dados);
  if (Object.keys(campos).length > 0) {
    throw requisicaoInvalida({
      error: "CATALOGO_CAMPOS_OBRIGATORIOS",
      message: `Para enviar ao catálogo, corrija: ${Object.values(campos).join(" ")}`,
      campos,
    });
  }
}

function validarAno(ano: number | null | undefined): void {
  if (ano !== undefined && ano !== null && !anoValido(ano)) {
    throw requisicaoInvalida("Ano de lançamento inválido (de 1900 até o próximo ano).");
  }
}

async function exigirCategoriaDeEquipamento(perguntas: PerguntasDoCatalogo, categoriaId: number): Promise<void> {
  const uso = await perguntas.usoDaCategoria(categoriaId);
  if (!uso) throw naoProcessavel({ error: "CATEGORIA_INEXISTENTE", message: "Categoria inexistente." });
  if (!categoriaServeEquipamento(uso)) {
    throw naoProcessavel({
      error: "CATEGORIA_NAO_PERMITE_EQUIPAMENTO",
      message: "Esta categoria é só de itens de estoque: escolha uma categoria de uso EQUIPAMENTO ou AMBOS para enviar ao catálogo.",
    });
  }
}

/** Um slug escolhido pelo usuário: só ADMIN, e bem formado. `undefined` quando nenhum foi pedido. */
function slugExplicito(slug: string | undefined, perfil: Perfil): string | undefined {
  if (slug === undefined) return undefined;
  if (!podeAtuarComo(perfil, "ADMIN")) {
    throw acessoNegado("Só o administrador define ou troca o slug (trocar invalida o QR Code já impresso).", "SLUG_SO_ADMIN");
  }
  const limpo = slug.trim();
  if (!slugValido(limpo, TAMANHO_SLUG_EQUIPAMENTO)) {
    throw requisicaoInvalida("Slug inválido: use letras minúsculas, números e hífens (até 160 caracteres).");
  }
  return limpo;
}

async function exigirSlugLivre(perguntas: PerguntasDoCatalogo, slug: string, ignorarId?: number): Promise<void> {
  if (await perguntas.slugExiste(slug, ignorarId)) throw slugDuplicado();
}

const gerarSlug = (perguntas: PerguntasDoCatalogo, texto: string) =>
  gerarSlugUnico(texto, (s) => perguntas.slugExiste(s), { max: TAMANHO_SLUG_EQUIPAMENTO, padrao: "equipamento" });

/** Colunas a inserir para um item NOVO; `{}` quando ele não vai para o catálogo. */
export async function catalogoParaCriacao(
  perguntas: PerguntasDoCatalogo,
  dados: DadosDeCatalogoDoItem,
  contexto: ContextoDoItem,
): Promise<ColunasDeCatalogo> {
  if (!dados.noCatalogo) {
    recusarFichaSemFlag(dados);
    return {};
  }
  validarAno(dados.anoLancamento);
  await exigirCategoriaDeEquipamento(perguntas, contexto.categoriaId);
  exigirCamposDaFicha({
    descricao: contexto.descricao,
    fabricante: textoOuNulo(contexto.fabricante),
    modelo: textoOuNulo(contexto.modelo),
    anoLancamento: dados.anoLancamento ?? null,
    descricaoCurta: textoOuNulo(dados.descricaoCurta),
    descricaoCompleta: textoOuNulo(dados.descricaoCompleta),
  });
  const explicito = slugExplicito(dados.slug, contexto.perfil);
  const slug = explicito ?? (await gerarSlug(perguntas, contexto.descricao));
  if (explicito) await exigirSlugLivre(perguntas, explicito);
  return {
    noCatalogo: true,
    slug,
    descricaoCurta: textoOuNulo(dados.descricaoCurta),
    descricaoCompleta: textoOuNulo(dados.descricaoCompleta),
    anoLancamento: dados.anoLancamento ?? null,
    catalogoAtivo: dados.catalogoAtivo ?? true,
    destaque: dados.destaque ?? false,
    ordemDestaque: dados.ordemDestaque ?? 0,
  };
}

/**
 * Colunas a gravar quando um item é alterado. `categoriaIdFinal` é a que o item terá depois (a nova,
 * ou a atual quando não foi enviada).
 */
export async function catalogoParaAlteracao(
  perguntas: PerguntasDoCatalogo,
  dados: DadosDeCatalogoDoItem,
  atual: ItemAtual,
  categoriaIdFinal: number,
  final: DadosFinaisDoItem,
  perfil: Perfil,
): Promise<ColunasDeCatalogo> {
  const noCatalogo = dados.noCatalogo ?? atual.noCatalogo;
  if (!noCatalogo) {
    // Fora do catálogo só a flag pode mudar: a ficha fica guardada para quando voltar.
    recusarFichaSemFlag(dados);
    return dados.noCatalogo === false ? { noCatalogo: false } : {};
  }
  validarAno(dados.anoLancamento);
  const entrando = !atual.noCatalogo;
  if (entrando || categoriaIdFinal !== atual.categoriaId) await exigirCategoriaDeEquipamento(perguntas, categoriaIdFinal);

  // Campos obrigatórios: conferidos quando o item entra no catálogo ou quando a ficha ou os campos
  // que ela usa (descrição, fabricante, modelo) são tocados; uma edição só de estoque nunca tropeça neles.
  const tocouFicha = CAMPOS_DA_FICHA.some((campo) => campo !== "slug" && dados[campo] !== undefined);
  if (entrando || tocouFicha || final.mudou) {
    exigirCamposDaFicha({
      descricao: final.descricao,
      fabricante: textoOuNulo(final.fabricante),
      modelo: textoOuNulo(final.modelo),
      anoLancamento: dados.anoLancamento !== undefined ? dados.anoLancamento : (atual.ficha?.anoLancamento ?? null),
      descricaoCurta: dados.descricaoCurta !== undefined ? textoOuNulo(dados.descricaoCurta) : (atual.ficha?.descricaoCurta ?? null),
      descricaoCompleta: dados.descricaoCompleta !== undefined ? textoOuNulo(dados.descricaoCompleta) : (atual.ficha?.descricaoCompleta ?? null),
    });
  }

  const colunas: ColunasDeCatalogo = {};
  if (entrando) colunas.noCatalogo = true;
  if (dados.descricaoCurta !== undefined) colunas.descricaoCurta = textoOuNulo(dados.descricaoCurta);
  if (dados.descricaoCompleta !== undefined) colunas.descricaoCompleta = textoOuNulo(dados.descricaoCompleta);
  if (dados.anoLancamento !== undefined) colunas.anoLancamento = dados.anoLancamento;
  if (dados.catalogoAtivo !== undefined) colunas.catalogoAtivo = dados.catalogoAtivo;
  if (dados.destaque !== undefined) colunas.destaque = dados.destaque;
  if (dados.ordemDestaque !== undefined) colunas.ordemDestaque = dados.ordemDestaque;

  const guardado = await perguntas.slugDoItem(atual.id);
  const explicito = slugExplicito(dados.slug === guardado ? undefined : dados.slug, perfil);
  if (explicito) {
    await exigirSlugLivre(perguntas, explicito, atual.id);
    colunas.slug = explicito;
  } else if (!guardado) {
    // Entrando no catálogo pela primeira vez: o slug nasce da descrição.
    colunas.slug = await gerarSlug(perguntas, final.descricao);
  }
  return colunas;
}
