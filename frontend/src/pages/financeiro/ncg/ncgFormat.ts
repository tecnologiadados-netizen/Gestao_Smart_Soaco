export function formatarReais(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return '—';
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function formatarDias(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return '—';
  return `${Math.round(v)} d`;
}

export function formatarNumero(v: number | null | undefined, casas = 0): string {
  if (v == null || !Number.isFinite(v)) return '—';
  return v.toLocaleString('pt-BR', {
    minimumFractionDigits: casas,
    maximumFractionDigits: casas,
  });
}

export function corNcg(valor: number): string {
  if (valor > 0) return 'text-teal-700 dark:text-teal-300';
  if (valor < 0) return 'text-rose-700 dark:text-rose-300';
  return 'text-slate-800 dark:text-slate-100';
}
