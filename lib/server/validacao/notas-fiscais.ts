import { z } from "zod";

/** Validação dos corpos da NF-e (porte dos DTOs da develop). Estritos: propriedade desconhecida é 400. */

const inteiro = (campo: string) => z.number({ invalid_type_error: `${campo} deve ser um número inteiro.` }).int(`${campo} deve ser um número inteiro.`);

/** Texto com os espaços das pontas cortados e que não pode ficar vazio. */
const obrigatorio = (campo: string, max: number) =>
  z
    .string({ invalid_type_error: `${campo} deve ser um texto.`, required_error: `${campo} é obrigatório.` })
    .transform((t) => t.trim())
    .pipe(z.string().min(1, `${campo} não pode ficar vazio.`).max(max, `${campo} deve ter no máximo ${max} caracteres.`));

const opcional = (campo: string, max: number) =>
  z
    .string({ invalid_type_error: `${campo} deve ser um texto.` })
    .transform((t) => t.trim())
    .pipe(z.string().max(max, `${campo} deve ter no máximo ${max} caracteres.`));

const numero = (campo: string, casas: number, min: number, max: number) =>
  z
    .number({ invalid_type_error: `${campo} deve ser um número.` })
    .finite(`${campo} deve ser um número.`)
    .min(min, `${campo} não pode ser menor que ${min}.`)
    .max(max, `${campo} não pode ser maior que ${max}.`)
    .refine((v) => Math.abs(v * 10 ** casas - Math.round(v * 10 ** casas)) < 1e-6, { message: `${campo} deve ter no máximo ${casas} casas decimais.` });

const projetoIds = z.array(inteiro("projetoIds"), { invalid_type_error: "projetoIds deve ser uma lista." }).max(20, "projetoIds aceita no máximo 20 projetos.");

/** O XML da nota vai como texto no JSON; o tamanho de verdade é conferido pelo leitor (NFE_XML_LIMITE_KB). */
const xml = z.string({ invalid_type_error: "xml deve ser um texto.", required_error: "xml é obrigatório." }).min(1, "xml não pode ficar vazio.");

export const esquemaDaPrevia = z.object({ xml }).strict();

const novoItemDaNota = z
  .object({
    codigo: obrigatorio("codigo", 40),
    descricao: obrigatorio("descricao", 255),
    categoriaId: inteiro("categoriaId").optional(),
    unidade: obrigatorio("unidade", 20),
    fabricante: opcional("fabricante", 120).optional(),
    modelo: opcional("modelo", 120).optional(),
    localizacao: opcional("localizacao", 120).optional(),
    valorUnitario: numero("valorUnitario", 2, 0, 999999999).optional(),
  })
  .strict();

const linhaImportada = z
  .object({
    nItem: inteiro("nItem").min(1, "nItem deve ser de 1 em diante."),
    acao: z.enum(["CRIAR", "ENTRADA"], { errorMap: () => ({ message: "acao deve ser CRIAR ou ENTRADA." }) }),
    itemId: inteiro("itemId").optional(),
    quantidade: numero("quantidade", 3, 0.001, 999999999),
    volume: inteiro("volume").min(0, "volume não pode ser negativo.").max(999999999, "volume não pode ser maior que 999999999.").optional(),
    projetoIds: projetoIds.optional(),
    atualizarValorUnitario: z.boolean({ invalid_type_error: "atualizarValorUnitario deve ser verdadeiro ou falso." }).optional(),
    novoItem: novoItemDaNota.optional(),
  })
  .strict();

export const esquemaDaImportacao = z
  .object({
    xml,
    categoriaIdPadrao: inteiro("categoriaIdPadrao").optional(),
    projetoIds: projetoIds.optional(),
    localizacaoPadrao: opcional("localizacaoPadrao", 120).optional(),
    linhas: z
      .array(linhaImportada, { required_error: "linhas é obrigatório.", invalid_type_error: "linhas deve ser uma lista." })
      .min(1, "linhas precisa de ao menos 1 linha.")
      .max(5000, "linhas aceita no máximo 5000 linhas."),
  })
  .strict();
