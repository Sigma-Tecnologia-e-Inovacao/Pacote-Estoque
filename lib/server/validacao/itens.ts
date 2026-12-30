import { z } from "zod";
import { STATUS_ITEM } from "@/lib/server/dominio/item";
import { TAMANHOS_DO_ITEM } from "@/lib/server/dominio/item";
import { ORDENS_ITEM } from "@/lib/server/repositorios/itens";
import { DIRECOES, esquemaDePagina } from "@/lib/server/paginacao/pagina";

/**
 * Validação dos corpos e das consultas de item (porte dos DTOs da mesclagem anterior). Estritos:
 * propriedade desconhecida, como `quantidade` ou `volume` num PATCH, é 400 (o saldo só muda por
 * movimentação).
 */

/** Número com no máximo `casas` casas decimais, entre `min` e `max` (os `@IsNumber({ maxDecimalPlaces })` da develop). */
const numero = (campo: string, casas: number, min: number, max: number) =>
  z
    .number({ invalid_type_error: `${campo} deve ser um número.` })
    .finite(`${campo} deve ser um número.`)
    .min(min, `${campo} não pode ser menor que ${min}.`)
    .max(max, `${campo} não pode ser maior que ${max}.`)
    .refine((v) => Math.abs(v * 10 ** casas - Math.round(v * 10 ** casas)) < 1e-6, {
      message: `${campo} deve ter no máximo ${casas} casas decimais.`,
    });

const texto = (campo: string, max: number) =>
  z
    .string({ invalid_type_error: `${campo} deve ser um texto.` })
    .max(max, `${campo} deve ter no máximo ${max} caracteres.`);

const naoVazio = (campo: string, max: number) => texto(campo, max).refine((v) => v.length > 0, `${campo} não pode ficar vazio.`);

/** Texto com os espaços das pontas cortados e que não pode ficar vazio (o `@Trim()` + `@IsNotEmpty()`). */
const aparadoNaoVazio = (campo: string, max: number) =>
  z
    .string({ invalid_type_error: `${campo} deve ser um texto.` })
    .transform((t) => t.trim())
    .pipe(z.string().min(1, `${campo} não pode ficar vazio.`).max(max, `${campo} deve ter no máximo ${max} caracteres.`));

const inteiro = (campo: string) => z.number({ invalid_type_error: `${campo} deve ser um número inteiro.` }).int(`${campo} deve ser um número inteiro.`);

const idsDeProjeto = z
  .array(inteiro("projetoIds"), { invalid_type_error: "projetoIds deve ser uma lista." })
  .max(50, "projetoIds aceita no máximo 50 projetos.")
  .refine((ids) => new Set(ids).size === ids.length, "projetoIds não pode ter ids repetidos.");

const statusDoItem = z.enum(STATUS_ITEM, { errorMap: () => ({ message: `status deve ser um de: ${STATUS_ITEM.join(", ")}.` }) });

/** Os campos de catálogo do corpo (criar e alterar). */
const camposDoCatalogo = {
  noCatalogo: z.boolean({ invalid_type_error: "noCatalogo deve ser verdadeiro ou falso." }).optional(),
  slug: aparadoNaoVazio("slug", TAMANHOS_DO_ITEM.slug).optional(),
  descricaoCurta: z.union([texto("descricaoCurta", TAMANHOS_DO_ITEM.descricaoCurta), z.null()]).optional(),
  descricaoCompleta: z.union([texto("descricaoCompleta", 100000), z.null()]).optional(),
  anoLancamento: z.union([inteiro("anoLancamento").min(1900, "anoLancamento deve ser de 1900 em diante.").max(9999, "anoLancamento deve ser até 9999."), z.null()]).optional(),
  catalogoAtivo: z.boolean({ invalid_type_error: "catalogoAtivo deve ser verdadeiro ou falso." }).optional(),
  destaque: z.boolean({ invalid_type_error: "destaque deve ser verdadeiro ou falso." }).optional(),
  ordemDestaque: inteiro("ordemDestaque").min(0, "ordemDestaque não pode ser negativa.").max(TAMANHOS_DO_ITEM.ordemDestaqueMaxima, `ordemDestaque deve ser até ${TAMANHOS_DO_ITEM.ordemDestaqueMaxima}.`).optional(),
};

/** `usuario` é ignorado (o autor é quem está logado); só é aceito por compatibilidade. */
const usuarioIgnorado = texto("usuario", 120).optional();

