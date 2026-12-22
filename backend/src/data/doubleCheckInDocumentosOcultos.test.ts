import { describe, expect, it } from 'vitest';
import {
  DOUBLE_CHECKIN_IDS_DOCUMENTO_OCULTOS,
  documentoOcultoNoDoubleCheckIn,
  SQL_EXCLUIR_DOCUMENTOS_OCULTOS_DOUBLE_CHECKIN,
} from './doubleCheckInDocumentosOcultos.js';

describe('documentos de teste ocultos no Double Check', () => {
  it('oculta as NFs de teste DE90028528 e DE90028529', () => {
    expect(DOUBLE_CHECKIN_IDS_DOCUMENTO_OCULTOS).toEqual([198908, 199151]);
    expect(documentoOcultoNoDoubleCheckIn(198908)).toBe(true);
    expect(documentoOcultoNoDoubleCheckIn(199151)).toBe(true);
  });

  it('mantém visível um documento real', () => {
    expect(documentoOcultoNoDoubleCheckIn(198909)).toBe(false);
    expect(documentoOcultoNoDoubleCheckIn(0)).toBe(false);
  });

  it('gera o filtro SQL pelos ids ocultos', () => {
    expect(SQL_EXCLUIR_DOCUMENTOS_OCULTOS_DOUBLE_CHECKIN).toBe(
      'AND de.id NOT IN (198908, 199151)'
    );
  });
});
