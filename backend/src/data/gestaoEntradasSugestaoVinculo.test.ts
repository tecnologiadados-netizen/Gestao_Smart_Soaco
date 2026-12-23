import { describe, expect, it } from 'vitest';
import { conhecimentoDeclarado, MANIFESTACAO_CONHECIMENTO } from './gestaoEntradasSugestaoVinculo.js';

describe('conhecimentoDeclarado', () => {
  it('reconhece a manifestação Conhecimento da operação do Nomus', () => {
    expect(MANIFESTACAO_CONHECIMENTO).toBe(2);
    expect(conhecimentoDeclarado(2)).toBe(true);
  });

  it('não trata confirmação, desconhecimento, operação não realizada nem nota sem manifestação como conhecimento', () => {
    expect(conhecimentoDeclarado(1)).toBe(false);
    expect(conhecimentoDeclarado(3)).toBe(false);
    expect(conhecimentoDeclarado(4)).toBe(false);
    expect(conhecimentoDeclarado(null)).toBe(false);
    expect(conhecimentoDeclarado(undefined)).toBe(false);
  });
});
