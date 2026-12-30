import { z } from "zod";
import { PERFIS } from "@/lib/server/dominio/perfil";

/** Texto com os espaços das pontas cortados (o `@Trim` da develop). */
export const textoAparado = (max: number, campo: string) =>
  z
    .string({ required_error: `${campo} é obrigatório.`, invalid_type_error: `${campo} deve ser um texto.` })
    .transform((t) => t.trim())
    .pipe(z.string().min(1, `${campo} não pode ficar vazio.`).max(max, `${campo} deve ter no máximo ${max} caracteres.`));

const senhaTexto = (campo: string) =>
  z
    .string({ required_error: `${campo} é obrigatória.`, invalid_type_error: `${campo} deve ser um texto.` })
    .min(1, `${campo} não pode ficar vazia.`)
    .max(128, `${campo} deve ter no máximo 128 caracteres.`);

export const esquemaDeLogin = z.object({
  email: z
    .string({ required_error: "email é obrigatório." })
    .min(1, "email não pode ficar vazio.")
    .max(254, "email deve ter no máximo 254 caracteres."),
  senha: senhaTexto("senha"),
}).strict();

export const esquemaDeAtualizarPerfil = z.object({
  nome: textoAparado(120, "nome").optional(),
  profissao: z
    .union([z.string().transform((t) => t.trim()).pipe(z.string().max(120, "profissao deve ter no máximo 120 caracteres.")), z.null()])
    .optional(),
}).strict();

export const esquemaDeAlterarSenha = z.object({
  senhaAtual: senhaTexto("senhaAtual"),
  novaSenha: senhaTexto("novaSenha"),
  confirmacao: senhaTexto("confirmacao"),
}).strict();

export const esquemaDePerfil = z.enum(PERFIS, { errorMap: () => ({ message: `perfil deve ser um de: ${PERFIS.join(", ")}.` }) });

const emailValido = z
  .string({ required_error: "email é obrigatório." })
  .transform((t) => t.trim())
  .pipe(z.string().email("email deve ser um e-mail válido.").max(254, "email deve ter no máximo 254 caracteres."));

const senhaNova = z
  .string({ required_error: "senha é obrigatória." })
  .min(8, "senha deve ter no mínimo 8 caracteres.")
  .max(128, "senha deve ter no máximo 128 caracteres.");

const profissaoOpcional = z.string().transform((t) => t.trim()).pipe(z.string().max(120, "profissao deve ter no máximo 120 caracteres."));

export const esquemaDeNovoUsuario = z.object({
  nome: textoAparado(120, "nome"),
  email: emailValido,
  profissao: profissaoOpcional.optional(),
  perfil: esquemaDePerfil,
  senha: senhaNova,
}).strict();

export const esquemaDeAlteracaoDeUsuario = z.object({
  nome: textoAparado(120, "nome").optional(),
  ativo: z.boolean({ invalid_type_error: "ativo deve ser verdadeiro ou falso." }).optional(),
  email: emailValido.optional(),
  profissao: z.union([profissaoOpcional, z.null()]).optional(),
  perfil: esquemaDePerfil.optional(),
  senha: senhaNova.optional(),
}).strict();

export const esquemaDeListaDeUsuarios = z.object({
  ativo: z.enum(["true", "false"], { errorMap: () => ({ message: "ativo deve ser true ou false." }) }).transform((v) => v === "true").optional(),
  busca: z.string().max(120, "busca deve ter no máximo 120 caracteres.").optional(),
}).strict();
