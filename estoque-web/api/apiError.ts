import { ResponseError } from './generated';

/**
 * Error raised by every call that goes through `callApi`. It carries what the
 * screens need to react: the HTTP status, the business error code the API
 * sends in `error` (e.g. `SALDO_INSUFICIENTE`) and the full JSON body (the
 * 409 of a stock movement brings the current balance in it).
 */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly body?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const NETWORK_MESSAGE =
  'Não foi possível falar com o servidor. Verifique a conexão e tente novamente.';

/** Joins a Nest `message`, which is a string or a list of strings. */
function readMessage(value: unknown): string | undefined {
  if (typeof value === 'string') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.filter(item => typeof item === 'string').join(' ');
  }
  return undefined;
}

/**
 * Runs a call to the generated client and turns any failure into an
 * `ApiError`, so screens handle one error shape instead of `ResponseError`
 * (HTTP failure) and `FetchError`/`TypeError` (network failure).
 */
export async function callApi<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    if (error instanceof ResponseError) {
      let body: Record<string, unknown> | undefined;
      try {
        body = (await error.response.clone().json()) as Record<string, unknown>;
      } catch {
        body = undefined;
      }
      throw new ApiError(
        readMessage(body?.message) ?? 'Não foi possível concluir a operação.',
        error.response.status,
        typeof body?.error === 'string' ? body.error : undefined,
        body,
      );
    }
    throw new ApiError(NETWORK_MESSAGE, 0);
  }
}

/** Message safe to show to the user for any thrown value. */
export function errorMessage(error: unknown): string {
  return error instanceof ApiError
    ? error.message
    : 'Não foi possível concluir a operação.';
}
