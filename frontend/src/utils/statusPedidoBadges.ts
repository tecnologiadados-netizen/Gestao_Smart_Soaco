/** Badges da coluna Status do Gerenciador de Pedidos (e modal Corrigir datas). */

export const VALOR_FATURADO_EF_KEY = 'Valor Faturado Entrega Futura + IPI do item do Pedido';

/** Número da NF-e de entrega futura autorizada/confirmada vinculada ao item. */
export const NF_VINCULADA_KEY = 'NF vinculada';

/** Separa números já concatenados por vírgula, ponto e vírgula ou barra. */
export function listarNfsVinculadas(valor: unknown): string[] {
  if (valor == null) return [];
  const vistos = new Set<string>();
  const out: string[] = [];
  for (const parte of String(valor).split(/[,;|/]/)) {
    const s = parte.trim();
    if (!s || vistos.has(s)) continue;
    vistos.add(s);
    out.push(s);
  }
  return out;
}

export function nfsVinculadasDaLinha(row: Record<string, unknown>): string[] {
  return listarNfsVinculadas(row[NF_VINCULADA_KEY]);
}

export function textoNfVinculada(row: Record<string, unknown>): string {
  return nfsVinculadasDaLinha(row).join(', ');
}

/** Une as NFs de várias linhas do mesmo PD, sem repetir número. */
export function juntarNfsVinculadas(valores: unknown[]): string {
  return listarNfsVinculadas(valores.map((v) => (v == null ? '' : String(v))).join(', ')).join(', ');
}

/** Mesmo padrão da coluna Status (pill com fundo suave). */
export const BADGE_GRADE_CLASS = 'inline-flex rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap';

export type StatusPedidoBadgeFields = {
  statusPrazo?: string;
  card?: '' | 'Card' | 'Disponível';
  faturado?: boolean;
};

/** Faturado somente com NF-e vinculada. IPI do item, sem nota, não conta. */
export function linhaEstaFaturada(row: Record<string, unknown>): boolean {
  return nfsVinculadasDaLinha(row).length > 0;
}

export function statusPrincipalPedido(row: Record<string, unknown>): string {
  const status = (row['Status'] ?? row['StatusPedido'] ?? row['statusPedido']) as string | undefined;
  const texto = status?.trim() || '—';
  if (texto === '—') return texto;
  return texto === 'Em dia' ? 'No prazo' : texto;
}

/** Badges exibidos na coluna Status — cada uma entra como opção no filtro Excel. */
export function statusFlagsPedido(row: Record<string, unknown>): string[] {
  const flags: string[] = [];
  const principal = statusPrincipalPedido(row);
  if (principal !== '—') flags.push(principal);
  const cardSinal = String(row.Card ?? '').trim();
  if (cardSinal === 'Card') flags.push('Card');
  if (cardSinal === 'Disponível') flags.push('Disponível');
  if (linhaEstaFaturada(row)) flags.push('Faturado');
  return flags.length > 0 ? flags : ['—'];
}

export function statusBadgeFieldsFromRow(row: Record<string, unknown>): StatusPedidoBadgeFields {
  const principal = statusPrincipalPedido(row);
  const cardRaw = String(row.Card ?? '').trim();
  const card =
    cardRaw === 'Card' || cardRaw === 'Disponível' ? (cardRaw as 'Card' | 'Disponível') : '';
  return {
    statusPrazo: principal !== '—' ? principal : undefined,
    card: card || undefined,
    faturado: linhaEstaFaturada(row) || undefined,
  };
}

export function classePillStatusPrazo(texto: string): string {
  const atrasado = texto.toLowerCase() === 'atrasado';
  return atrasado ? 'bg-amber-500/20 text-amber-400' : 'bg-emerald-500/20 text-emerald-400';
}
