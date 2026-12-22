import { describe, expect, it } from 'vitest';
import { conferirTaxaTitulo, identificarModalidadeTaxa, valorTaxaEsperado } from './conciliacaoCartoesTaxa.js';
import { parseTaxaPct } from './conciliacaoCartoesTaxasRepository.js';
import { tabelaTaxasPromocional } from './conciliacaoCartoesTaxasPadrao.js';

const taxas = { vigencia: 'promocional' as const, tabela: tabelaTaxasPromocional(), atualizadoEm: null };

describe('taxa de cartão', () => {
  it('aceita percentual com vírgula', () => {
    expect(parseTaxaPct('4,5')).toBe(4.5);
    expect(parseTaxaPct('')).toBeNull();
  });

  it('arredonda o desconto esperado em centavos', () => {
    expect(valorTaxaEsperado(337.65, 5.04)).toBe(17.02);
    expect(valorTaxaEsperado(79.64, 2.9)).toBe(2.31);
  });

  it('identifica Visa parcelado 6x pela administradora', () => {
    const m = identificarModalidadeTaxa({
      tipoCartao: 'C',
      administradora: 'VISA 6X - CIELO',
      parcelaDescricao: '1/6',
    });
    expect(m).toMatchObject({ cielo: true, bandeira: 'visa', produto: 'p6' });
  });

  it('marca ok quando o Shop9 descontou a taxa promocional da modalidade', () => {
    const r = conferirTaxaTitulo({
      tipoCartao: 'C',
      administradora: 'MASTER 6X - CIELO',
      parcelaDescricao: '1/6',
      valorBruto: 337.65,
      valorTaxaShop9: 17.02,
      taxas,
    });
    expect(r.situacaoTaxa).toBe('ok');
    expect(r.taxaCadastradaPct).toBe(5.04);
    expect(r.valorTaxaEsperado).toBe(17.02);
  });

  it('usa a taxa de débito da bandeira', () => {
    const r = conferirTaxaTitulo({
      tipoCartao: 'D',
      administradora: 'ELO DEBITO - CIELO',
      parcelaDescricao: '1/1',
      valorBruto: 100,
      valorTaxaShop9: 1.21,
      taxas,
    });
    expect(r.situacaoTaxa).toBe('ok');
    expect(r.taxaCadastradaPct).toBe(1.21);
  });

  it('marca divergência negativa quando o Shop9 descontou mais que o cadastro', () => {
    const r = conferirTaxaTitulo({
      tipoCartao: 'C',
      administradora: 'VISA 1X - CIELO',
      parcelaDescricao: '1/1',
      valorBruto: 100,
      valorTaxaShop9: 4.5,
      taxas,
    });
    expect(r.situacaoTaxa).toBe('negativa');
    expect(r.taxaCadastradaPct).toBe(2.9);
  });

  it('marca divergência positiva quando o Shop9 descontou menos que o cadastro', () => {
    const r = conferirTaxaTitulo({
      tipoCartao: 'C',
      administradora: 'VISA 1X - CIELO',
      parcelaDescricao: '1/1',
      valorBruto: 100,
      valorTaxaShop9: 1.5,
      taxas,
    });
    expect(r.situacaoTaxa).toBe('positiva');
  });

  it('marca divergência negativa quando a Cielo aplicou taxa maior', () => {
    const r = conferirTaxaTitulo({
      tipoCartao: 'C',
      administradora: 'VISA 1X - CIELO',
      parcelaDescricao: '1/1',
      valorBruto: 100,
      valorTaxaShop9: 2.9,
      taxas,
      cieloTaxaPct: 3.2,
      cieloValorBruto: 100,
      cieloValorLiquido: 96.8,
    });
    expect(r.situacaoTaxa).toBe('negativa');
  });

  it('aceita taxa da Cielo com sinal negativo quando o módulo confere', () => {
    const r = conferirTaxaTitulo({
      tipoCartao: 'C',
      administradora: 'VISA 1X - CIELO',
      parcelaDescricao: '1/1',
      valorBruto: 100,
      valorTaxaShop9: 2.9,
      taxas,
      cieloTaxaPct: -2.9,
      cieloValorTaxa: -2.9,
      cieloValorBruto: 100,
      cieloValorLiquido: 97.1,
    });
    expect(r.situacaoTaxa).toBe('ok');
  });

  it('não aplica a tabela Cielo em Credishop ou PagBank', () => {
    const r = conferirTaxaTitulo({
      tipoCartao: 'C',
      administradora: 'VISA 1X - PAGBANK',
      parcelaDescricao: '1/1',
      valorBruto: 100,
      valorTaxaShop9: 3,
      taxas,
    });
    expect(r.situacaoTaxa).toBe('sem_cadastro');
  });

  it('fica sem cadastro no débito Amex, que a tabela não traz', () => {
    const r = conferirTaxaTitulo({
      tipoCartao: 'D',
      administradora: 'AMEX DEBITO - CIELO',
      parcelaDescricao: '1/1',
      valorBruto: 100,
      valorTaxaShop9: 1,
      taxas,
    });
    expect(r.situacaoTaxa).toBe('sem_cadastro');
  });
});
