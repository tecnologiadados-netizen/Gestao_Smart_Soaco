import { describe, expect, it } from 'vitest';
import {
  classificarNaturezaDivergencia,
  legendaChegadaQtdePeso,
  observacaoNaturezaDivergencia,
} from './doubleCheckInNatureza.js';

describe('classificarNaturezaDivergencia', () => {
  it('no peso, unitário maior na NF é benigno até 2% e real acima disso', () => {
    expect(
      classificarNaturezaDivergencia({
        linha: { entradaPorPeso: true, valorUnitarioNF: 7.1089585, valorUnitarioPC: 7.1015 },
        campo: 'valor_unitario',
      })
    ).toBe('benigna');
    expect(
      classificarNaturezaDivergencia({
        linha: { entradaPorPeso: true, valorUnitarioNF: 8.904, valorUnitarioPC: 8.901 },
        campo: 'valor_unitario',
      })
    ).toBe('benigna');
    expect(
      classificarNaturezaDivergencia({
        linha: { entradaPorPeso: true, valorUnitarioNF: 8.901, valorUnitarioPC: 8.904 },
        campo: 'valor_unitario',
      })
    ).toBe('benigna');
    expect(
      classificarNaturezaDivergencia({
        linha: { entradaPorPeso: true, valorUnitarioNF: 7.14, valorUnitarioPC: 7.0 },
        campo: 'valor_unitario',
      })
    ).toBe('benigna');
    expect(
      classificarNaturezaDivergencia({
        linha: { entradaPorPeso: true, valorUnitarioNF: 7.15, valorUnitarioPC: 7.0 },
        campo: 'valor_unitario',
      })
    ).toBe('real');
    expect(
      observacaoNaturezaDivergencia({
        linha: { entradaPorPeso: true, valorUnitarioNF: 7.1089585, valorUnitarioPC: 7.1015 },
        campo: 'valor_unitario',
      })
    ).toMatch(/dentro do limiar de 2%/i);
  });

  it('em unidade, preço menor é benigno e preço maior é benigno até 10%', () => {
    expect(
      classificarNaturezaDivergencia({
        linha: { valorUnitarioNF: 6.06, valorUnitarioPC: 6.16 },
        campo: 'valor_unitario',
      })
    ).toBe('benigna');
    expect(
      classificarNaturezaDivergencia({
        linha: { valorUnitarioNF: 32.66, valorUnitarioPC: 32.05 },
        campo: 'valor_unitario',
      })
    ).toBe('benigna');
    expect(
      classificarNaturezaDivergencia({
        linha: { valorUnitarioNF: 110, valorUnitarioPC: 100 },
        campo: 'valor_unitario',
      })
    ).toBe('benigna');
    expect(
      classificarNaturezaDivergencia({
        linha: { valorUnitarioNF: 110.01, valorUnitarioPC: 100 },
        campo: 'valor_unitario',
      })
    ).toBe('real');
    expect(
      observacaoNaturezaDivergencia({
        linha: { valorUnitarioNF: 32.66, valorUnitarioPC: 32.05 },
        campo: 'valor_unitario',
      })
    ).toMatch(/dentro do limiar de 10%/i);
  });

  it('com unitário maior na NF, totais dos vínculos iguais tornam benigna', () => {
    expect(
      classificarNaturezaDivergencia({
        linha: {
          valorUnitarioNF: 6.5,
          valorUnitarioPC: 5.77,
          totalVinculosNF: 2200,
          totalVinculosPC: 2200,
          descontoVinculosNF: 300,
          descontoVinculosPC: 279.5,
        },
        campo: 'valor_unitario',
      })
    ).toBe('benigna');
    expect(
      observacaoNaturezaDivergencia({
        linha: {
          valorUnitarioNF: 6.5,
          valorUnitarioPC: 5.77,
          totalVinculosNF: 2200,
          totalVinculosPC: 2200,
          descontoVinculosNF: 300,
          descontoVinculosPC: 279.5,
        },
        campo: 'valor_unitario',
      })
    ).toMatch(/totais líquidos dos vínculos iguais/i);
  });

  it('com unitário maior na NF, totais dos vínculos diferentes permanecem real', () => {
    expect(
      classificarNaturezaDivergencia({
        linha: {
          valorUnitarioNF: 6.5,
          valorUnitarioPC: 5.77,
          totalVinculosNF: 2479.5,
          totalVinculosPC: 2200,
          descontoVinculosNF: 0,
          descontoVinculosPC: 279.5,
        },
        campo: 'valor_unitario',
      })
    ).toBe('real');
  });

  it('mantém qualquer diferença de quantidade como real quando não é peso', () => {
    expect(
      classificarNaturezaDivergencia({
        linha: { qtdeNF: 1652, qtdePC: 1511.88 },
        campo: 'qtde',
      })
    ).toBe('real');
    expect(
      classificarNaturezaDivergencia({
        linha: { entradaPorPeso: false, qtdeNF: 103.77, qtdePC: 100.1 },
        campo: 'qtde',
      })
    ).toBe('real');
  });

  it('no peso, só exige o número do Otimiza quando a quantidade passa de 20%', () => {
    expect(
      classificarNaturezaDivergencia({
        linha: { entradaPorPeso: true, qtdeNF: 103.77, qtdePC: 100.1 },
        campo: 'qtde',
      })
    ).toBe('benigna');
    expect(
      classificarNaturezaDivergencia({
        linha: { entradaPorPeso: true, qtdeNF: 120, qtdePC: 100 },
        campo: 'qtde',
      })
    ).toBe('benigna');
    expect(
      classificarNaturezaDivergencia({
        linha: { entradaPorPeso: true, qtdeNF: 80, qtdePC: 100 },
        campo: 'qtde',
      })
    ).toBe('benigna');
    expect(
      classificarNaturezaDivergencia({
        linha: { entradaPorPeso: true, qtdeNF: 111, qtdePC: 100 },
        campo: 'qtde',
      })
    ).toBe('benigna');
    expect(
      classificarNaturezaDivergencia({
        linha: { entradaPorPeso: true, qtdeNF: 89, qtdePC: 100 },
        campo: 'qtde',
      })
    ).toBe('benigna');
    expect(
      classificarNaturezaDivergencia({
        linha: { entradaPorPeso: true, qtdeNF: 121, qtdePC: 100 },
        campo: 'qtde',
      })
    ).toBe('real');
    expect(
      classificarNaturezaDivergencia({
        linha: { entradaPorPeso: true, qtdeNF: 79, qtdePC: 100 },
        campo: 'qtde',
      })
    ).toBe('real');
    expect(
      classificarNaturezaDivergencia({
        linha: { entradaPorPeso: true, qtdeNF: 100, qtdePC: 50, qtdePcSoma: 95 },
        campo: 'qtde',
      })
    ).toBe('benigna');
    expect(
      observacaoNaturezaDivergencia({
        linha: { entradaPorPeso: true, qtdeNF: 103.77, qtdePC: 100.1 },
        campo: 'qtde',
      })
    ).toMatch(/dentro do limiar de 20%/i);
    expect(
      observacaoNaturezaDivergencia({
        linha: { entradaPorPeso: true, qtdeNF: 111, qtdePC: 100 },
        campo: 'qtde',
      })
    ).toMatch(/dentro do limiar de 20%/i);
    expect(
      observacaoNaturezaDivergencia({
        linha: { entradaPorPeso: true, qtdeNF: 121, qtdePC: 100 },
        campo: 'qtde',
      })
    ).toBeNull();
    expect(
      legendaChegadaQtdePeso({ entradaPorPeso: true, qtdeNF: 600, qtdePC: 800 })
    ).toBe('Chegou 25% a menos');
    expect(
      legendaChegadaQtdePeso({ entradaPorPeso: true, qtdeNF: 111, qtdePC: 100 })
    ).toBe('Chegou 11% a mais');
    expect(
      legendaChegadaQtdePeso({ entradaPorPeso: true, qtdeNF: 103.77, qtdePC: 100.1 })
    ).toBe('Chegou 3,7% a mais');
    expect(
      legendaChegadaQtdePeso({
        entradaPorPeso: true,
        qtdeNF: 100,
        qtdePC: 50,
        qtdePcSoma: 95,
      })
    ).toBe('Chegou 5,3% a mais');
    expect(
      legendaChegadaQtdePeso({ entradaPorPeso: true, qtdeNF: 100, qtdePC: 100 })
    ).toBeNull();
    expect(legendaChegadaQtdePeso({ qtdeNF: 8, qtdePC: 10 })).toBeNull();
  });

  it('considera alíquota menor benigna e alíquota maior real, sem tolerância', () => {
    expect(
      classificarNaturezaDivergencia({
        linha: {
          conferenciaIpi: 'percentual',
          aliquotaIpiNF: 3.25,
          aliquotaIpiPC: 5,
          valorIpiNF: 500,
          valorIpiPC: 0,
        },
        campo: 'ipi',
      })
    ).toBe('benigna');
    expect(
      classificarNaturezaDivergencia({
        linha: {
          conferenciaIpi: 'percentual',
          aliquotaIpiNF: 5,
          aliquotaIpiPC: 3.25,
          valorIpiNF: 0,
          valorIpiPC: 500,
        },
        campo: 'ipi',
      })
    ).toBe('real');
  });

  it('considera IPI menor benigno e IPI maior real', () => {
    expect(
      classificarNaturezaDivergencia({
        linha: { valorIpiNF: 10, valorIpiPC: 12 },
        campo: 'ipi',
      })
    ).toBe('benigna');
    expect(
      classificarNaturezaDivergencia({
        linha: { valorIpiNF: 13, valorIpiPC: 12 },
        campo: 'ipi',
      })
    ).toBe('real');
  });

  it('considera pagamento igual, maior ou até 5 dias mais curto como benigno', () => {
    expect(
      classificarNaturezaDivergencia({
        linha: { prazosDiasNF: [35, 65], prazosDiasPC: [30, 60] },
        campo: 'condicao_pagamento',
      })
    ).toBe('benigna');
    expect(
      classificarNaturezaDivergencia({
        linha: { prazosDiasNF: [25, 60], prazosDiasPC: [30, 60] },
        campo: 'condicao_pagamento',
      })
    ).toBe('benigna');
    expect(
      classificarNaturezaDivergencia({
        linha: { prazosDiasNF: [28], prazosDiasPC: [30] },
        campo: 'condicao_pagamento',
      })
    ).toBe('benigna');
    expect(
      classificarNaturezaDivergencia({
        linha: { prazosDiasNF: [24, 60], prazosDiasPC: [30, 60] },
        campo: 'condicao_pagamento',
      })
    ).toBe('real');
    expect(
      observacaoNaturezaDivergencia({
        linha: { prazosDiasNF: [25], prazosDiasPC: [30] },
        campo: 'condicao_pagamento',
      })
    ).toMatch(/5 dias antes/i);
    expect(
      observacaoNaturezaDivergencia({
        linha: { prazosDiasNF: [35], prazosDiasPC: [30] },
        campo: 'condicao_pagamento',
      })
    ).toBeNull();
  });

  it('compara o vencimento com o pedido, não o prazo a partir de bases diferentes', () => {
    expect(
      classificarNaturezaDivergencia({
        linha: {
          dataBaseParcelasNF: '2026-12-01',
          dataBaseParcelasPC: '2026-11-01',
          prazosDiasNF: [19],
          prazosDiasPC: [51],
          parcelasNF: [{ dias: 19, dataBase: '2026-12-01', dataVencimento: '2026-12-20' }],
          parcelasPC: [{ dias: 51, dataBase: '2026-11-01', dataVencimento: '2026-12-22' }],
        },
        campo: 'condicao_pagamento',
      })
    ).toBe('benigna');
    expect(
      classificarNaturezaDivergencia({
        linha: {
          dataBaseParcelasNF: '2026-10-01',
          dataBaseParcelasPC: '2026-11-20',
          prazosDiasNF: [61],
          prazosDiasPC: [20],
          parcelasNF: [{ dias: 61, dataBase: '2026-10-01', dataVencimento: '2026-12-01' }],
          parcelasPC: [{ dias: 20, dataBase: '2026-11-20', dataVencimento: '2026-12-10' }],
        },
        campo: 'condicao_pagamento',
      })
    ).toBe('real');
    expect(
      classificarNaturezaDivergencia({
        linha: {
          parcelasNF: [{ dias: 16, dataBase: '2026-12-01', dataVencimento: '2026-12-17' }],
          parcelasPC: [{ dias: 51, dataBase: '2026-11-01', dataVencimento: '2026-12-22' }],
        },
        campo: 'condicao_pagamento',
      })
    ).toBe('benigna');
    expect(
      classificarNaturezaDivergencia({
        linha: {
          parcelasNF: [{ dias: 15, dataBase: '2026-12-01', dataVencimento: '2026-12-16' }],
          parcelasPC: [{ dias: 51, dataBase: '2026-11-01', dataVencimento: '2026-12-22' }],
        },
        campo: 'condicao_pagamento',
      })
    ).toBe('real');
  });

  it('mantém real a parcela que só existe na nota', () => {
    expect(
      classificarNaturezaDivergencia({
        linha: { prazosDiasNF: [28, 30], prazosDiasPC: [30] },
        campo: 'condicao_pagamento',
      })
    ).toBe('real');
  });

  it('abona o pagamento inteiro com a justificativa de frete lançado na entrada', () => {
    expect(
      classificarNaturezaDivergencia({
        linha: { prazosDiasNF: [28, 30], prazosDiasPC: [30] },
        campo: 'condicao_pagamento',
        justificativaCodigo: 'frete_lancado_na_entrada',
      })
    ).toBe('benigna');
  });

  it('abona o pagamento quando foi pago em dinheiro e a fatura saiu equivocada', () => {
    expect(
      classificarNaturezaDivergencia({
        linha: { prazosDiasNF: [0], prazosDiasPC: [28] },
        campo: 'condicao_pagamento',
        justificativaCodigo: 'pago_em_dinheiro_fatura_equivocada',
      })
    ).toBe('benigna');
    expect(
      classificarNaturezaDivergencia({
        linha: { prazosDiasNF: [0], prazosDiasPC: [28] },
        campo: 'condicao_pagamento',
      })
    ).toBe('real');
  });

  it('abona o pagamento quando o boleto chegou fisicamente anexado na NF', () => {
    expect(
      classificarNaturezaDivergencia({
        linha: { prazosDiasNF: [0], prazosDiasPC: [28] },
        campo: 'condicao_pagamento',
        justificativaCodigo: 'boleto_fisico_anexado_nf',
      })
    ).toBe('benigna');
  });

  it('abona o pagamento quando a nota foi quitada no ato do faturamento', () => {
    expect(
      classificarNaturezaDivergencia({
        linha: { prazosDiasNF: [0], prazosDiasPC: [28] },
        campo: 'condicao_pagamento',
        justificativaCodigo: 'quitada_no_faturamento',
      })
    ).toBe('benigna');
  });

  it('classifica como benigna quando o pedido de compra não tem data base', () => {
    const linha = {
      dataBaseParcelasNF: '2026-11-26',
      dataBaseParcelasPC: null,
      prazosDiasNF: [21],
      prazosDiasPC: [] as number[],
      parcelasNF: [
        { dias: 21, dataBase: '2026-11-26', dataVencimento: '2026-12-17' },
      ],
      parcelasPC: [{ dias: null, dataBase: null, dataVencimento: '2026-12-26' }],
    };
    expect(
      classificarNaturezaDivergencia({
        linha,
        campo: 'condicao_pagamento',
      })
    ).toBe('benigna');
    expect(observacaoNaturezaDivergencia({ linha, campo: 'condicao_pagamento' })).toMatch(
      /não tem a data base/i
    );
    expect(
      classificarNaturezaDivergencia({
        linha,
        campo: 'qtde',
      })
    ).toBe('real');
  });

  it('considera benigno quando todas as parcelas da NF vencem após o prazo do PC', () => {
    expect(
      classificarNaturezaDivergencia({
        linha: { prazosDiasNF: [18, 26], prazosDiasPC: [15] },
        campo: 'condicao_pagamento',
      })
    ).toBe('benigna');
    expect(
      classificarNaturezaDivergencia({
        linha: { prazosDiasNF: [10, 26], prazosDiasPC: [15] },
        campo: 'condicao_pagamento',
      })
    ).toBe('real');
  });

  it('considera ajuste de vencimento para o próximo dia útil como benigno', () => {
    expect(
      classificarNaturezaDivergencia({
        linha: {
          prazosDiasNF: [30, 45],
          prazosDiasPC: [30, 47],
          dataBaseParcelasNF: '2026-10-07',
          dataBaseParcelasPC: '2026-10-07',
          parcelasNF: [
            { dias: 30, dataBase: '2026-10-07', dataVencimento: '2026-11-06' },
            { dias: 45, dataBase: '2026-10-07', dataVencimento: '2026-11-21' },
          ],
          parcelasPC: [
            { dias: 30, dataBase: '2026-10-07', dataVencimento: '2026-11-06' },
            { dias: 47, dataBase: '2026-10-07', dataVencimento: '2026-11-23' },
          ],
        },
        campo: 'condicao_pagamento',
      })
    ).toBe('benigna');
  });

  it('explica no card quando o Nomus só ajustou o dia útil', () => {
    const linha = {
      prazosDiasNF: [30, 45],
      prazosDiasPC: [30, 47],
      dataBaseParcelasNF: '2026-10-07',
      dataBaseParcelasPC: '2026-10-07',
    };
    expect(
      observacaoNaturezaDivergencia({ linha, campo: 'condicao_pagamento' })
    ).toMatch(/próximo dia útil/i);
    expect(observacaoNaturezaDivergencia({ linha, campo: 'qtde' })).toBeNull();
  });

  it('mantém real quando a diferença de dias não é só o próximo dia útil', () => {
    expect(
      classificarNaturezaDivergencia({
        linha: {
          prazosDiasNF: [30, 45],
          prazosDiasPC: [30, 52],
          dataBaseParcelasNF: '2026-10-07',
          dataBaseParcelasPC: '2026-10-07',
          parcelasNF: [
            { dias: 30, dataBase: '2026-10-07', dataVencimento: '2026-11-06' },
            { dias: 45, dataBase: '2026-10-07', dataVencimento: '2026-11-21' },
          ],
          parcelasPC: [
            { dias: 30, dataBase: '2026-10-07', dataVencimento: '2026-11-06' },
            { dias: 52, dataBase: '2026-10-07', dataVencimento: '2026-11-28' },
          ],
        },
        campo: 'condicao_pagamento',
      })
    ).toBe('real');
  });

  it('respeita justificativas técnicas benignas', () => {
    expect(
      classificarNaturezaDivergencia({
        linha: { valorIpiNF: 100, valorIpiPC: 10 },
        campo: 'ipi',
        justificativaCodigo: 'ipi_reflexo',
      })
    ).toBe('benigna');
  });

  it('mantém real a alíquota maior na nota mesmo com IPI reflexo', () => {
    expect(
      classificarNaturezaDivergencia({
        linha: {
          conferenciaIpi: 'percentual',
          aliquotaIpiNF: 5,
          aliquotaIpiPC: 0,
        },
        campo: 'ipi',
        justificativaCodigo: 'ipi_reflexo',
      })
    ).toBe('real');
  });

  it('mantém real o IPI que existe só na nota mesmo com divergência só na tela', () => {
    expect(
      classificarNaturezaDivergencia({
        linha: { valorIpiNF: 390, valorIpiPC: 0 },
        campo: 'ipi',
        justificativaCodigo: 'divergencia_so_na_tela',
      })
    ).toBe('real');
    expect(
      classificarNaturezaDivergencia({
        linha: { valorUnitarioNF: 50, valorUnitarioPC: 40 },
        campo: 'valor_unitario',
        justificativaCodigo: 'divergencia_so_na_tela',
      })
    ).toBe('real');
  });
});
