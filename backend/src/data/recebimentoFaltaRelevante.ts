/** Percentual padrão: veio 20% a menos do que a nota previa. */
export const PERCENTUAL_FALTA_RELEVANTE_PADRAO = 20;

/**
 * Falta relevante é só quantidade a menos, a partir do percentual.
 * Veio a mais, ou a menos abaixo do percentual, não entra na tratativa da Qualidade.
 */
export function faltaQuantidadeRelevante(
  informada: number,
  esperada: number,
  percentual: number
): boolean {
  if (!Number.isFinite(informada) || !Number.isFinite(esperada) || !Number.isFinite(percentual)) {
    return false;
  }
  if (!(esperada > 0) || informada >= esperada) return false;
  const pct = ((esperada - informada) / esperada) * 100;
  return pct + 1e-9 >= percentual;
}
