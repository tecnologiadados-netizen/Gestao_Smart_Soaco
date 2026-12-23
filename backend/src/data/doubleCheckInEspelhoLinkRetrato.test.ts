import { describe, expect, it } from 'vitest';
import {
  escolherRetratoLinkExistente,
  escolherRetratoLinkNovo,
} from './doubleCheckInEspelhoLinkRetrato.js';

const divergente = [{ temDivergencia: true, divergQtde: true }];
const corrigida = [{ temDivergencia: false, divergQtde: false }];

describe('retrato do link de evidência', () => {
  it('no link antigo, usa a leitura da data em que o endereço foi criado', () => {
    const retrato = escolherRetratoLinkExistente({
      criadoEm: '2026-11-25T11:52:36.000Z',
      leituras: [
        { ordem: 1, gravadoEm: '2026-11-25T11:48:06.000Z', linhas: divergente },
        { ordem: 2, gravadoEm: '2026-11-26T09:00:00.000Z', linhas: corrigida },
      ],
    });
    expect(retrato?.ordemLeitura).toBe(1);
    expect(retrato?.linhas).toEqual(divergente);
  });

  it('no link novo, congela a leitura atual quando ela ainda diverge', () => {
    const retrato = escolherRetratoLinkNovo({
      atual: { linhas: divergente, semVinculo: false },
      leituras: [{ ordem: 1, gravadoEm: '2026-11-25T11:48:06.000Z', linhas: divergente }],
    });
    expect(retrato.linhas).toEqual(divergente);
    expect(retrato.ordemLeitura).toBe(1);
  });

  it('no link novo, se o pedido já foi corrigido, guarda a leitura que divergiu', () => {
    const retrato = escolherRetratoLinkNovo({
      atual: { linhas: corrigida, semVinculo: false },
      leituras: [{ ordem: 1, gravadoEm: '2026-11-25T11:48:06.000Z', linhas: divergente }],
    });
    expect(retrato.ordemLeitura).toBe(1);
    expect(retrato.linhas).toEqual(divergente);
  });
});
