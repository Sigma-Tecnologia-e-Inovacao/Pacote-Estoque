import { z } from "zod";
import { MOTIVOS_ENTRADA, MOTIVOS_SAIDA, MOTIVOS_SAIDA_PROJETO, TIPOS_MOVIMENTACAO } from "@/lib/server/dominio/movimentacao";
import { AGRUPAMENTOS_RESUMO, GRUPOS_RESUMO } from "@/lib/server/dominio/resumo";
import { DIRECOES, esquemaDePagina } from "@/lib/server/paginacao/pagina";
import { ORDENS_MOVIMENTACAO } from "@/lib/server/repositorios/movimentacoes";

/** Validação dos corpos e consultas das movimentações (porte dos DTOs da develop). Estritos: propriedade desconhecida é 400. */

const texto = (campo: string, max: number) =>
  z.string({ invalid_type_error: `${campo} deve ser um texto.` }).max(max, `${campo} deve ter no máximo ${max} caracteres.`);

const inteiro = (campo: string) => z.number({ invalid_type_error: `${campo} deve ser um número inteiro.` }).int(`${campo} deve ser um número inteiro.`);

/** Quantidade: de 0,001 a 999999999, com até 3 casas (a regra da fração por unidade é do domínio, na transação). */
const quantidade = z
  .number({ invalid_type_error: "quantidade deve ser um número." })
  .finite("quantidade deve ser um número.")
  .min(0.001, "quantidade deve ser maior que zero.")
  .max(999999999, "quantidade não pode ser maior que 999999999.")
  .refine((v) => Math.abs(v * 1000 - Math.round(v * 1000)) < 1e-6, { message: "quantidade deve ter no máximo 3 casas decimais." });

const volume = inteiro("volume").min(0, "volume não pode ser negativo.").max(999999999, "volume não pode ser maior que 999999999.");

/** O endereço de onde o saldo sai ou onde entra (id do local). Opcional: ver NovaMovimentacao.localizacaoId. */
const localizacaoId = z.number({ invalid_type_error: "localizacaoId deve ser um número inteiro." }).int("localizacaoId deve ser um número inteiro.").min(1, "localizacaoId inválido.");

const comunsDoLancamento = {
  quantidade,
  localizacaoId: localizacaoId.optional(),
  volume: volume.optional(),
  responsavel: texto("responsavel", 120).optional(),
  observacao: z.string({ invalid_type_error: "observacao deve ser um texto." }).optional(),
  /** Ignorado: o servidor usa o nome do usuário logado. */
  usuario: texto("usuario", 120).optional(),
};

const motivo = <T extends readonly [string, ...string[]]>(valores: T) =>
  z.enum(valores, { errorMap: () => ({ message: `motivo deve ser um de: ${valores.join(", ")}.` }) });

export const esquemaDeEntrada = z
  .object({
    itemId: inteiro("itemId"),
    motivo: motivo(MOTIVOS_ENTRADA),
    projetoId: inteiro("projetoId").optional(),
    documento: texto("documento", 80).optional(),
    ...comunsDoLancamento,
  })
  .strict();

export const esquemaDeSaida = z
  .object({
    itemId: inteiro("itemId"),
    motivo: motivo(MOTIVOS_SAIDA),
    projetoId: inteiro("projetoId").optional(),
    documento: texto("documento", 80).optional(),
    destino: texto("destino", 200).optional(),
    ...comunsDoLancamento,
  })
  .strict();

export const esquemaDeEntradaNoProjeto = z
  .object({
    documento: texto("documento", 80).optional(),
    quantidade,
    localizacaoId: localizacaoId.optional(),
    volume: volume.optional(),
    responsavel: texto("responsavel", 120).optional(),
    observacao: z.string({ invalid_type_error: "observacao deve ser um texto." }).optional(),
  })
  .strict();

export const esquemaDeSaidaDoProjeto = z
  .object({
    motivo: motivo(MOTIVOS_SAIDA_PROJETO),
    destino: texto("destino", 200).optional(),
    quantidade,
    localizacaoId: localizacaoId.optional(),
    volume: volume.optional(),
    responsavel: texto("responsavel", 120).optional(),
    observacao: z.string({ invalid_type_error: "observacao deve ser um texto." }).optional(),
  })
  .strict();

