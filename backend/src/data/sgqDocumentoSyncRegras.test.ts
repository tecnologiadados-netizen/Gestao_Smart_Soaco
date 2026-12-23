import { describe, expect, it } from 'vitest';
import {
  alinharCodigoDocumentoComRevisao,
  preservarDataEtapa,
  snapshotRevisaoAtrasado,
} from './sgqDocumentoSyncRegras.js';

describe('sync de revisão de documentos SGQ', () => {
  it('reconhece snapshot com revisão anterior à gravada', () => {
    expect(snapshotRevisaoAtrasado('08', '07')).toBe(true);
    expect(snapshotRevisaoAtrasado('08', '08')).toBe(false);
    expect(snapshotRevisaoAtrasado('08', '09')).toBe(false);
    expect(snapshotRevisaoAtrasado(undefined, '07')).toBe(false);
  });

  it('alinha o sufixo do código com a revisão vigente', () => {
    expect(alinharCodigoDocumentoComRevisao('MQ-SA-001:07', '08')).toBe('MQ-SA-001:08');
    expect(alinharCodigoDocumentoComRevisao('MP-SA-0009:05', '06')).toBe('MP-SA-0009:06');
    expect(alinharCodigoDocumentoComRevisao('EXT-656223:00', '01')).toBe('EXT-656223:01');
    expect(alinharCodigoDocumentoComRevisao('MQ-SA-001:08', '08')).toBe('MQ-SA-001:08');
  });

  it('não apaga data de consenso/aprovação já gravada', () => {
    expect(preservarDataEtapa(null, '2026-12-15T13:29:27.001Z')).toBe(
      '2026-12-15T13:29:27.001Z'
    );
    expect(preservarDataEtapa('', '2026-12-15T13:09:35.759Z')).toBe(
      '2026-12-15T13:09:35.759Z'
    );
    expect(preservarDataEtapa('2026-12-16T14:25:55.495Z', null)).toBe(
      '2026-12-16T14:25:55.495Z'
    );
  });
});
