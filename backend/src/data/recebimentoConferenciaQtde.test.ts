import { describe, expect, it } from 'vitest';
import { qtdeFisicaConfere, qtdeFisicaInformadaValida } from './recebimentoConferenciaRepository.js';

describe('quantidade física da conferência às cegas', () => {
  it('aceita zero quando o item não veio no físico', () => {
    expect(qtdeFisicaInformadaValida(0)).toBe(true);
    expect(qtdeFisicaConfere(0, 12)).toBe(false);
  });

  it('confirma quando a nota também está zerada', () => {
    expect(qtdeFisicaConfere(0, 0)).toBe(true);
  });

  it('rejeita vazio numérico e quantidade negativa', () => {
    expect(qtdeFisicaInformadaValida(Number.NaN)).toBe(false);
    expect(qtdeFisicaInformadaValida(-1)).toBe(false);
    expect(qtdeFisicaConfere(-1, 0)).toBe(false);
  });
});
