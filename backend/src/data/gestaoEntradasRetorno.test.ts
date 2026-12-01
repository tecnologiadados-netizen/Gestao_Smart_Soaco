import { describe, expect, it } from 'vitest';
import {
  horaInformada,
  montarRetornoGestaoEntradas,
  type ConferenciaRetornoEntrada,
  type InicioEntradaRetorno,
  type SolicitacaoRetornoEntrada,
} from './gestaoEntradasRetorno.js';

function inicio(parcial: Partial<InicioEntradaRetorno> & { idDocumento: number }): InicioEntradaRetorno {
  return {
    dataEntrada: '2026-12-01',
    dataHoraEntrada: '2026-12-01 00:00:00',
    dataHoraCriacao: '2026-12-01 08:00:00',
    numeroDocumentoFiscal: String(parcial.idDocumento),
    nomeParceiro: 'Fornecedor',
    ...parcial,
  };
}

describe('horaInformada', () => {
  it('trata meia-noite como data sem hora', () => {
    expect(horaInformada('2026-12-01 00:00:00')).toBe(false);
    expect(horaInformada('2026-12-01 08:15:00')).toBe(true);
  });
});

describe('montarRetornoGestaoEntradas', () => {
  const inicios = [
    inicio({ idDocumento: 1, numeroDocumentoFiscal: '100' }),
    inicio({
      idDocumento: 2,
      dataHoraEntrada: '2026-12-01 09:00:00',
      dataHoraCriacao: '2026-12-01 07:00:00',
      numeroDocumentoFiscal: '200',
    }),
    inicio({ idDocumento: 3, numeroDocumentoFiscal: '300' }),
  ];

  const solicitacoes: SolicitacaoRetornoEntrada[] = [
    { idDocumentoEstoque: 1, campo: 'condicao_pagamento', numero: 50, status: 'in_progress' },
    { idDocumentoEstoque: 1, campo: 'qtde', numero: 50, status: 'in_progress' },
    { idDocumentoEstoque: 2, campo: 'condicao_pagamento', numero: 70, status: 'completed' },
    { idDocumentoEstoque: 2, campo: 'valor_unitario', numero: 71, status: 'completed' },
    { idDocumentoEstoque: 3, campo: 'ipi', numero: 80, status: 'completed' },
    { idDocumentoEstoque: 3, campo: 'ipi', numero: 81, status: 'cancelled' },
  ];

  const conferencias: ConferenciaRetornoEntrada[] = [
    { idDocumento: 1, conferidoEm: '2026-12-01T14:00:00.000Z' },
    { idDocumento: 2, conferidoEm: '2026-12-01T15:00:00.000Z' },
  ];

  const retorno = montarRetornoGestaoEntradas({ inicios, solicitacoes, conferencias });

  it('conta o chamado vigente por campo e o número distinto por nota', () => {
    const parcelas = retorno.porCampo.find((c) => c.campo === 'condicao_pagamento');
    expect(parcelas).toMatchObject({
      chamados: 2,
      documentos: 2,
      emAndamento: 1,
      concluidos: 1,
    });
    const nota1 = retorno.notas.find((n) => n.idDocumento === 1);
    expect(nota1).toMatchObject({
      chamadosDistintos: 1,
      situacao: 'em_andamento',
      campos: ['condicao_pagamento', 'qtde'],
    });
    expect(retorno.faixasPorNota).toEqual([
      { chave: '1', label: '1 chamado', notas: 1 },
      { chave: '2', label: '2 chamados', notas: 2 },
      { chave: '3+', label: '3 ou mais', notas: 0 },
    ]);
  });

  it('separa nota parada, nota liberada sem conferência e nota já finalizada', () => {
    expect(retorno.notasComChamado).toBe(3);
    expect(retorno.notasEmAndamento).toBe(1);
    expect(retorno.notasAguardandoConferencia).toBe(1);
    expect(retorno.notasFinalizadas).toBe(1);
    expect(retorno.notas.find((n) => n.idDocumento === 2)?.situacao).toBe('finalizada');
    expect(retorno.notas.find((n) => n.idDocumento === 3)?.situacao).toBe('aguardando_conferencia');
  });

  it('mede o lead time pela hora da entrada e, sem ela, pela criação do documento', () => {
    expect(retorno.leadTime.origemInicio).toBe('mista');
    expect(retorno.leadTime.amostras).toBe(2);
    const pelaCriacao = retorno.leadTime.notas.find((n) => n.idDocumento === 1);
    const pelaEntrada = retorno.leadTime.notas.find((n) => n.idDocumento === 2);
    expect(pelaCriacao?.leadTimeHoras).toBe(3);
    expect(pelaEntrada?.leadTimeHoras).toBe(3);
    expect(retorno.leadTime.medianaHoras).toBe(3);
    expect(retorno.leadTime.faixas.find((f) => f.chave === 'ate_4h')?.notas).toBe(2);
  });

  it('ignora conferência anterior ao início e documento de fora do período', () => {
    const fora = montarRetornoGestaoEntradas({
      inicios: [inicio({ idDocumento: 9, dataHoraCriacao: '2026-12-01 18:00:00' })],
      solicitacoes: [
        { idDocumentoEstoque: 4, campo: 'qtde', numero: 1, status: 'completed' },
      ],
      conferencias: [{ idDocumento: 9, conferidoEm: '2026-12-01T12:00:00.000Z' }],
    });
    expect(fora.notasComChamado).toBe(0);
    expect(fora.leadTime.amostras).toBe(0);
    expect(fora.leadTime.origemInicio).toBeNull();
  });
});
