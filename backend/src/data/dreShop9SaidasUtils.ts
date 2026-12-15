/**
 * Limpeza do nome do plano (Plano_Contas3.Nome) — espelha etapas do Power Query DRE Shop9.
 */
export function limparNomePlanoShop9Dre(nome: string): string {
  let s = String(nome ?? '');
  s = s.split('(').join('');
  s = s.split(')').join('');
  s = s.replace(/INATIVA /g, '');
  s = s.replace(/  INATIVA/g, '');
  s = s.replace(/[\u0000-\u001F\u007F-\u009F]/g, '');
  s = s.replace(/ INATIV/g, '');
  return s.trim();
}

/** Uma linha por fc.Ordem (evita fan-out de JOIN no SQL Shop9). */
export function deduplicarLinhasShop9SaidasDre<T extends { ordem: number }>(rows: T[]): T[] {
  const byOrdem = new Map<number, T>();
  for (const r of rows) {
    if (r.ordem > 0 && !byOrdem.has(r.ordem)) byOrdem.set(r.ordem, r);
  }
  return byOrdem.size > 0 ? [...byOrdem.values()] : rows;
}

function normalizarTextoShop9Dre(s: string): string {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();
}

export function ehPlanoSimplesNacionalShop9Dre(nomePlano: string): boolean {
  return normalizarTextoShop9Dre(nomePlano).includes('simples');
}

/** Conta Shop9 “Dívida Federal” (parcelamentos federais, incl. Simples). */
export function ehPlanoDividaFederalShop9Dre(nomePlano: string): boolean {
  return normalizarTextoShop9Dre(nomePlano).includes('divida federal');
}

/**
 * Observação/descrição do título com “PARCELAMENTO SIMPLES”.
 * Usado quando o Simples Nacional no Shop9 migrou para Dívida Federal.
 */
export function descricaoTemParcelamentoSimplesShop9Dre(
  descricao: string | null | undefined,
): boolean {
  return normalizarTextoShop9Dre(descricao ?? '').includes('parcelamento simples');
}

/**
 * Lançamento que entra no Simples Nacional (4.14) da DRE:
 * plano com “simples” no nome, ou Dívida Federal com PARCELAMENTO SIMPLES na descrição.
 */
export function ehLancamentoSimplesNacionalShop9Dre(
  nomePlano: string,
  descricao: string | null | undefined,
): boolean {
  if (ehPlanoSimplesNacionalShop9Dre(nomePlano)) return true;
  return (
    ehPlanoDividaFederalShop9Dre(nomePlano) &&
    descricaoTemParcelamentoSimplesShop9Dre(descricao)
  );
}

/** Força pathKey 4.14 quando Dívida Federal + PARCELAMENTO SIMPLES (plano não mapeia sozinho). */
export function forcarPathKeySimplesNacionalShop9Dre(
  nomePlano: string,
  descricao: string | null | undefined,
): boolean {
  return (
    ehPlanoDividaFederalShop9Dre(nomePlano) &&
    descricaoTemParcelamentoSimplesShop9Dre(descricao)
  );
}
