/** Regras de saldo do almoxarifado de kits: Nomus só entra, Gestão dá baixa. Inventário redefine o saldo. */

export const SETOR_ALMOX_KITS = 45;
export const TIPO_ENTRADA_INVENTARIO = 4;
export const TIPO_SAIDA_INVENTARIO = 5;
export const EMPRESA_SO_ACO = 1;
export const CORTE_ALMOX_KITS_KEY = 'almox_kits.corte_em';

export function numeroNomus(valor: unknown): number {
  if (typeof valor === 'number' && Number.isFinite(valor)) return valor;
  const texto = String(valor ?? '')
    .trim()
    .replace(/\s/g, '')
    .replace(',', '.');
  const n = Number(texto);
  return Number.isFinite(n) ? n : 0;
}

export function arredondarQtde(valor: number): number {
  return Math.round(valor * 1_000_000) / 1_000_000;
}

export function saldoGestao(params: {
  saldoInicial: number;
  entradasAposCorte: number;
  saidasGestao: number;
}): number {
  return arredondarQtde(params.saldoInicial + params.entradasAposCorte - params.saidasGestao);
}

/** Depois do inventário, a base do Gestão é a quantidade inventariada. */
export function saldoBaseGestao(params: {
  saldoInicial: number;
  saldoInventario: number | null;
}): number {
  return params.saldoInventario == null ? params.saldoInicial : arredondarQtde(params.saldoInventario);
}

export function deltaAposBase(atual: number, naBase: number): number {
  return arredondarQtde(atual - naBase);
}

/** Só o aumento do saldo Nomus vira entrada nova. Queda no ERP não baixa o Gestão. */
export function aplicarLeituraNomus(params: {
  corteJaFeito: boolean;
  existente: {
    saldoInicial: number;
    ultimoSaldoNomus: number;
    entradasAposCorte: number;
  } | null;
  saldoNomusAtual: number;
}): {
  saldoInicial: number;
  ultimoSaldoNomus: number;
  entradasAposCorte: number;
} {
  const atual = arredondarQtde(params.saldoNomusAtual);
  if (!params.existente) {
    if (!params.corteJaFeito) {
      return { saldoInicial: atual, ultimoSaldoNomus: atual, entradasAposCorte: 0 };
    }
    return {
      saldoInicial: 0,
      ultimoSaldoNomus: atual,
      entradasAposCorte: atual > 0 ? atual : 0,
    };
  }
  const delta = arredondarQtde(atual - params.existente.ultimoSaldoNomus);
  return {
    saldoInicial: params.existente.saldoInicial,
    ultimoSaldoNomus: atual,
    entradasAposCorte: arredondarQtde(
      params.existente.entradasAposCorte + (delta > 0 ? delta : 0),
    ),
  };
}

/** Estoque do kit montado: o que já estava no setor, o que o Nomus acrescentou, o que o Gestão apontou e o que saiu. */
export function saldoGestaoKit(params: {
  saldoInicial: number;
  entradasAposCorte: number;
  apontadoAtivo: number;
  saidaAtiva?: number;
}): number {
  return arredondarQtde(
    params.saldoInicial + params.entradasAposCorte + params.apontadoAtivo - (params.saidaAtiva ?? 0),
  );
}

export function quantidadeAtivaProducao(params: {
  quantidade: number;
  quantidadeEstornada: number;
  estornada: boolean;
}): number {
  if (params.estornada) return 0;
  return arredondarQtde(Math.max(0, params.quantidade - params.quantidadeEstornada));
}

export function baixaAtivaItem(params: {
  quantidadeItem: number;
  quantidadeKit: number;
  quantidadeEstornada: number;
  estornada: boolean;
}): number {
  const ativa = quantidadeAtivaProducao({
    quantidade: params.quantidadeKit,
    quantidadeEstornada: params.quantidadeEstornada,
    estornada: params.estornada,
  });
  if (!(params.quantidadeKit > 0) || !(ativa > 0)) return 0;
  return arredondarQtde(params.quantidadeItem * (ativa / params.quantidadeKit));
}

/** Quantidade do componente já montada nos kits em estoque. */
export function somarQtdeEmKit(
  atual: number,
  qtdeKit: number,
  qtdePorKit: number,
): number {
  if (!(qtdeKit > 0) || !(qtdePorKit > 0)) return arredondarQtde(atual);
  return arredondarQtde(atual + qtdeKit * qtdePorKit);
}

export function qtdeTotalFilho(qtdeEmKit: number, qtdeLivre: number): number {
  return arredondarQtde(qtdeEmKit + qtdeLivre);
}

export type StatusSolicitacaoKit = 'pendente' | 'parcial' | 'atendida';

export function statusSolicitacaoKit(itens: { atendido: boolean }[]): StatusSolicitacaoKit {
  if (itens.length === 0) return 'pendente';
  const atendidos = itens.filter((item) => item.atendido).length;
  if (atendidos === 0) return 'pendente';
  if (atendidos === itens.length) return 'atendida';
  return 'parcial';
}

export type StatusSolicitacaoKitGravado = StatusSolicitacaoKit | 'cancelada';

export function labelStatusSolicitacaoKit(status: StatusSolicitacaoKitGravado): string {
  if (status === 'cancelada') return 'Cancelada';
  if (status === 'atendida') return 'Atendida';
  if (status === 'parcial') return 'Parcial';
  return 'Pendente';
}

export function kitsPossiveis(componentes: { saldo: number; qtdePorKit: number }[]): number {
  if (componentes.length === 0) return 0;
  let min = Number.POSITIVE_INFINITY;
  for (const c of componentes) {
    if (c.qtdePorKit <= 0) continue;
    min = Math.min(min, c.saldo / c.qtdePorKit);
  }
  if (!Number.isFinite(min) || min < 0) return 0;
  return Math.floor(min + 1e-9);
}
