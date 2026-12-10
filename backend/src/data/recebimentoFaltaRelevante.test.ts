import { describe, expect, it } from 'vitest';
import { faltaQuantidadeRelevante } from './recebimentoFaltaRelevante.js';

describe('falta relevante da conferência física', () => {
  it('trata 20% a menos como relevante', () => {
    expect(faltaQuantidadeRelevante(8, 10, 20)).toBe(true);
  });

  it('trata 20% a mais como divergência sem ser relevante', () => {
    expect(faltaQuantidadeRelevante(12, 10, 20)).toBe(false);
  });

  it('trata falta abaixo do percentual como não relevante', () => {
    expect(faltaQuantidadeRelevante(9, 10, 20)).toBe(false);
  });
});
