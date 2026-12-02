import { describe, expect, it } from 'vitest';
import {
  interpretarListRequests,
  requestTypeEhDivergencia,
  requestTypeEhReconhecimento,
  solicitacaoDaLista,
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
});
