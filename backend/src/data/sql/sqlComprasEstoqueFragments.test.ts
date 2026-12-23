import { describe, expect, it } from 'vitest';
import {
  formatarSetoresVinculoCobertura,
  SQL_JOIN_SALDO_CONSULTA,
  sqlJoinSaldoConsultaPorProdutos,
} from './sqlComprasEstoqueFragments.js';
import { buildSqlRegistroColetaPorProdutos, SQL_REGISTRO_COLETA_LEVE } from '../sqlRegistroColetaPrecos.js';

describe('formatarSetoresVinculoCobertura', () => {
  it('ordena e junta com | só os IDs do painel', () => {
    expect(formatarSetoresVinculoCobertura([20, 2, 19, 2, 99])).toBe('2|19|20');
    expect(formatarSetoresVinculoCobertura([19])).toBe('19');
    expect(formatarSetoresVinculoCobertura([])).toBe('');
  });
});

describe('sqlJoinSaldoConsultaPorProdutos', () => {
  it('restringe a window de saldo e o vínculo do setor 2 aos IDs pedidos', () => {
    const sql = sqlJoinSaldoConsultaPorProdutos([36225, 36225, 0, -1]);
    expect(sql).toContain('And sep.idProduto In (36225)');
    expect(sql).toContain('And sep_id.idProduto In (36225)');
    expect(sql).toContain('And pe.idProduto In (36225)');
    expect(sql).not.toContain('/*FILTRO_SALDO_PRODUTO*/');
    expect(sql).not.toBe(SQL_JOIN_SALDO_CONSULTA);
    expect(SQL_JOIN_SALDO_CONSULTA).not.toContain('sep.idProduto In');
    expect(SQL_JOIN_SALDO_CONSULTA).toContain('Max(sep.dataMovimentacao)');
  });

  it('sem IDs válidos mantém o join global', () => {
    expect(sqlJoinSaldoConsultaPorProdutos([])).toBe(SQL_JOIN_SALDO_CONSULTA);
  });
});

describe('buildSqlRegistroColetaPorProdutos', () => {
  it('usa o SQL leve com saldo restrito e sem join BOM de empenho', () => {
    const sql = buildSqlRegistroColetaPorProdutos([36225]);
    expect(SQL_REGISTRO_COLETA_LEVE).toContain("0 As 'Qtde Empenhada'");
    expect(sql).toContain('And sep.idProduto In (36225)');
    expect(sql).toContain("0 As 'Qtde Empenhada'");
    expect(sql).not.toContain('pq.idProdutoComponente As idprod');
  });
});
