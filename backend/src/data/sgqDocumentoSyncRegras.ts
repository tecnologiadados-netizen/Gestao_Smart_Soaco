const SUFIXO_REVISAO = /:(\d{2})$/;

export function formatSgqRevision(value: string | number): string {
  const num = typeof value === 'string' ? parseInt(value, 10) : value;
  if (Number.isNaN(num) || num < 0) return '00';
  return String(num).padStart(2, '0');
}

export function compareSgqRevision(a: string, b: string): number {
  return String(a ?? '').localeCompare(String(b ?? ''), undefined, { numeric: true });
}

export function codigoBaseFromCodigo(codigo: string): string {
  const trimmed = codigo.trim();
  if (!trimmed) return '';
  if (!SUFIXO_REVISAO.test(trimmed)) return trimmed;
  return trimmed.replace(SUFIXO_REVISAO, '');
}

export function revisaoFromCodigo(codigo: string): string | null {
  const match = codigo.trim().match(SUFIXO_REVISAO);
  return match ? match[1] : null;
}

/**
 * O código oficial do SGQ carrega a revisão (`MQ-SA-001:08`).
 * Sempre deriva o sufixo de `versaoAtual` para o snapshot antigo não gravar `:07`.
 */
export function alinharCodigoDocumentoComRevisao(codigo: string, versao: string): string {
  const trimmed = codigo.trim();
  if (!trimmed) return '';
  const base = codigoBaseFromCodigo(trimmed);
  if (!base) return trimmed;
  return `${base}:${formatSgqRevision(versao || revisaoFromCodigo(trimmed) || '00')}`;
}

/** Snapshot com revisão menor que a já gravada não pode alterar o documento. */
export function snapshotRevisaoAtrasado(
  versaoServidor: string | null | undefined,
  versaoPayload: string
): boolean {
  if (!versaoServidor) return false;
  return compareSgqRevision(versaoServidor, versaoPayload) > 0;
}

/**
 * Datas de etapa já gravadas não voltam a vazio por snapshot incompleto
 * da mesma revisão (aprovação/consenso concluídos).
 */
export function preservarDataEtapa(
  incoming: unknown,
  existing: string | null | undefined
): string | null {
  const next = incoming != null ? String(incoming).trim() : '';
  if (next) return next;
  const prev = existing?.trim();
  return prev ? prev : null;
}
