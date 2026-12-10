import { describe, expect, it } from 'vitest';
import type { DoubleCheckInComparativoLinha } from '../data/doubleCheckInRepository.js';
import {
  criterioAvaliacaoDoAceite,
  criteriosDaConferencia,
  montarEmailAvaliacaoFornecedor,
  observacaoAvaliacaoConferencia,
} from './doubleCheckInAvaliacaoFornecedor.js';

describe('critério da avaliação no aceite documental', () => {
  it('marca qualidade quando a quantidade está fora do limiar', () => {
    expect(criterioAvaliacaoDoAceite('qtde', 'real')).toBe('qualidade');
  });

  it('não marca quantidade que ficou dentro do limiar', () => {
    expect(criterioAvaliacaoDoAceite('qtde', 'benigna')).toBeNull();
  });

  it('marca documentação só quando IPI, condição ou valor unitário são reais', () => {
    expect(criterioAvaliacaoDoAceite('ipi', 'real')).toBe('documentacao');
    expect(criterioAvaliacaoDoAceite('condicao_pagamento', 'benigna')).toBeNull();
    expect(criterioAvaliacaoDoAceite('valor_unitario', 'real')).toBe('documentacao');
    expect(criterioAvaliacaoDoAceite('ipi', 'benigna')).toBeNull();
  });
});

describe('critérios reunidos na confirmação', () => {
  it('junta quantidade e documentação reais aceitas e ignora a benigna', () => {
    const base = {
      idItemDocumentoEstoque: 1,
      idItemPedidoCompra: 2,
      entradaPorPeso: false,
      qtdeNF: 10,
      qtdePC: 4,
      valorUnitarioNF: 30,
      valorUnitarioPC: 25,
      divergQtde: true,
      divergValorUnitario: true,
      divergIpi: false,
      divergCondicaoPagamento: true,
    } as DoubleCheckInComparativoLinha;
    const criterios = criteriosDaConferencia(
      [base],
      [
        {
          idItemDocumentoEstoque: 1,
          idItemPedidoCompra: 2,
          campo: 'qtde',
          decisao: 'aceita',
          vigente: true,
          justificativaCodigo: 'falta',
        },
        {
          idItemDocumentoEstoque: 1,
          idItemPedidoCompra: 2,
          campo: 'valor_unitario',
          decisao: 'aceita',
          vigente: true,
          justificativaCodigo: 'preco',
        },
        {
          idItemDocumentoEstoque: 1,
          idItemPedidoCompra: 2,
          campo: 'condicao_pagamento',
          decisao: 'aceita',
          vigente: true,
          justificativaCodigo: 'arredondamento',
        },
      ]
    );
    expect(criterios.sort()).toEqual(['documentacao', 'qualidade']);
  });
});

describe('e-mail da avaliação automática', () => {
  it('usa o título com o número da avaliação e da nota', () => {
    const email = montarEmailAvaliacaoFornecedor({
      fornecedorNome: 'HIDROELETRICA - PIÇARRA',
      numeroDocumento: 'DE90028528',
      idDocumento: 198908,
      idAvaliacao: 2549598,
      campos: ['valor_unitario', 'qtde', 'ipi'],
    });
    expect(email.subject).toBe(
      'Avaliação negativa de fornecedor nº 2549598 — NF DE90028528'
    );
    expect(email.html).toContain('Valor unitário');
    expect(email.html).toContain('Quantidade');
    expect(email.html).toContain('IPI');
    expect(email.html).toContain('cid:soaco-email-logo');
  });
});

describe('observação da avaliação automática', () => {
  it('cita só os critérios, sem descrever a divergência', () => {
    expect(
      observacaoAvaliacaoConferencia('DE90028528', ['ipi', 'qtde', 'valor_unitario'])
    ).toBe(
      [
        'Avaliação gerada na confirmação da conferência do Double Check do documento DE90028528.',
        '',
        'Tivemos problema nos critérios:',
        '• Valor unitário',
        '• Quantidade',
        '• IPI',
      ].join('\n')
    );
  });
});
