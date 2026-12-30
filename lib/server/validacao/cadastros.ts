import { z } from "zod";
import type { DefinicaoDeCadastro } from "@/lib/server/dominio/cadastro";
import { USOS_DA_CATEGORIA } from "@/lib/server/dominio/categoria";
import { TAMANHO_SLUG_CATEGORIA } from "@/lib/server/dominio/slug";
import { textoAparado } from "./auth";

/** `?ativo=true|false` da query string (como o ToBoolean da develop). */
const ativoDaQuery = z
  .enum(["true", "false"], { errorMap: () => ({ message: "ativo deve ser true ou false." }) })
  .transform((v) => v === "true")
  .optional();

const buscaOpcional = (max: number) => z.string().max(max, `busca deve ter no máximo ${max} caracteres.`).optional();

const ativoDoCorpo = z.boolean({ invalid_type_error: "ativo deve ser verdadeiro ou falso." }).optional();
const fracionavelDoCorpo = z.boolean({ invalid_type_error: "fracionavel deve ser verdadeiro ou falso." }).optional();

/** Corpo de POST de fabricante, localização e unidade (a unidade aceita `fracionavel`). */
export const esquemaDeNovoCadastro = (def: DefinicaoDeCadastro) =>
  z
    .object({
      nome: textoAparado(def.nomeMax, "nome"),
      ...(def.temFracionavel ? { fracionavel: fracionavelDoCorpo } : {}),
    })
    .strict();

export const esquemaDeAlteracaoDeCadastro = (def: DefinicaoDeCadastro) =>
  z
    .object({
      nome: textoAparado(def.nomeMax, "nome").optional(),
      ativo: ativoDoCorpo,
      ...(def.temFracionavel ? { fracionavel: fracionavelDoCorpo } : {}),
    })
    .strict();

export const esquemaDeListaDeCadastro = (def: DefinicaoDeCadastro) =>
  z.object({ ativo: ativoDaQuery, busca: buscaOpcional(def.nomeMax) }).strict();

const responsavelOpcional = z.string().transform((t) => t.trim()).pipe(z.string().max(120, "responsavel deve ter no máximo 120 caracteres."));

export const esquemaDeNovoProjeto = z
  .object({
    codigo: textoAparado(40, "codigo"),
    nome: textoAparado(200, "nome"),
    responsavel: responsavelOpcional.optional(),
  })
  .strict();

export const esquemaDeAlteracaoDeProjeto = z
  .object({
    codigo: textoAparado(40, "codigo").optional(),
    nome: textoAparado(200, "nome").optional(),
    responsavel: z.union([responsavelOpcional, z.null()]).optional(),
    ativo: ativoDoCorpo,
  })
  .strict();

export const esquemaDeListaDeProjeto = z.object({ ativo: ativoDaQuery, busca: buscaOpcional(200) }).strict();

const usoDaCategoria = z.enum(USOS_DA_CATEGORIA, { errorMap: () => ({ message: `uso deve ser um de: ${USOS_DA_CATEGORIA.join(", ")}.` }) });

/** O slug só é limitado em tamanho aqui; o formato é conferido pelo caso de uso (400 com a mensagem da develop). */
const slugDoCorpo = z
  .string({ invalid_type_error: "slug deve ser um texto." })
  .transform((t) => t.trim())
  .pipe(z.string().max(TAMANHO_SLUG_CATEGORIA, `slug deve ter no máximo ${TAMANHO_SLUG_CATEGORIA} caracteres.`));

export const esquemaDeNovaCategoria = z
  .object({ nome: textoAparado(120, "nome"), slug: slugDoCorpo.optional(), uso: usoDaCategoria.optional() })
  .strict();

export const esquemaDeAlteracaoDeCategoria = z
  .object({ nome: textoAparado(120, "nome").optional(), ativo: ativoDoCorpo, slug: slugDoCorpo.optional(), uso: usoDaCategoria.optional() })
  .strict();

export const esquemaDeListaDeCategoria = z.object({ ativo: ativoDaQuery, busca: buscaOpcional(120), uso: usoDaCategoria.optional() }).strict();
