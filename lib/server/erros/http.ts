/**
 * lib/server/erros/http.ts
 * Erro com resposta HTTP definida: o que a develop lançava como `HttpException` do Nest. O corpo
 * da resposta tem o MESMO formato da develop, para as telas e os testes portados não mudarem:
 *
 *   { statusCode, path, timestamp, error, message, ...campos }
 *
 * - corpo em texto vira `{ message, error: "<texto padrão do status>" }`;
 * - corpo em objeto (ex.: o 409 de saldo insuficiente, com `error: "SALDO_INSUFICIENTE"` e o
 *   saldo atual) é espalhado no nível de cima, e o cliente lê `error`, `saldoAtualQuantidade`...
 *   direto, sem navegar num `message` aninhado.
 */

export type CorpoDeErro = string | (Record<string, unknown> & { message?: unknown });

const TEXTO_DO_STATUS: Record<number, string> = {
  400: "Bad Request",
  401: "Unauthorized",
  403: "Forbidden",
  404: "Not Found",
  409: "Conflict",
  413: "Payload Too Large",
  415: "Unsupported Media Type",
  422: "Unprocessable Entity",
  429: "Too Many Requests",
  500: "Internal Server Error",
  503: "Service Unavailable",
};

export class ErroHttp extends Error {
  constructor(
    readonly status: number,
    readonly corpo: CorpoDeErro,
    /** Cabeçalhos extras da resposta (ex.: Retry-After no 429). */
    readonly cabecalhos: Record<string, string> = {},
  ) {
    super(typeof corpo === "string" ? corpo : String(corpo.message ?? corpo.error ?? status));
    this.name = "ErroHttp";
  }
}

export const requisicaoInvalida = (corpo: CorpoDeErro) => new ErroHttp(400, corpo);
export const naoAutenticado = (mensagem = "Faça login para continuar.") =>
  new ErroHttp(401, { error: "NAO_AUTENTICADO", message: mensagem });
export const acessoNegado = (mensagem = "Seu perfil não permite esta ação.", error = "ACESSO_NEGADO") =>
  new ErroHttp(403, { error, message: mensagem });
export const naoEncontrado = (corpo: CorpoDeErro) => new ErroHttp(404, corpo);
export const conflito = (corpo: CorpoDeErro) => new ErroHttp(409, corpo);
export const naoProcessavel = (corpo: CorpoDeErro) => new ErroHttp(422, corpo);
export const muitasRequisicoes = (corpo: CorpoDeErro, tentarNovamenteEmSegundos: number) =>
  new ErroHttp(429, corpo, { "Retry-After": String(Math.max(1, Math.ceil(tentarNovamenteEmSegundos))) });

/** O corpo JSON da resposta de erro (formato da develop). */
export function montarCorpoDeErro(
  status: number,
  corpo: CorpoDeErro,
  caminho: string,
  agora: Date = new Date(),
): Record<string, unknown> {
  const detalhe: Record<string, unknown> =
    typeof corpo === "string" ? { message: corpo, error: TEXTO_DO_STATUS[status] ?? "Error" } : { ...corpo };
  return { statusCode: status, path: caminho, timestamp: agora.toISOString(), ...detalhe };
}
