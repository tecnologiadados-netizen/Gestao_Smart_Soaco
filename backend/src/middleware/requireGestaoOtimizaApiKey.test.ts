import { afterEach, describe, expect, it } from 'vitest';
import type { Request, Response } from 'express';
import { requireGestaoOtimizaApiKey } from './requireGestaoOtimizaApiKey.js';

function mockRes() {
  const estado = { statusCode: 200, body: null as unknown };
  const res = {
    status(code: number) {
      estado.statusCode = code;
      return res;
    },
    json(body: unknown) {
      estado.body = body;
      return res;
    },
  };
  return { res: res as unknown as Response, estado };
}

describe('requireGestaoOtimizaApiKey', () => {
  const original = process.env.GESTAO_OTIMIZA_API_KEY;

  afterEach(() => {
    if (original == null) delete process.env.GESTAO_OTIMIZA_API_KEY;
    else process.env.GESTAO_OTIMIZA_API_KEY = original;
  });

  it('recusa sem chave configurada', () => {
    delete process.env.GESTAO_OTIMIZA_API_KEY;
    const { res, estado } = mockRes();
    let passou = false;
    requireGestaoOtimizaApiKey({ headers: {} } as Request, res, () => {
      passou = true;
    });
    expect(passou).toBe(false);
    expect(estado.statusCode).toBe(503);
  });

  it('aceita X-Api-Key correta', () => {
    process.env.GESTAO_OTIMIZA_API_KEY = 'gso_teste';
    const { res, estado } = mockRes();
    let passou = false;
    requireGestaoOtimizaApiKey({ headers: { 'x-api-key': 'gso_teste' } } as unknown as Request, res, () => {
      passou = true;
    });
    expect(passou).toBe(true);
    expect(estado.statusCode).toBe(200);
  });

  it('recusa chave errada', () => {
    process.env.GESTAO_OTIMIZA_API_KEY = 'gso_teste';
    const { res, estado } = mockRes();
    let passou = false;
    requireGestaoOtimizaApiKey({ headers: { 'x-api-key': 'outra' } } as unknown as Request, res, () => {
      passou = true;
    });
    expect(passou).toBe(false);
    expect(estado.statusCode).toBe(401);
  });
});
