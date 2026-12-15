import { describe, expect, it } from 'vitest';
import { buildEmpenhoLiquidoSimuladorComponentes } from '../data/sqlRegistroColetaPrecos.js';
import {
  distribuirCoberturaGlobal,
  itemPropostaElegivel,
  liquidoGlobal,
  liquidoPisoPorPa,
} from './simuladorPropostasRegras.js';

describe('Simulador de Propostas — elegibilidade', () => {
  it('aceita item em aberto sem pedido gerado', () => {
    expect(itemPropostaElegivel({ status: 2, idRejeicao: null, vinculadoPedido: false })).toBe(true);
    expect(itemPropostaElegivel({ status: 1, idRejeicao: 0, vinculadoPedido: false })).toBe(true);
  });

  it('exclui rejeitado, pedido gerado e item já vinculado a pedido', () => {
    expect(itemPropostaElegivel({ status: 7, idRejeicao: null, vinculadoPedido: false })).toBe(false);
    expect(itemPropostaElegivel({ status: 6, idRejeicao: null, vinculadoPedido: false })).toBe(false);
    expect(itemPropostaElegivel({ status: 2, idRejeicao: 15, vinculadoPedido: false })).toBe(false);
    expect(itemPropostaElegivel({ status: 2, idRejeicao: null, vinculadoPedido: true })).toBe(false);
  });
});

describe('Simulador de Propostas — grade igual ao modal', () => {
  const linhas = [
    { nome: 'PD 1', data: '2026-12-01', brutoBom: 10, vendaDireta: 0 },
    { nome: 'CP 10', data: '2026-12-10', brutoBom: 8, vendaDireta: 2 },
    { nome: 'PD 2', data: '2026-12-20', brutoBom: 6, vendaDireta: 0 },
  ];

  it('a soma das linhas fecha com o líquido global e a data não muda o total', () => {
    const cedo = distribuirCoberturaGlobal(
      linhas.map((l) => (l.nome === 'CP 10' ? { ...l, data: '2026-11-01' } : l)),
      12
    );
    const tarde = distribuirCoberturaGlobal(linhas, 12);
    const brutoBom = 10 + 8 + 6;
    const vendaDireta = 2;
    const grade = liquidoGlobal(brutoBom, 12, vendaDireta);
    expect(cedo.total).toBe(grade);
    expect(tarde.total).toBe(grade);
    expect(cedo.linhas.reduce((s, l) => s + l.liquido, 0)).toBeCloseTo(grade, 5);
    expect(tarde.linhas.reduce((s, l) => s + l.liquido, 0)).toBeCloseTo(grade, 5);
    const cobertoCedo = cedo.linhas.find((l) => l.nome === 'CP 10')?.coberto ?? 0;
    const cobertoTarde = tarde.linhas.find((l) => l.nome === 'CP 10')?.coberto ?? 0;
    expect(cobertoCedo).toBeGreaterThan(cobertoTarde);
  });

  it('piso por PA não deixa o estoque de um acabado abater o outro', () => {
    const total = liquidoPisoPorPa(
      [
        { bruto: 10, estoqueEquiv: 4 },
        { bruto: 6, estoqueEquiv: 20 },
      ],
      3
    );
    expect(total).toBe(10 - 4 + 3);
  });
});

describe('Simulador de Propostas — SQL do empenho', () => {
  const demandas = [{ idProduto: 99, qtde: 4.5 }];

  it('soma a proposta ao pedido com piso por PA', () => {
    const { sql, params } = buildEmpenhoLiquidoSimuladorComponentes(true, [10, 11], {
      substituirPedidos: false,
      demandas,
    });
    expect(sql).toContain('(Coalesce(pab.saldo, 0) + Coalesce(sim_pab.qtde, 0))');
    expect(sql).toContain('Select 99 As idProduto, 4.5 As qtde');
    expect(sql).toContain('Sum(Greatest(0,');
    expect(params).toEqual([10, 11, 10, 11, 10, 11]);
  });

  it('no escopo da proposta troca o pedido e mantém piso por PA', () => {
    const { sql } = buildEmpenhoLiquidoSimuladorComponentes(false, [10], {
      substituirPedidos: true,
      demandas,
    });
    expect(sql).toContain('Coalesce(sim_pab.qtde, 0)');
    expect(sql).not.toContain('Coalesce(pab.saldo, 0)');
    expect(sql).toContain('Sum(Greatest(0,');
    expect(sql).toContain('Coalesce(sim_outer.qtde, 0)');
    expect(sql).not.toContain('Coalesce(empd.saldo, 0)');
  });
});
