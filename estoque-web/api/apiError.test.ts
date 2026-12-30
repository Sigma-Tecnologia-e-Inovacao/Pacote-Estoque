import { describe, expect, it } from 'vitest';
import { httpError } from '../test/fixtures';
import { ApiError, callApi, errorMessage } from './apiError';

describe('callApi', () => {
  it('returns the value of a successful call', async () => {
    await expect(callApi(() => Promise.resolve(42))).resolves.toBe(42);
  });

  it('turns an HTTP failure into an ApiError with status, business code and body', async () => {
    const error = await callApi(() =>
      Promise.reject(
        httpError(409, {
          error: 'SALDO_INSUFICIENTE',
          message: 'Saldo insuficiente.',
          saldoAtualQuantidade: 3,
        }),
      ),
    ).catch(e => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(409);
    expect(error.code).toBe('SALDO_INSUFICIENTE');
    expect(error.message).toBe('Saldo insuficiente.');
    expect(error.body).toMatchObject({ saldoAtualQuantidade: 3 });
  });

  it('joins the list of messages of a validation error', async () => {
    const error = await callApi(() =>
      Promise.reject(
        httpError(400, {
          message: ['codigo must not be empty', 'unidade must not be empty'],
        }),
      ),
    ).catch(e => e);

    expect(error.status).toBe(400);
    expect(error.message).toBe(
      'codigo must not be empty unidade must not be empty',
    );
  });

  it('turns a network failure into an ApiError with status 0', async () => {
    const error = await callApi(() =>
      Promise.reject(new TypeError('Failed to fetch')),
    ).catch(e => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(0);
    expect(errorMessage(error)).toMatch(
      /Não foi possível falar com o servidor/,
    );
  });

  it('survives a non-JSON error body', async () => {
    const response = new Response('<html>bad gateway</html>', { status: 502 });
    const { ResponseError } = await import('./generated');

    const error = await callApi(() =>
      Promise.reject(new ResponseError(response, 'error')),
    ).catch(e => e);

    expect(error.status).toBe(502);
    expect(error.code).toBeUndefined();
  });
});
