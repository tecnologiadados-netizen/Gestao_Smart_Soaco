import { describe, expect, it } from 'vitest';
import {
  descricaoTemParcelamentoSimplesShop9Dre,
  ehLancamentoSimplesNacionalShop9Dre,
  ehPlanoDividaFederalShop9Dre,
  ehPlanoSimplesNacionalShop9Dre,
  forcarPathKeySimplesNacionalShop9Dre,
} from './dreShop9SaidasUtils.js';

describe('dreShop9SaidasUtils — Simples Nacional / Dívida Federal', () => {
  it('reconhece plano Simples Nacional pelo nome', () => {
    expect(ehPlanoSimplesNacionalShop9Dre('Imposto - Simples Nacional')).toBe(true);
    expect(ehPlanoSimplesNacionalShop9Dre('Dívida Federal')).toBe(false);
  });

  it('reconhece Dívida Federal ignorando acento', () => {
    expect(ehPlanoDividaFederalShop9Dre('Dívida Federal')).toBe(true);
    expect(ehPlanoDividaFederalShop9Dre('DIVIDA FEDERAL')).toBe(true);
    expect(ehPlanoDividaFederalShop9Dre('Simples Nacional')).toBe(false);
  });

  it('reconhece PARCELAMENTO SIMPLES na descrição', () => {
    expect(descricaoTemParcelamentoSimplesShop9Dre('PARCELAMENTO SIMPLES 03/2026')).toBe(true);
    expect(descricaoTemParcelamentoSimplesShop9Dre('obs: parcelamento simples')).toBe(true);
    expect(descricaoTemParcelamentoSimplesShop9Dre('OUTRO PARCELAMENTO')).toBe(false);
    expect(descricaoTemParcelamentoSimplesShop9Dre(null)).toBe(false);
  });

  it('força 4.14 só em Dívida Federal + PARCELAMENTO SIMPLES', () => {
    expect(
      forcarPathKeySimplesNacionalShop9Dre('Dívida Federal', 'PARCELAMENTO SIMPLES'),
    ).toBe(true);
    expect(forcarPathKeySimplesNacionalShop9Dre('Dívida Federal', 'sem marca')).toBe(false);
    expect(
      forcarPathKeySimplesNacionalShop9Dre('Simples Nacional', 'PARCELAMENTO SIMPLES'),
    ).toBe(false);
  });

  it('classifica lançamento como Simples Nacional nas duas origens', () => {
    expect(ehLancamentoSimplesNacionalShop9Dre('Simples Nacional', null)).toBe(true);
    expect(
      ehLancamentoSimplesNacionalShop9Dre('Dívida Federal', 'xxx PARCELAMENTO SIMPLES yyy'),
    ).toBe(true);
    expect(ehLancamentoSimplesNacionalShop9Dre('Dívida Federal', 'outras dívidas')).toBe(false);
  });
});
