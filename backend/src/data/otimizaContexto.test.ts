import { describe, expect, it } from 'vitest';
import { interpretarContextoOtimiza, trilhaDoChamadoParaNota } from './otimizaContexto.js';

const CONTEXTO = {
  items: [
    {
      number: 8588,
      found: true,
      app: 'Comunicação de divergências de entrada',
      status: 'completed',
      startedAt: '2026-11-13T11:06:00.85+00:00',
      finishedAt: '2026-11-19T12:03:37.107+00:00',
      requester: 'Luisa',
      currentStage: 'Solicitação finalizada',
      stages: [
        {
          order: 1,
          label: 'Início',
          status: 'completed',
          responsible: 'Luisa',
          form: {
            fields: [
              { label: 'Nome', value: 'Luisa' },
              { label: 'Tipo de solicitação', value: 'Divergência de PC x NF' },
            ],
            tables: [
              {
                label: 'Divergência encontradas',
                rows: [
                  {
                    row: 1,
                    values: {
                      Fornecedor: 'Trineves',
                      'Documento de entrada': 'DE40369',
                      'Observação da divergência': 'cnpj divergente e valor uni',
                    },
                  },
                ],
              },
            ],
          },
        },
        {
          order: 2,
          label: 'Análise de divergência',
          status: 'completed',
          form: {
            fields: [],
            tables: [
              {
                rows: [{ row: 1, values: { OBS: 'Cnpj ajustado', Ação: 'Divergências resolvidas' } }],
              },
            ],
          },
        },
        {
          order: 3,
          label: 'Análise de resolução',
          status: 'completed',
          form: {
            fields: [],
            tables: [{ rows: [{ row: 1, values: { 'Divergência resolvida ?': 'Sim' } }] }],
          },
        },
      ],
    },
  ],
};

describe('contexto do chamado no Otimiza', () => {
  const contexto = interpretarContextoOtimiza(CONTEXTO)[0]!;

  it('guarda as etapas na ordem, mesmo com a solicitação já finalizada', () => {
    expect(contexto.etapas.map((etapa) => etapa.nome)).toEqual([
      'Início',
      'Análise de divergência',
      'Análise de resolução',
    ]);
    expect(contexto.etapaAtual).toBe('Solicitação finalizada');
  });

  it('mostra o erro da nota e a tratativa', () => {
    expect(
      trilhaDoChamadoParaNota(contexto, { numero: '40369', numeroDocumento: 'DE40369' })
    ).toEqual({
      tipo: 'Divergência de PC x NF',
      caminho: ['Início', 'Análise de divergência', 'Análise de resolução'],
      observacao: 'cnpj divergente e valor uni',
      tratativa: 'Divergências resolvidas · Cnpj ajustado · Sim',
      resolvida: 'Sim',
      campos: ['valor_unitario', 'cnpj'],
      divergencia: true,
    });
  });

  it('não usa a linha de outra nota quando o chamado lista várias', () => {
    const lote = interpretarContextoOtimiza({
      items: [
        {
          number: 8746,
          found: true,
          status: 'in_progress',
          currentStage: 'Reconhecimento de PC',
          stages: [
            {
              order: 1,
              label: 'Início',
              status: 'completed',
              form: {
                fields: [{ label: 'Tipo de solicitação', value: 'Reconhecimento de NF destinada' }],
                tables: [
                  {
                    rows: [
                      { row: 1, values: { 'N°. Nota fiscal': '86110' } },
                      { row: 2, values: { 'N°. Nota fiscal': '52171', Documento: 'DE40448' } },
                    ],
                  },
                ],
              },
            },
          ],
        },
      ],
    })[0]!;
    expect(trilhaDoChamadoParaNota(lote, { numero: '52171', numeroDocumento: 'DE40448' })).toMatchObject({
      tipo: 'Reconhecimento de NF destinada',
      caminho: ['Início', 'Reconhecimento de PC'],
      observacao: null,
      divergencia: false,
    });
    expect(trilhaDoChamadoParaNota(lote, { numero: '99999', numeroDocumento: null })?.observacao).toBeNull();
  });
});
