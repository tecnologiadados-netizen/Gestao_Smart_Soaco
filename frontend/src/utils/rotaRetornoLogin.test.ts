import { afterEach, describe, expect, it } from 'vitest';
import {
  consumirRotaRetornoAposLogin,
  limparRotaRetornoAposLogin,
  salvarRotaRetornoAposLogin,
} from './rotaRetornoLogin';

afterEach(() => {
  sessionStorage.clear();
});

describe('rotaRetornoLogin', () => {
  it('guarda a rota profunda para devolver depois do login', () => {
    salvarRotaRetornoAposLogin('/usuarios', '');
    expect(consumirRotaRetornoAposLogin()).toBe('/usuarios');
  });

  it('descarta a rota no logout para o próximo login abrir a Início', () => {
    salvarRotaRetornoAposLogin('/usuarios', '');
    limparRotaRetornoAposLogin();
    expect(consumirRotaRetornoAposLogin()).toBeNull();
  });
});