export const esquemaDeNovoItem = z
  .object({
    codigo: aparadoNaoVazio("codigo", 40),
    descricao: aparadoNaoVazio("descricao", 255),
    categoriaId: inteiro("categoriaId"),
    np: aparadoNaoVazio("np", 40).optional(),
    numeroSerie: texto("numeroSerie", 80).optional(),
    fabricante: texto("fabricante", 120).optional(),
    modelo: texto("modelo", 120).optional(),
    unidade: aparadoNaoVazio("unidade", 20),
    estoqueMinimo: numero("estoqueMinimo", 3, 0, 999999999).optional(),
    valorUnitario: numero("valorUnitario", 2, 0, 9999999999).optional(),
    localizacao: texto("localizacao", 120).optional(),
    localizacaoId: z.union([inteiro("localizacaoId"), z.null()]).optional(),
    projetoId: inteiro("projetoId").optional(),
    projetoIds: idsDeProjeto.optional(),
    status: statusDoItem.optional(),
    observacao: z.string({ invalid_type_error: "observacao deve ser um texto." }).optional(),
    notaFiscal: aparadoNaoVazio("notaFiscal", 60).optional(),
    usuario: usuarioIgnorado,
    ...camposDoCatalogo,
  })
  .strict();

export const esquemaDeAlteracaoDeItem = z
  .object({
    codigo: aparadoNaoVazio("codigo", 40).optional(),
    descricao: aparadoNaoVazio("descricao", 255).optional(),
    categoriaId: inteiro("categoriaId").optional(),
    np: z.union([aparadoNaoVazio("np", 40), z.null()]).optional(),
    numeroSerie: z.union([texto("numeroSerie", 80), z.null()]).optional(),
    fabricante: z.union([texto("fabricante", 120), z.null()]).optional(),
    modelo: z.union([texto("modelo", 120), z.null()]).optional(),
    unidade: aparadoNaoVazio("unidade", 20).optional(),
    estoqueMinimo: z.union([numero("estoqueMinimo", 3, 0, 999999999), z.null()]).optional(),
    valorUnitario: z.union([numero("valorUnitario", 2, 0, 9999999999), z.null()]).optional(),
    localizacao: z.union([texto("localizacao", 120), z.null()]).optional(),
    localizacaoId: z.union([inteiro("localizacaoId"), z.null()]).optional(),
    projetoId: z.union([inteiro("projetoId"), z.null()]).optional(),
    projetoIds: idsDeProjeto.optional(),
    status: statusDoItem.optional(),
    observacao: z.union([z.string({ invalid_type_error: "observacao deve ser um texto." }), z.null()]).optional(),
    notaFiscal: z.union([aparadoNaoVazio("notaFiscal", 60), z.null()]).optional(),
    usuario: usuarioIgnorado,
    ...camposDoCatalogo,
  })
  .strict();

const booleanoDaQuery = (campo: string) =>
  z.enum(["true", "false"], { errorMap: () => ({ message: `${campo} deve ser true ou false.` }) }).transform((v) => v === "true");

const inteiroDaQuery = (campo: string) =>
  z.coerce.number({ invalid_type_error: `${campo} deve ser um número inteiro.` }).int(`${campo} deve ser um número inteiro.`);

export const esquemaDeListaDeItens = esquemaDePagina
  .extend({
    busca: texto("busca", 100).optional(),
    notaFiscal: texto("notaFiscal", 60).optional(),
    numeroSerie: texto("numeroSerie", 80).optional(),
    categoriaId: inteiroDaQuery("categoriaId").optional(),
    projetoId: inteiroDaQuery("projetoId").optional(),
    fornecedorCnpj: z.string({ invalid_type_error: "fornecedorCnpj deve ser um texto." }).regex(/^\d{14}$/, "fornecedorCnpj deve ter 14 dígitos (só números).").optional(),
    status: statusDoItem.optional(),
    abaixoDoMinimo: booleanoDaQuery("abaixoDoMinimo").optional(),
    ordenarPor: z.enum(ORDENS_ITEM, { errorMap: () => ({ message: `ordenarPor deve ser um de: ${ORDENS_ITEM.join(", ")}.` }) }).optional(),
    direcao: z.enum(DIRECOES, { errorMap: () => ({ message: "direcao deve ser asc ou desc." }) }).optional(),
    incluirCatalogo: booleanoDaQuery("incluirCatalogo").optional(),
    somenteCatalogo: booleanoDaQuery("somenteCatalogo").optional(),
  })
  .strict();

export const esquemaDeSaldos = z
  .object({
    itemId: inteiroDaQuery("itemId").optional(),
    categoriaId: inteiroDaQuery("categoriaId").optional(),
    incluirCatalogo: booleanoDaQuery("incluirCatalogo").optional(),
  })
  .strict();

export const esquemaDeVincularItens = z
  .object({
    itemIds: z
      .array(inteiro("itemIds"), { required_error: "itemIds é obrigatório.", invalid_type_error: "itemIds deve ser uma lista." })
      .min(1, "itemIds precisa de ao menos 1 item.")
      .max(100, "itemIds aceita no máximo 100 itens.")
      .refine((ids) => new Set(ids).size === ids.length, "itemIds não pode ter ids repetidos."),
  })
  .strict();

// naoVazio fica exportado para os esquemas das próximas etapas (movimentação, NF-e).
export { naoVazio, numero as numeroComCasas };
