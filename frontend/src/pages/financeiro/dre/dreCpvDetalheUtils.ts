import type { DreEstruturaNo } from './ArvoreContasDre';

export type DreCpvDetalheEscopo = 'direto' | 'indireto' | 'margem_mkp';

export type DreCpvDetalheContexto = {
  escopo: DreCpvDetalheEscopo;
  grupoProduto?: string;
};

/** CPV Nomus clicável: 6.1.1 / 6.1.2 / 6.2.2 e filhos por grupo. */
export function contextoDetalheCpv(node: DreEstruturaNo): DreCpvDetalheContexto | null {
  const codigo = node.codigo ?? '';
  if (!codigo) return null;

  if (codigo === '6.1.1' || codigo.startsWith('6.1.1.')) {
    return {
      escopo: 'direto',
      grupoProduto: codigo === '6.1.1' ? undefined : node.nome,
    };
  }
  if (codigo === '6.1.2' || codigo.startsWith('6.1.2.')) {
    return {
      escopo: 'indireto',
      grupoProduto: codigo === '6.1.2' ? undefined : node.nome,
    };
  }
  if (codigo === '6.2.2' || codigo.startsWith('6.2.2.')) {
    return {
      escopo: 'margem_mkp',
      grupoProduto: codigo === '6.2.2' ? undefined : node.nome,
    };
  }
  return null;
}
