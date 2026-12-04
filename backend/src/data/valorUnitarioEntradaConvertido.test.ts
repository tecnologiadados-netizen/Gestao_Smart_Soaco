import { describe, expect, it } from 'vitest';
import {
  fatorConversaoEntrada,
  injetarValorUnitarioEntrada,
  normalizarValorUnitarioEntrada,
  sqlValorUnitarioEntradaConvertido,
} from './valorUnitarioEntradaConvertido.js';

describe('valorUnitarioEntradaConvertido', () => {
  it('carrega o fragmento SQL e injeta o placeholder', () => {
    const expr = sqlValorUnitarioEntradaConvertido();
    expect(expr).toMatch(/Case/i);
    expect(expr).toContain('qtdeConversaoPrincipal');
    expect(expr).toContain('valorUnitario / 1000');

    const sql = injetarValorUnitarioEntrada(
      'SELECT {{VALOR_UNITARIO_ENTRADA}} AS valorUnitario',
    );
    expect(sql).not.toContain('{{VALOR_UNITARIO_ENTRADA}}');
    expect(sql).toContain('qtdeConversaoPrincipal');
  });

  it('converte TN→KG pelo fator Nomus quando o total bate com qtdeInformada', () => {
    const vu = normalizarValorUnitarioEntrada({
      valorUnitario: 7263.92,
      qtde: 2151.3,
      qtdeInformada: 2.1513,
      qtdeConversaoPrincipal: 1000,
      qtdeConversaoSecundaria: 1,
      valorTotal: 15626.87,
      umItem: 'KG',
      umProduto: 'KG',
    });
    expect(vu).toBeCloseTo(7.26392, 5);
  });

  it('converte 7108.9585 R$/t para ~7.11 R$/kg (caso Double Check)', () => {
    const fator = fatorConversaoEntrada({
      qtde: 2122,
      qtdeInformada: 2.122,
      qtdeConversaoPrincipal: 1000,
      qtdeConversaoSecundaria: 1,
    });
    expect(fator).toBe(1000);

    const vu = normalizarValorUnitarioEntrada({
      valorUnitario: 7108.9585,
      qtde: 2122,
      qtdeInformada: 2.122,
      qtdeConversaoPrincipal: 1000,
      qtdeConversaoSecundaria: 1,
      valorTotal: 7108.9585 * 2.122,
      umItem: 'TONELADA',
      umProduto: 'QUILOGRAMA',
    });
    expect(vu).toBeCloseTo(7.1089585, 10);
  });

  it('não reconverte quando o preço já está na UM do estoque', () => {
    const vu = normalizarValorUnitarioEntrada({
      valorUnitario: 7.26392,
      qtde: 2151.3,
      qtdeInformada: 2.1513,
      qtdeConversaoPrincipal: 1000,
      qtdeConversaoSecundaria: 1,
      valorTotal: 7.26392 * 2151.3,
      umItem: 'KG',
      umProduto: 'KG',
    });
    expect(vu).toBeCloseTo(7.26392, 5);
  });

  it('usa fallback TN→KG por rótulo de UM quando não há qtdeInformada', () => {
    const vu = normalizarValorUnitarioEntrada({
      valorUnitario: 7263.92,
      qtde: 2151.3,
      umItem: 'TONELADA',
      umProduto: 'KG',
    });
    expect(vu).toBeCloseTo(7.26392, 5);
  });

  it('mantém exceção do grampo', () => {
    expect(
      normalizarValorUnitarioEntrada({
        valorUnitario: 100,
        qtde: 10,
        isGrampo: true,
      }),
    ).toBe(0.01);
  });

  it('não altera quando não há conversão', () => {
    const vu = normalizarValorUnitarioEntrada({
      valorUnitario: 12.5,
      qtde: 100,
      qtdeInformada: 100,
      qtdeConversaoPrincipal: 1,
      qtdeConversaoSecundaria: 1,
      valorTotal: 1250,
      umItem: 'KG',
      umProduto: 'KG',
    });
    expect(vu).toBe(12.5);
  });
});
