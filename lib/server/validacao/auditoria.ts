import { z } from "zod";
import { ACOES_LOG, ENTIDADES_LOG } from "@/lib/server/auditoria/evento";
import { esquemaDePagina } from "@/lib/server/paginacao/pagina";

/**
 * Data ISO 8601 estrita (com ou sem hora), como o `@IsISO8601({ strict: true })` da develop:
 * aceita `2026-10-20` e `2026-10-20T08:00:00-03:00`, recusa `2026-13-45`, `2026-02-31` e texto livre.
 */
const ISO_8601 = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/;

function dataValida(valor: string): boolean {
  if (!ISO_8601.test(valor) || Number.isNaN(new Date(valor).getTime())) return false;
  // 2026-02-31 é "válida" para o JS (vira março); a develop recusa.
  const [ano, mes, dia] = valor.slice(0, 10).split("-").map(Number);
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  return d.getUTCFullYear() === ano && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia;
}

const dataIso = (campo: string) => z.string().refine(dataValida, { message: `${campo} deve ser uma data ISO 8601 válida.` });

export const esquemaDeListaDeAuditoria = esquemaDePagina
  .extend({
  de: dataIso("de").optional(),
  ate: dataIso("ate").optional(),
  usuarioId: z.coerce
    .number({ invalid_type_error: "usuarioId deve ser um número inteiro." })
    .int("usuarioId deve ser um número inteiro.")
    .optional(),
  acao: z.enum(ACOES_LOG, { errorMap: () => ({ message: `acao deve ser um de: ${ACOES_LOG.join(", ")}.` }) }).optional(),
  entidade: z
    .enum(ENTIDADES_LOG, { errorMap: () => ({ message: `entidade deve ser um de: ${ENTIDADES_LOG.join(", ")}.` }) })
    .optional(),
  busca: z.string().max(120, "busca deve ter no máximo 120 caracteres.").optional(),
  })
  .strict();
