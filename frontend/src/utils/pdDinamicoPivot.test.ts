import { describe, expect, it } from 'vitest';
import {
  CAMPOS_LINHA_PADRAO,
  PD_DINAMICO_VAZIO,
  agruparPdDinamico,
  filtrarPdDinamico,
  itensDaLinhaPdDinamico,
  opcoesCampoPdDinamico,
  sanitizarLayoutPdDinamico,
  totaisConferemPdDinamico,
  type PdDinamicoItem,
  type PdDinamicoLinha,
} from './pdDinamicoPivot';

function linha(parcial: Partial<PdDinamicoLinha> = {}): PdDinamicoLinha {
  return {
    emissao: '2026-01-10',
    dataOriginal: '2026-02-01',
    previsaoAtual: '2026-03-01',
    pd: 'PD 1',
    tipoF: 'Carrada',
    tipoPedido: 'Padrão',
    observacoes: 'ROTA A',
    setorProducao: 'Pintura',
    cliente: 'Ana Souza',
    vendedor: 'Vend',
    aVista: 'A vista',
    card: 'Card',
    uf: 'PI',
    municipio: 'Teresina',
    grupoProduto: 'G1',
    metodo: 'Entrega',
    qtdePendenteReal: 2,
    saldoFaturarReal: 10,
    ...parcial,
  };
}

function item(parcial: Partial<PdDinamicoItem> = {}): PdDinamicoItem {
  return { ...linha(parcial), codigo: 'C1', descricao: 'Produto', ...parcial };
}

describe('pdDinamicoPivot', () => {
  const linhas = [
    linha(),
    linha({ qtdePendenteReal: 3, saldoFaturarReal: 5.5, setorProducao: 'Corte' }),
    linha({ pd: 'PD 2', cliente: 'Bruno Ltda', tipoF: 'Retirada', qtdePendenteReal: 1, saldoFaturarReal: 4, card: '' }),
  ];

  it('agrupa pelas colunas de linha e soma as medidas', () => {
    const grupos = agruparPdDinamico(linhas, ['pd', 'cliente']);
    expect(grupos).toHaveLength(2);
    const pd1 = grupos.find((g) => g.valores.pd === 'PD 1');
    expect(pd1?.qtdePendenteReal).toBe(5);
    expect(pd1?.saldoFaturarReal).toBe(15.5);
    expect(pd1?.pds).toEqual(['PD 1']);
  });

  it('filtra pela faixa e a busca com % não envolve o termo de novo', () => {
    const soRetirada = filtrarPdDinamico(linhas, { tipoF: ['Retirada'] }, '');
    expect(soRetirada).toHaveLength(1);
    expect(soRetirada[0]?.pd).toBe('PD 2');

    const prefixo = filtrarPdDinamico(linhas, {}, 'Bru%');
    expect(prefixo.map((l) => l.pd)).toEqual(['PD 2']);

    const contem = filtrarPdDinamico(linhas, {}, 'souza');
    expect(contem).toHaveLength(2);
  });

  it('as opções de um filtro respeitam os outros filtros', () => {
    const opcoes = opcoesCampoPdDinamico(linhas, 'setorProducao', { tipoF: ['Retirada'] }, '');
    expect(opcoes).toEqual(['Pintura']);
    const cards = opcoesCampoPdDinamico(linhas, 'card', {}, '');
    expect(cards).toContain('Card');
    expect(cards).toContain(PD_DINAMICO_VAZIO);
  });

  it('as sublinhas do PD somam exatamente a linha da grade', () => {
    const filtradas = filtrarPdDinamico(linhas, { tipoF: ['Carrada'] }, '');
    const grupos = agruparPdDinamico(filtradas, CAMPOS_LINHA_PADRAO);
    expect(grupos).toHaveLength(1);
    const grupo = grupos[0]!;
    const itens = [
      item({ codigo: 'A', qtdePendenteReal: 2, saldoFaturarReal: 10 }),
      item({ codigo: 'B', setorProducao: 'Corte', qtdePendenteReal: 3, saldoFaturarReal: 5.5 }),
      item({ pd: 'PD 2', cliente: 'Bruno Ltda', tipoF: 'Retirada', codigo: 'C', qtdePendenteReal: 9, saldoFaturarReal: 99 }),
    ];
    const sub = itensDaLinhaPdDinamico(itens, CAMPOS_LINHA_PADRAO, grupo.valores, { tipoF: ['Carrada'] }, '');
    expect(sub.map((s) => s.codigo).sort()).toEqual(['A', 'B']);
    expect(totaisConferemPdDinamico(sub, grupo)).toBe(true);
  });

  it('mantém campo oculto fora da linha e do filtro', () => {
    const layout = sanitizarLayoutPdDinamico(['pd', 'cliente'], ['tipoF']);
    expect(layout.linha).toEqual(['pd', 'cliente']);
    expect(layout.filtro).toEqual(['tipoF']);
    expect(sanitizarLayoutPdDinamico([], []).linha).toEqual(CAMPOS_LINHA_PADRAO);
  });
});