import { describe, expect, it } from 'vitest';
import { parseMultaJurosEntrada } from '../src/data/jurosDescontoDuplicatasRepository.js';

describe('parseMultaJurosEntrada', () => {
  it('aceita número maior ou igual a zero e arredonda em centavos', () => {
    expect(parseMultaJurosEntrada(0)).toEqual({ ok: true, valor: 0 });
    expect(parseMultaJurosEntrada('31,395')).toEqual({ ok: true, valor: 31.4 });
    expect(parseMultaJurosEntrada(31.39)).toEqual({ ok: true, valor: 31.39 });
  });

  it('campo vazio vira nulo', () => {
    expect(parseMultaJurosEntrada('')).toEqual({ ok: true, valor: null });
    expect(parseMultaJurosEntrada('   ')).toEqual({ ok: true, valor: null });
    expect(parseMultaJurosEntrada(null)).toEqual({ ok: true, valor: null });
  });

  it('rejeita negativo e texto inválido', () => {
    expect(parseMultaJurosEntrada(-1).ok).toBe(false);
    expect(parseMultaJurosEntrada('abc').ok).toBe(false);
  });
});