// ── consultas ───────────────────────────────────────────────────────────────────────────────────

const inteiroDaQuery = (campo: string) =>
  z.coerce.number({ invalid_type_error: `${campo} deve ser um número inteiro.` }).int(`${campo} deve ser um número inteiro.`);

/** `semEndereco=true|false` na query. */
const booleanoDaQuery = (campo: string) =>
  z.enum(["true", "false"], { errorMap: () => ({ message: `${campo} deve ser true ou false.` }) }).transform((v) => v === "true");

const ISO_8601 = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/;

/** ISO 8601 estrito: um dia ("2026-10-14") ou um instante; data impossível ("2026-02-31") é recusada. */
const iso8601 = (campo: string) =>
  z.string().refine(
    (v) => {
      if (!ISO_8601.test(v)) return false;
      const data = new Date(v);
      if (Number.isNaN(data.getTime())) return false;
      return v.length > 10 || data.toISOString().slice(0, 10) === v;
    },
    { message: `${campo} deve ser uma data ISO 8601 (AAAA-MM-DD ou com hora).` },
  );

/** Nome de fuso IANA que o runtime conhece (ex.: America/Sao_Paulo). */
const fusoHorario = z.string().refine(
  (v) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: v });
      return true;
    } catch {
      return false;
    }
  },
  { message: "fusoHorario deve ser um fuso IANA válido (ex.: America/Sao_Paulo)." },
);

const direcao = z.enum(DIRECOES, { errorMap: () => ({ message: "direcao deve ser asc ou desc." }) });
const ordenarPor = z.enum(ORDENS_MOVIMENTACAO, { errorMap: () => ({ message: `ordenarPor deve ser um de: ${ORDENS_MOVIMENTACAO.join(", ")}.` }) });

export const esquemaDeListaDeMovimentacoes = esquemaDePagina
  .extend({
    itemId: inteiroDaQuery("itemId").optional(),
    tipo: z.enum(TIPOS_MOVIMENTACAO, { errorMap: () => ({ message: "tipo deve ser ENTRADA, SAIDA ou TRANSFERENCIA." }) }).optional(),
    projetoId: inteiroDaQuery("projetoId").optional(),
    categoriaId: inteiroDaQuery("categoriaId").optional(),
    notaFiscal: texto("notaFiscal", 60).optional(),
    localizacao: texto("localizacao", 120).optional(),
    localizacaoId: inteiroDaQuery("localizacaoId").optional(),
    semEndereco: booleanoDaQuery("semEndereco").optional(),
    fusoHorario: fusoHorario.optional(),
    de: iso8601("de").optional(),
    ate: iso8601("ate").optional(),
    ordenarPor: ordenarPor.optional(),
    direcao: direcao.optional(),
  })
  .strict();

export const esquemaDoHistoricoDoItem = esquemaDePagina.extend({ ordenarPor: ordenarPor.optional(), direcao: direcao.optional() }).strict();

export const esquemaDoResumo = z
  .object({
    de: iso8601("de").optional(),
    ate: iso8601("ate").optional(),
    projetoId: inteiroDaQuery("projetoId").optional(),
    itemId: inteiroDaQuery("itemId").optional(),
    categoriaId: inteiroDaQuery("categoriaId").optional(),
    notaFiscal: texto("notaFiscal", 60).optional(),
    localizacao: texto("localizacao", 120).optional(),
    localizacaoId: inteiroDaQuery("localizacaoId").optional(),
    semEndereco: booleanoDaQuery("semEndereco").optional(),
    grupo: z.enum(GRUPOS_RESUMO, { errorMap: () => ({ message: `grupo deve ser um de: ${GRUPOS_RESUMO.join(", ")}.` }) }).optional(),
    agrupar: z.enum(AGRUPAMENTOS_RESUMO, { errorMap: () => ({ message: `agrupar deve ser um de: ${AGRUPAMENTOS_RESUMO.join(", ")}.` }) }).optional(),
    fusoHorario: fusoHorario.optional(),
  })
  .strict();
