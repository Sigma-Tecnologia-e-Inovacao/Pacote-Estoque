import { z } from "zod";
import { NOME_MAX_LOCAL } from "@/lib/server/dominio/local";
import { textoAparado } from "./auth";

/**
 * Entrada das rotas da árvore de locais e dos tipos de local. Aqui só forma e tamanho; o formato do
 * código e da sigla e as regras da árvore são do domínio (422 com a mensagem do contrato).
 */

/** Tamanhos das colunas (DDL do endereçamento, etapa 1). */
export const DESCRICAO_MAX_LOCAL = 300;
export const NOME_MAX_TIPO_DE_LOCAL = 60;

const booleanoDaQuery = (campo: string) =>
  z.enum(["true", "false"], { errorMap: () => ({ message: `${campo} deve ser true ou false.` }) }).transform((v) => v === "true");

const idOpcional = (campo: string) =>
  z
    .number({ invalid_type_error: `${campo} deve ser um número.` })
    .int(`${campo} deve ser um número inteiro.`)
    .positive(`${campo} deve ser um número positivo.`)
    .nullable()
    .optional();

const descricao = z
  .string({ invalid_type_error: "descricao deve ser um texto." })
  .max(DESCRICAO_MAX_LOCAL, `descricao deve ter no máximo ${DESCRICAO_MAX_LOCAL} caracteres.`)
  .nullable()
  .optional();

const ativo = z.boolean({ invalid_type_error: "ativo deve ser verdadeiro ou falso." }).optional();

/** `GET /v1/localizacoes`: a query de hoje (ativo e busca) continua igual. */
export const esquemaDeListaDeLocais = z
  .object({
    ativo: booleanoDaQuery("ativo").optional(),
    busca: z.string().max(NOME_MAX_LOCAL, `busca deve ter no máximo ${NOME_MAX_LOCAL} caracteres.`).optional(),
  })
  .strict();

/** `GET /v1/localizacoes/arvore` e `GET /v1/local-tipos`. */
export const esquemaDeIncluirInativos = z
  .object({ incluirInativos: booleanoDaQuery("incluirInativos").optional().default("false") })
  .strict();

/** `POST /v1/localizacoes`: só `nome` continua válido (telas atuais e o app antigo). */
export const esquemaDeNovoLocal = z
  .object({
    nome: textoAparado(NOME_MAX_LOCAL, "nome"),
    paiId: idOpcional("paiId"),
    tipoId: idOpcional("tipoId"),
    codigo: z.string({ invalid_type_error: "codigo deve ser um texto." }).max(40, "codigo deve ter no máximo 40 caracteres.").optional(),
    descricao,
  })
  .strict();

/** `PATCH /v1/localizacoes/{id}`: o código nunca muda, por isso não está aqui (400 se vier). */
export const esquemaDeAlteracaoDeLocal = z
  .object({
    nome: textoAparado(NOME_MAX_LOCAL, "nome").optional(),
    descricao,
    tipoId: idOpcional("tipoId"),
    ativo,
  })
  .strict();

export const esquemaDeMoverLocal = z
  .object({
    paiId: z
      .number({ required_error: "paiId é obrigatório (use null para a raiz).", invalid_type_error: "paiId deve ser um número ou null." })
      .int("paiId deve ser um número inteiro.")
      .positive("paiId deve ser um número positivo.")
      .nullable(),
  })
  .strict();

const sigla = z.string({ invalid_type_error: "sigla deve ser um texto." }).max(10, "sigla deve ter no máximo 10 caracteres.");

export const esquemaDeNovoTipoDeLocal = z
  .object({ nome: textoAparado(NOME_MAX_TIPO_DE_LOCAL, "nome"), sigla: sigla.nullable().optional() })
  .strict();

export const esquemaDeAlteracaoDeTipoDeLocal = z
  .object({ nome: textoAparado(NOME_MAX_TIPO_DE_LOCAL, "nome").optional(), sigla: sigla.nullable().optional(), ativo })
  .strict();
