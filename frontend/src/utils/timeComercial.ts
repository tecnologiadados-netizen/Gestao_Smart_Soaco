export type TimeComercial = 'nao' | 'so_aco' | 'lojas';

export const OPCOES_TIME_COMERCIAL: Array<{ value: TimeComercial; label: string }> = [
  { value: 'nao', label: 'Não' },
  { value: 'so_aco', label: 'Só Aço' },
  { value: 'lojas', label: 'Lojas' },
];

export function parseTimeComercial(value: unknown): TimeComercial {
  const s = String(value ?? '')
    .trim()
    .toLowerCase();
  if (s === 'so_aco' || s === 'lojas') return s;
  return 'nao';
}

export function rotuloTimeComercial(time: TimeComercial | null | undefined): string {
  if (time === 'so_aco') return 'Só Aço';
  if (time === 'lojas') return 'Lojas';
  return 'Não';
}

export function isTimeComercialAtivo(time: TimeComercial | null | undefined): boolean {
  return time === 'so_aco' || time === 'lojas';
}
