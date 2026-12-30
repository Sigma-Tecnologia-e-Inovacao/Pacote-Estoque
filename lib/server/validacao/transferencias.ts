import { z } from "zod";

/** Validação do corpo de `POST /v1/transferencias`. Estrito: propriedade desconhecida é 400. */

const inteiro = (campo: string) =>
  z.number({ invalid_type_error: `${campo} deve ser um número inteiro.` }).int(`${campo} deve ser um número inteiro.`).min(1, `${campo} inválido.`);

const quantidade = z
  .number({ invalid_type_error: "quantidade deve ser um número." })
  .finite("quantidade deve ser um número.")
  .min(0.001, "quantidade deve ser maior que zero.")
  .max(999999999, "quantidade não pode ser maior que 999999999.")
  .refine((v) => Math.abs(v * 1000 - Math.round(v * 1000)) < 1e-6, { message: "quantidade deve ter no máximo 3 casas decimais." });

const volume = z
  .number({ invalid_type_error: "volume deve ser um número inteiro." })
  .int("volume deve ser um número inteiro.")
  .min(0, "volume não pode ser negativo.")
  .max(999999999, "volume não pode ser maior que 999999999.");

export const esquemaDeTransferencia = z
  .object({
    origemId: inteiro("origemId"),
    destinoId: inteiro("destinoId"),
    observacao: z.string({ invalid_type_error: "observacao deve ser um texto." }).max(4000, "observacao deve ter no máximo 4000 caracteres.").optional(),
    itens: z
      .array(z.object({ itemId: inteiro("itemId"), quantidade, volume: volume.optional() }).strict(), { invalid_type_error: "itens deve ser uma lista." })
      .min(1, "Informe ao menos um item.")
      .max(200, "No máximo 200 itens por transferência."),
  })
  .strict();
