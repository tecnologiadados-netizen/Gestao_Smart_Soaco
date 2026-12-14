/**
 * Contagem de pendências NF × PC.
 * Cond. pagamento é 1 por documento×PC (cabeçalho), demais campos por vínculo de item.
 */

export type LinhaPendenciaComparativo = {
  idItemDocumentoEstoque: number;
  idItemPedidoCompra: number;
  idPedidoCompra: number | null;
  divergValorUnitario: boolean;
  divergQtde: boolean;
  divergIpi: boolean;
  divergCondicaoPagamento: boolean;
};

export type DecisaoPendenciaComparativo = {
  idItemDocumentoEstoque: number;
  idItemPedidoCompra: number;
  campo: string;
};

function chaveItemCampo(
  idItemDocumentoEstoque: number,
  idItemPedidoCompra: number,
  campo: string
): string {
  return `${idItemDocumentoEstoque}:${idItemPedidoCompra}:${campo}`;
}

/** Chave de pendência: pagamento agrupa por PC; demais campos por item. */
export function chavePendenciaComparativo(
  linha: Pick<
    LinhaPendenciaComparativo,
    'idItemDocumentoEstoque' | 'idItemPedidoCompra' | 'idPedidoCompra'
  >,
  campo: string
): string {
  if (campo === 'condicao_pagamento') {
    return `pag:${linha.idPedidoCompra ?? 'x'}`;
  }
  return chaveItemCampo(linha.idItemDocumentoEstoque, linha.idItemPedidoCompra, campo);
}

export type CampoPendenciaComparativo = 'valor_unitario' | 'qtde' | 'ipi' | 'condicao_pagamento';

export type PendenciaComparativoAberta = {
  campo: CampoPendenciaComparativo;
  idItemDocumentoEstoque: number;
  idItemPedidoCompra: number;
};

const CAMPOS_PENDENCIA: Array<{
  campo: CampoPendenciaComparativo;
  flag: keyof Pick<
    LinhaPendenciaComparativo,
    'divergValorUnitario' | 'divergQtde' | 'divergIpi' | 'divergCondicaoPagamento'
  >;
}> = [
  { campo: 'valor_unitario', flag: 'divergValorUnitario' },
  { campo: 'qtde', flag: 'divergQtde' },
  { campo: 'ipi', flag: 'divergIpi' },
  { campo: 'condicao_pagamento', flag: 'divergCondicaoPagamento' },
];

export function listarPendenciasComparativo(
  linhas: LinhaPendenciaComparativo[],
  decisoes: DecisaoPendenciaComparativo[]
): PendenciaComparativoAberta[] {
  const linhaPorItem = new Map<string, LinhaPendenciaComparativo>();
  for (const l of linhas) {
    linhaPorItem.set(`${l.idItemDocumentoEstoque}:${l.idItemPedidoCompra}`, l);
  }

  const resolvidas = new Set<string>();
  for (const d of decisoes) {
    const linha = linhaPorItem.get(`${d.idItemDocumentoEstoque}:${d.idItemPedidoCompra}`);
    if (linha) {
      resolvidas.add(chavePendenciaComparativo(linha, d.campo));
    } else {
      resolvidas.add(chaveItemCampo(d.idItemDocumentoEstoque, d.idItemPedidoCompra, d.campo));
    }
  }

  const vistas = new Set<string>();
  const abertas: PendenciaComparativoAberta[] = [];
  for (const linha of linhas) {
    for (const { campo, flag } of CAMPOS_PENDENCIA) {
      if (!linha[flag]) continue;
      const k = chavePendenciaComparativo(linha, campo);
      if (resolvidas.has(k) || vistas.has(k)) continue;
      vistas.add(k);
      abertas.push({
        campo,
        idItemDocumentoEstoque: linha.idItemDocumentoEstoque,
        idItemPedidoCompra: linha.idItemPedidoCompra,
      });
    }
  }
  return abertas;
}

export function contarPendentesComparativoLogica(
  linhas: LinhaPendenciaComparativo[],
  decisoes: DecisaoPendenciaComparativo[]
): number {
  return listarPendenciasComparativo(linhas, decisoes).length;
}

/**
 * Itens da nota sem pedido, só quando o documento também tem item vinculado.
 * Documento inteiro sem pedido continua no fluxo do espelho, sem esta pendência.
 * Item sem PC já coberto por devolução de compra não conta (desconsiderado).
 */
export function contarItensSemVinculoPedido(
  linhas: Array<{ semVinculoPedido?: boolean; desconsideradoPorDevolucao?: boolean }>
): number {
  let semPedido = 0;
  let comPedido = 0;
  for (const linha of linhas) {
    if (linha.desconsideradoPorDevolucao) continue;
    if (linha.semVinculoPedido) semPedido += 1;
    else comPedido += 1;
  }
  return comPedido > 0 ? semPedido : 0;
}
