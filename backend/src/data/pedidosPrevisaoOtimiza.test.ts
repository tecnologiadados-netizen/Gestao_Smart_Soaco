import { describe, expect, it } from 'vitest';
import type { PedidoRow } from './pedidosRepository.js';
import {
  chaveCodigoPedido,
  filtrarEPaginarPrevisaoOtimiza,
  interpretarFiltroPrevisaoOtimiza,
  itemPrevisaoDoPedido,
} from './pedidosPrevisaoOtimiza.js';

function linha(parcial: Record<string, unknown>): PedidoRow {
  return {
    id_pedido: '1-10-1',
    cliente: 'Cliente',
    produto: 'Produto',
    qtd: 1,
    previsao_entrega: new Date(2026, 11, 20),
    previsao_entrega_atualizada: new Date(2026, 11, 30),
    PD: 'PD 48466',
    Cod: 'ABC123',
    Observacoes: 'ROTA NORTE',
    ...parcial,
  } as PedidoRow;
}

describe('contrato previsão Otimiza', () => {
  it('normaliza PD com ou sem prefixo', () => {
    expect(chaveCodigoPedido('PD 48466')).toBe('48466');
    expect(chaveCodigoPedido('48466')).toBe('48466');
  });

  it('lê filtros no envelope do Otimiza', () => {
    const filtro = interpretarFiltroPrevisaoOtimiza({
      keywords: ['PD 48466', '48467'],
      codigoItem: 'ABC123',
      limit: 50,
      offset: 10,
    });
    expect(filtro.pedidos).toEqual(['PD 48466', '48467']);
    expect(filtro.itens).toEqual(['ABC123']);
    expect(filtro.limit).toBe(50);
    expect(filtro.offset).toBe(10);
  });

  it('devolve código do pedido, código do item e previsão atual da grade', () => {
    expect(itemPrevisaoDoPedido(linha({}))).toEqual({
      codigoPedido: 'PD 48466',
      codigoItem: 'ABC123',
      previsaoAtual: '2026-12-30',
      previsaoAtualRotulo: null,
      carradaEmFormacao: false,
      pedidoEmStandby: false,
    });
  });

  it('em standby devolve Sem informação no lugar da data', () => {
    expect(
      itemPrevisaoDoPedido(
        linha({
          motivo_ultimo_ajuste: 'Pedido em standby',
          previsao_entrega_atualizada: new Date(2027, 11, 30),
        })
      )
    ).toEqual({
      codigoPedido: 'PD 48466',
      codigoItem: 'ABC123',
      previsaoAtual: 'Sem informação',
      previsaoAtualRotulo: 'Sem informação',
      carradaEmFormacao: false,
      pedidoEmStandby: true,
    });
  });

  it('em formação a grade não mostra data', () => {
    expect(
      itemPrevisaoDoPedido(
        linha({
          Observacoes: 'ROTA CONSTRUCAO',
        })
      )
    ).toMatchObject({
      previsaoAtual: null,
      previsaoAtualRotulo: 'Carrada em formação',
      carradaEmFormacao: true,
      pedidoEmStandby: false,
    });
  });

  it('filtra por PD e pagina como o list-requests', () => {
    const linhas = [
      linha({ PD: 'PD 48466', Cod: 'A' }),
      linha({ PD: 'PD 48466', Cod: 'B' }),
      linha({ PD: 'PD 99999', Cod: 'A' }),
    ];
    const pagina = filtrarEPaginarPrevisaoOtimiza(
      linhas,
      interpretarFiltroPrevisaoOtimiza({ pd: '48466', limit: 1, offset: 1 })
    );
    expect(pagina.total).toBe(2);
    expect(pagina.results).toHaveLength(1);
    expect(pagina.results[0]?.codigoItem).toBe('B');
  });
});
