import type { ReactNode } from 'react';

export type TrechoDescricao = { texto: string; destaque: boolean };

export const MARCADOR_REPROGRAMADO =
  /(?:(?:REPROGRAMAD[OA]|REPROGRAMA[CÇ][AÃ]O|REPR\.?)\s*[-–—:]\s*VENC(?:IMENTO)?\.?\s*ORIGINAL:?\s+\d{2}[\/\.-]\d{2}[\/\.-]\d{2,4}|\bREP\s+\d{2}[\/\.-]\d{2}(?:[\/\.-]\d{2,4})?)/gi;

/**
 * "PAGÁVEL ATÉ dd/mm/aaaa" e variações (acento opcional, plural, separador de data).
 * Sem \\b: em JS a boundary ASCII falha com acentos em alguns textos do ERP.
 */
export const MARCADOR_PAGAVEL_ATE =
  /PAG[AÁÀÃÂ]VE(?:L|IS)\s+AT[EÉÈÊ]\s+\d{2}[\/\.-]\d{2}(?:[\/\.-]\d{2,4})?/gi;

const MARCADOR_DESTAQUE_DESCRICAO = new RegExp(
  `(?:${MARCADOR_REPROGRAMADO.source}|${MARCADOR_PAGAVEL_ATE.source})`,
  'gi',
);

/** Separa marcadores de reprogramação e "PAGÁVEL ATÉ dd/mm/aaaa" do restante da descrição. */
export function trechosDescricaoReprogramada(texto: string | null | undefined): TrechoDescricao[] {
  const bruto = texto ?? '';
  if (!bruto) return [];
  const re = new RegExp(MARCADOR_DESTAQUE_DESCRICAO.source, 'gi');
  const partes: TrechoDescricao[] = [];
  let ultimo = 0;
  let achou = false;
  for (const m of bruto.matchAll(re)) {
    const indice = m.index ?? 0;
    achou = true;
    if (indice > ultimo) partes.push({ texto: bruto.slice(ultimo, indice), destaque: false });
    partes.push({ texto: m[0], destaque: true });
    ultimo = indice + m[0].length;
  }
  if (!achou) return [{ texto: bruto, destaque: false }];
  if (ultimo < bruto.length) partes.push({ texto: bruto.slice(ultimo), destaque: false });
  return partes;
}

export function temMarcadorReprogramado(texto: string | null | undefined): boolean {
  return new RegExp(MARCADOR_REPROGRAMADO.source, 'i').test(texto ?? '');
}

export function temMarcadorPagavelAte(texto: string | null | undefined): boolean {
  return new RegExp(MARCADOR_PAGAVEL_ATE.source, 'i').test(texto ?? '');
}

/**
 * Renderiza a descrição na grade do Diário Financeiro,
 * destacando em negrito e vermelho reprogramação e "PAGÁVEL ATÉ dd/mm/aaaa".
 */
export function DescricaoReprogramadaGrade({
  texto,
  fallback = '—',
}: {
  texto: string | null | undefined;
  fallback?: ReactNode;
}) {
  const bruto = texto ?? '';
  if (!bruto.trim()) {
    return <span className="text-slate-400">{fallback}</span>;
  }
  const trechos = trechosDescricaoReprogramada(bruto);
  const temDestaque = trechos.some((t) => t.destaque);
  if (!temDestaque) {
    return <span>{bruto}</span>;
  }
  return (
    <span>
      {trechos.map((t, idx) =>
        t.destaque ? (
          <span
            key={idx}
            className="font-bold text-red-600 dark:text-red-400"
          >
            {t.texto}
          </span>
        ) : (
          <span key={idx}>{t.texto}</span>
        ),
      )}
    </span>
  );
}
