import { cmpPedidosEmpenho, type ChaveOrdenacaoEmpenhoPedido } from './empenhoPrioridadePedido.js';

/**
 * Item de proposta que pode entrar no simulador.
 * Espelha o WHERE de `simuladorPropostasRepository` (status 6/7, rejeição e vínculo com pedido ficam de fora).
 */
export function itemPropostaElegivel(input: {
  status: number;
  idRejeicao: number | null;
  vinculadoPedido: boolean;
}): boolean {
  if (input.vinculadoPedido) return false;
  if (input.status === 6 || input.status === 7) return false;
  if (input.idRejeicao != null && input.idRejeicao > 0) return false;
  return true;
}

export function chaveEmpenho(nome: string, data: string | null): ChaveOrdenacaoEmpenhoPedido {
  return { pedido: nome, dataEntrega: data, rota: '', temRomaneio: true };
}

export function arredondarQtde(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

/** Piso global da Consulta de Estoque: max(0, bruto BOM − estoque em PA) + venda direta. */
export function liquidoGlobal(brutoBom: number, estoquePa: number, vendaDireta: number): number {
  return arredondarQtde(Math.max(0, brutoBom - estoquePa) + vendaDireta);
}

/** Piso por PA: o estoque de um acabado não abate a demanda de outro. */
export function liquidoPisoPorPa(
  pas: { bruto: number; estoqueEquiv: number }[],
  vendaDireta: number
): number {
  const bom = pas.reduce((s, p) => s + Math.max(0, p.bruto - p.estoqueEquiv), 0);
  return arredondarQtde(bom + vendaDireta);
}

export type LinhaCoberturaSimulada = {
  nome: string;
  data: string | null;
  /** Demanda via BOM (não inclui venda direta). */
  brutoBom: number;
  vendaDireta: number;
};

export type LinhaCoberta = {
  nome: string;
  data: string | null;
  bruto: number;
  coberto: number;
  liquido: number;
};

/**
 * Distribui o estoque de PA pelas linhas em ordem de data (a mais próxima primeiro).
 * Venda direta não é coberta. O total não depende da data — só quem recebe a cobertura.
 */
export function distribuirCoberturaGlobal(
  linhas: LinhaCoberturaSimulada[],
  estoquePa: number
): { linhas: LinhaCoberta[]; total: number } {
  const ordenadas = [...linhas].sort((a, b) =>
    cmpPedidosEmpenho(
      { pedido: a.nome, dataEntrega: a.data, rota: '', temRomaneio: true },
      { pedido: b.nome, dataEntrega: b.data, rota: '', temRomaneio: true }
    )
  );
  let restante = Math.max(0, estoquePa);
  const saida: LinhaCoberta[] = [];
  let brutoBom = 0;
  let vendaDireta = 0;
  for (const l of ordenadas) {
    const bom = Math.max(0, l.brutoBom);
    const vd = Math.max(0, l.vendaDireta);
    brutoBom += bom;
    vendaDireta += vd;
    const coberto = Math.min(restante, bom);
    restante -= coberto;
    const bruto = bom + vd;
    const liquido = bruto - coberto;
    if (bruto <= 0.0001 && liquido <= 0.0001) continue;
    saida.push({
      nome: l.nome,
      data: l.data,
      bruto,
      coberto,
      liquido,
    });
  }
  const total = liquidoGlobal(brutoBom, estoquePa, vendaDireta);
  return { linhas: saida, total };
}
