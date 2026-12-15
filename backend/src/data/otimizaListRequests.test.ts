import { describe, expect, it } from 'vitest';
import {
  interpretarListRequests,
  requestTypeEhDivergencia,
  requestTypeEhReconhecimento,
  resumirDivergenciaPcNf,
  solicitacaoDaLista,
  type SolicitacaoOtimizaLista,
} from './otimizaListRequests.js';

describe('list-requests Otimiza', () => {
  it('interpreta results com total e filtros', () => {
    const lido = interpretarListRequests({
      count: 1,
      total: 29,
      limit: 200,
      offset: 0,
      results: [
        {
          number: 9090,
          status: 'in_progress',
          isOpen: true,
          currentResponsible: 'Compras',
          currentStage: 'Análise de divergência',
          overdueDays: 1,
          requestType: 'Divergência de PC x NF',
          processName: 'Comunicação de divergências de entrada',
        },
      ],
    });
    expect(lido.total).toBe(29);
    expect(lido.results).toHaveLength(1);
    expect(lido.results[0]).toMatchObject({
      numero: 9090,
      status: 'in_progress',
      currentResponsible: 'Compras',
      overdueDays: 1,
    });
  });

  it('classifica tipo de solicitação', () => {
    expect(requestTypeEhDivergencia('Divergência de PC x NF')).toBe(true);
    expect(requestTypeEhDivergencia('Reconhecimento de NF destinada')).toBe(false);
    expect(requestTypeEhReconhecimento('Reconhecimento de NF destinada')).toBe(true);
  });

  it('ignora item sem número válido', () => {
    expect(solicitacaoDaLista({ number: 'x', status: 'in_progress' })).toBeNull();
  });

  it('resume divergência de PC × NF em qualquer status e separa o que ainda está aberto', () => {
    const item = (
      parcial: Partial<SolicitacaoOtimizaLista> & Pick<SolicitacaoOtimizaLista, 'numero'>
    ): SolicitacaoOtimizaLista => ({
      status: 'in_progress',
      isOpen: true,
      openedAt: null,
      finishedAt: null,
      requester: null,
      currentResponsible: null,
      currentStage: null,
      dueAt: null,
      overdueDays: null,
      requestType: 'Divergência de PC x NF',
      processName: null,
      ...parcial,
    });
    const resumo = resumirDivergenciaPcNf([
      item({ numero: 10, status: 'completed', isOpen: false, overdueDays: 4 }),
      item({ numero: 11, status: 'in_progress', isOpen: true, overdueDays: 2 }),
      item({ numero: 12, status: 'cancelled', isOpen: false }),
      item({ numero: 11, status: 'in_progress', isOpen: true, overdueDays: 2, currentResponsible: 'Compras' }),
      item({
        numero: 13,
        status: 'in_progress',
        isOpen: true,
        overdueDays: 0,
        requestType: 'Reconhecimento de NF destinada',
      }),
      item({ numero: 14, status: 'in_progress', isOpen: true, overdueDays: null }),
    ]);
    expect(resumo.total).toBe(4);
    expect(resumo.abertos).toBe(2);
    expect(resumo.atrasados).toBe(1);
    expect(resumo.numeros).toEqual([10, 11, 12, 14]);
    expect(resumo.numerosAbertos).toEqual([11, 14]);
    expect(resumo.chamados.find((chamado) => chamado.numero === 11)?.responsavel).toBe('Compras');
  });
});
