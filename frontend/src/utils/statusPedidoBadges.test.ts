import { describe, expect, it } from 'vitest';
import {
  juntarNfsVinculadas,
  linhaEstaFaturada,
  listarNfsVinculadas,
  textoNfVinculada,
} from './statusPedidoBadges';

describe('NF vinculada e faturado', () => {
  it('não marca faturado só com IPI ou valor de entrega futura', () => {
    expect(
      linhaEstaFaturada({
        'Valor Faturado Entrega Futura + IPI do item do Pedido': 265.97,
        'NF vinculada': '',
      })
    ).toBe(false);
    expect(linhaEstaFaturada({ 'NF vinculada': null })).toBe(false);
  });

  it('marca faturado quando há número de NF', () => {
    const row = { 'NF vinculada': '90844' };
    expect(linhaEstaFaturada(row)).toBe(true);
    expect(textoNfVinculada(row)).toBe('90844');
  });

  it('une números repetidos de vários itens do mesmo PD', () => {
    expect(listarNfsVinculadas('120, 120, 85')).toEqual(['120', '85']);
    expect(juntarNfsVinculadas(['120, 85', '85', '300', '', null])).toBe('120, 85, 300');
  });
});
