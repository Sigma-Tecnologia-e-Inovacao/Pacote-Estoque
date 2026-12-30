import type { ZodType, ZodTypeDef } from "zod";
import { requisicaoInvalida } from "@/lib/server/erros/http";

/**
 * Valida a entrada de uma rota com zod (no lugar do ValidationPipe da develop). Falha dá 400 com
 * a LISTA das mensagens, no formato `{ message: string[], error: "Bad Request" }`. A mensagem cita
 * só o campo e o motivo, nunca o valor enviado (uma senha errada não pode voltar no erro).
 */
export function validar<Saida, Entrada = Saida>(esquema: ZodType<Saida, ZodTypeDef, Entrada>, dados: unknown): Saida {
  const resultado = esquema.safeParse(dados);
  if (resultado.success) return resultado.data;
  throw requisicaoInvalida({
    error: "Bad Request",
    message: resultado.error.issues.flatMap((i) => {
      // forbidNonWhitelisted da develop: propriedade que a rota não conhece é 400, não é ignorada.
      if (i.code === "unrecognized_keys") return i.keys.map((k) => `${[...i.path, k].join(".")}: propriedade não permitida.`);
      return [i.path.length ? `${i.path.join(".")}: ${i.message}` : i.message];
    }),
  });
}

/** Lê os parâmetros de query de uma URL num objeto simples (primeiro valor de cada um). */
export function queryComoObjeto(url: string): Record<string, string> {
  const saida: Record<string, string> = {};
  for (const [chave, valor] of new URL(url).searchParams) if (!(chave in saida)) saida[chave] = valor;
  return saida;
}

/** Id numérico de um segmento de rota (`/v1/usuarios/12`): inteiro positivo, senão 400. */
export function validarId(texto: string): number {
  if (!/^\d+$/.test(texto) || Number(texto) < 1 || !Number.isSafeInteger(Number(texto))) {
    throw requisicaoInvalida({ error: "Bad Request", message: "O id da rota deve ser um número inteiro positivo." });
  }
  return Number(texto);
}
