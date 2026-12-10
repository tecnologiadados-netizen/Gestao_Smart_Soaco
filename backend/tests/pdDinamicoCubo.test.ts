import { describe, expect, it } from 'vitest';
import {
  agruparCubo,
  extrairItem,
  extrairLinha,
  type LinhaPedidoPdDinamico,
} from '../src/services/pdDinamicoCubo.js';

function row(parcial: LinhaPedidoPdDinamico = {}): LinhaPedidoPdDinamico {
  return {
    Emissao: new Date('2026-03-01T00:00:00.000Z'),
    'Data de entrega': '2026-04-02',
    previsao_entrega_atualizada: new Date('2026-05-03T00:00:00.000Z'),
    PD: 'PD 10',
    TipoF: 'Carrada',
    'Tipo Pedido': 'Padrão',
    Observacoes: 'ROTA 1',
    'Setor de Producao': 'Pintura',
    Cliente: 'Cliente A',
    'Vendedor/Representante': 'Vend',
    'Entrada/A vista Ate 10d': 'A vista',
    Card: 'Card',
    UF: 'PI',
    'Municipio de entrega': 'Teresina',
    'Grupo de produto': 'G1',
    'Metodo de Entrega': 'Entrega',
    'Qtde Pendente Real': 2.4,
    'Saldo a Faturar Real': 10.126,
    Cod: 'ABC',
    'Descricao do produto': 'Produto X',
    ...parcial,
  };
}

describe('pdDinamicoCubo', () => {
  it('lê as dimensões do Gerenciador e arredonda as medidas', () => {
    const linha = extrairLinha(row());
    expect(linha.emissao).toBe('2026-03-01');
    expect(linha.dataOriginal).toBe('2026-04-02');
    expect(linha.previsaoAtual).toBe('2026-05-03');
    expect(linha.pd).toBe('PD 10');
    expect(linha.tipoF).toBe('Carrada');
    expect(linha.card).toBe('Card');
    expect(linha.qtdePendenteReal).toBe(2.4);
    expect(linha.saldoFaturarReal).toBe(10.13);
  });

  it('agrupa a mesma tupla e separa setor diferente', () => {
    const a = extrairLinha(row());
    const b = extrairLinha(row({ 'Qtde Pendente Real': 1, 'Saldo a Faturar Real': 0.02 }));
    const c = extrairLinha(row({ 'Setor de Producao': 'Corte', 'Qtde Pendente Real': 4, 'Saldo a Faturar Real': 3 }));
    const grupos = agruparCubo([a, b, c]);
    expect(grupos).toHaveLength(2);
    const pintura = grupos.find((g) => g.setorProducao === 'Pintura');
    const corte = grupos.find((g) => g.setorProducao === 'Corte');
    expect(pintura?.qtdePendenteReal).toBe(3.4);
    expect(pintura?.saldoFaturarReal).toBe(10.15);
    expect(corte?.qtdePendenteReal).toBe(4);
    expect(corte?.saldoFaturarReal).toBe(3);
  });

  it('o item traz código e descrição sem mudar as medidas da linha', () => {
    const item = extrairItem(row());
    expect(item.codigo).toBe('ABC');
    expect(item.descricao).toBe('Produto X');
    expect(item.saldoFaturarReal).toBe(extrairLinha(row()).saldoFaturarReal);
  });
});
