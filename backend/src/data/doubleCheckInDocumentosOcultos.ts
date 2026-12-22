/**
 * Documentos criados no Nomus só para teste interno.
 * Continuam no ERP; o Double Check não lista, não conta no dashboard
 * e não grava espelho de vínculo para eles.
 */
export const DOUBLE_CHECKIN_DOCUMENTOS_OCULTOS = [
  { idDocumento: 198908, numeroDocumentoFiscal: 'DE90028528', numeroNfe: '90028528' },
  { idDocumento: 199151, numeroDocumentoFiscal: 'DE90028529', numeroNfe: '90028529' },
] as const;

export const DOUBLE_CHECKIN_IDS_DOCUMENTO_OCULTOS = DOUBLE_CHECKIN_DOCUMENTOS_OCULTOS.map(
  (doc) => doc.idDocumento
);

export const DOUBLE_CHECKIN_IDS_DOCUMENTO_OCULTOS_SQL =
  DOUBLE_CHECKIN_IDS_DOCUMENTO_OCULTOS.join(', ');

const IDS_OCULTOS = new Set<number>(DOUBLE_CHECKIN_IDS_DOCUMENTO_OCULTOS);

export function documentoOcultoNoDoubleCheckIn(idDocumento: number): boolean {
  return IDS_OCULTOS.has(idDocumento);
}

/** Trecho SQL para consultas que já usam o alias `de` de documentoestoque. */
export const SQL_EXCLUIR_DOCUMENTOS_OCULTOS_DOUBLE_CHECKIN =
  DOUBLE_CHECKIN_IDS_DOCUMENTO_OCULTOS.length > 0
    ? `AND de.id NOT IN (${DOUBLE_CHECKIN_IDS_DOCUMENTO_OCULTOS_SQL})`
    : '';
