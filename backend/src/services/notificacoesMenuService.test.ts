import { describe, expect, it } from 'vitest';
import {
  documentoValidadeDestinadoAoLogin,
  documentoValidadeEmAlerta,
  equipamentoCalibracaoEmAlerta,
} from './notificacoesMenuService.js';

const HOJE = new Date('2026-12-21T12:00:00');

describe('documentoValidadeEmAlerta', () => {
  it('acusa validade na janela de 30 dias e vencida', () => {
    expect(
      documentoValidadeEmAlerta(JSON.stringify({ ativa: true, dataValidade: '2026-12-21' }), HOJE),
    ).toBe(true);
    expect(
      documentoValidadeEmAlerta(JSON.stringify({ ativa: true, dataValidade: '2027-01-10' }), HOJE),
    ).toBe(true);
    expect(
      documentoValidadeEmAlerta(JSON.stringify({ ativa: true, dataValidade: '2026-12-01' }), HOJE),
    ).toBe(true);
  });

  it('ignora validade longe, inativa ou ausente', () => {
    expect(
      documentoValidadeEmAlerta(JSON.stringify({ ativa: true, dataValidade: '2027-03-01' }), HOJE),
    ).toBe(false);
    expect(
      documentoValidadeEmAlerta(JSON.stringify({ ativa: false, dataValidade: '2026-12-21' }), HOJE),
    ).toBe(false);
    expect(documentoValidadeEmAlerta(null, HOJE)).toBe(false);
  });
});

describe('documentoValidadeDestinadoAoLogin', () => {
  const validade = JSON.stringify({ ativa: true, dataValidade: '2026-12-21' });

  it('só acusa validade para elaborador ou lista de aviso do documento', () => {
    expect(
      documentoValidadeDestinadoAoLogin(
        'davi.lucas',
        { validadeJson: validade, elaboradorLogin: 'davi.lucas' },
        HOJE,
      ),
    ).toBe(true);
    expect(
      documentoValidadeDestinadoAoLogin(
        'davi.lucas',
        {
          validadeJson: validade,
          permissoesJson: JSON.stringify({ avisoPublicacaoEmailIds: ['davi.lucas'] }),
        },
        HOJE,
      ),
    ).toBe(true);
    expect(
      documentoValidadeDestinadoAoLogin(
        'davi.lucas',
        { validadeJson: validade, elaboradorLogin: 'outro.usuario' },
        HOJE,
      ),
    ).toBe(false);
  });
});

describe('equipamentoCalibracaoEmAlerta', () => {
  it('acusa calibração próxima ou vencida', () => {
    expect(
      equipamentoCalibracaoEmAlerta(
        {
          proximaCalibracao: '2026-12-25',
          ultimaCalibracao: '2026-06-25',
          frequenciaCalibracaoDias: 180,
          ultimaVerificacao: '2026-12-01',
          frequenciaVerificacaoDias: 90,
        },
        HOJE,
      ),
    ).toBe(true);
  });

  it('fica em dia quando calibração e verificação estão longe', () => {
    expect(
      equipamentoCalibracaoEmAlerta(
        {
          proximaCalibracao: '2027-06-01',
          ultimaCalibracao: '2026-12-01',
          frequenciaCalibracaoDias: 180,
          ultimaVerificacao: '2026-12-01',
          frequenciaVerificacaoDias: 180,
        },
        HOJE,
      ),
    ).toBe(false);
  });
});
