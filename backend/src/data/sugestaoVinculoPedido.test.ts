import { describe, expect, it } from 'vitest';
import {
  extrairNotaParaBusca,
  sugestaoDePedidoMencionado,
  sugerirVinculos,
  type ItemPedidoBusca,
  type PedidoBusca,
} from './sugestaoVinculoPedido.js';

function itemPedido(
  parcial: Partial<ItemPedidoBusca> & Pick<ItemPedidoBusca, 'idItem' | 'descricao'> & { codigoFornecedor?: string | null }
): ItemPedidoBusca {
  const { codigoFornecedor, ...resto } = parcial;
  return {
    status: 'liberado',
    codigosFornecedor: codigoFornecedor ? [codigoFornecedor] : [],
    quantidade: 3,
    valorUnitario: 50,
    valorTotal: 150,
    ...resto,
  };
}

function pedido(parcial: Partial<PedidoBusca> & Pick<PedidoBusca, 'idPedido' | 'nome' | 'itens'>): PedidoBusca {
  return {
    dataEmissao: '2026-11-01',
    nomeFornecedor: 'Fornecedor',
    comprador: 'Ana',
    cnpj: null,
    mesmoFornecedor: true,
    ...parcial,
  };
}

const nota = {
  dataEmissao: '2026-12-01',
  itens: [
    {
      codigo: '134288',
      descricao: 'SACO PLAST 50X70 ALTA C/100',
      unidade: 'PC',
      quantidade: 3,
      valorUnitario: 50,
      valorTotal: 150,
    },
  ],
};

describe('extrairNotaParaBusca', () => {
  it('lê o CNPJ do emitente e o item da nota', () => {
    const xml = `<nfeProc><NFe><infNFe><emit><CNPJ>06.850.374/0001-82</CNPJ></emit>
      <det nItem="1"><prod><cProd>134288</cProd><xProd>SACO PLAST 50X70</xProd><uCom>PC</uCom><qCom>3.0000</qCom><vUnCom>50.00</vUnCom><vProd>150.00</vProd></prod></det>
      </infNFe></NFe></nfeProc>`;
    const extraido = extrairNotaParaBusca(xml);
    expect(extraido.cnpj).toBe('06850374000182');
    expect(extraido.itens[0]).toMatchObject({ codigo: '134288', quantidade: 3, valorTotal: 150 });
  });
});

describe('sugerirVinculos', () => {
  it('marca igual quando código, quantidade e valor fecham', () => {
    const sugestoes = sugerirVinculos(nota, [
      pedido({
        idPedido: 1,
        nome: 'PC1',
        itens: [itemPedido({ idItem: 1, descricao: 'OUTRO NOME', codigoFornecedor: '134288' })],
      }),
    ]);
    expect(sugestoes).toHaveLength(1);
    expect(sugestoes[0]).toMatchObject({ qualidade: 'igual', papel: 'sugerido', sinais: ['cnpj', 'codigo'] });
  });

  it('desempata dois liberados iguais pela emissão mais próxima da nota', () => {
    const sugestoes = sugerirVinculos(nota, [
      pedido({
        idPedido: 1,
        nome: 'PC-LONGE',
        dataEmissao: '2026-01-10',
        itens: [itemPedido({ idItem: 1, descricao: 'SACO PLAST 50X70 ALTA C/100', codigoFornecedor: '134288' })],
      }),
      pedido({
        idPedido: 2,
        nome: 'PC-PERTO',
        dataEmissao: '2026-11-20',
        itens: [itemPedido({ idItem: 2, descricao: 'SACO PLAST 50X70 ALTA C/100', codigoFornecedor: '134288' })],
      }),
    ]);
    expect(sugestoes.map((item) => item.nome)).toEqual(['PC-PERTO', 'PC-LONGE']);
    expect(sugestoes[0]).toMatchObject({ papel: 'sugerido', desempate: true });
    expect(sugestoes[1]?.papel).toBe('tambem_igual');
  });

  it('na mesma distância, fica o pedido emitido antes da nota', () => {
    const sugestoes = sugerirVinculos(nota, [
      pedido({
        idPedido: 1,
        nome: 'PC-DEPOIS',
        dataEmissao: '2026-12-11',
        itens: [itemPedido({ idItem: 1, descricao: 'SACO PLAST 50X70 ALTA C/100', codigoFornecedor: '134288' })],
      }),
      pedido({
        idPedido: 2,
        nome: 'PC-ANTES',
        dataEmissao: '2026-11-21',
        itens: [itemPedido({ idItem: 2, descricao: 'SACO PLAST 50X70 ALTA C/100', codigoFornecedor: '134288' })],
      }),
    ]);
    expect(sugestoes[0]?.nome).toBe('PC-ANTES');
  });

  it('sugere o pedido aguardando liberação e avisa o status', () => {
    const sugestoes = sugerirVinculos(nota, [
      pedido({
        idPedido: 9,
        nome: 'PC-ESPERA',
        itens: [
          itemPedido({
            idItem: 9,
            descricao: 'SACO PLAST 50X70 ALTA C/100',
            codigoFornecedor: '134288',
            status: 'aguardando_liberacao',
          }),
        ],
      }),
    ]);
    expect(sugestoes[0]).toMatchObject({
      qualidade: 'igual',
      status: 'aguardando_liberacao',
      aguardandoLiberacao: true,
    });
  });

  it('descrição parecida com o mesmo valor e outra quantidade fica parecida', () => {
    const sugestoes = sugerirVinculos(nota, [
      pedido({
        idPedido: 3,
        nome: 'PC28150',
        itens: [
          itemPedido({
            idItem: 3,
            descricao: 'SACO 50X70 PARA ASSENTO/ENCOSTO',
            codigoFornecedor: '134663',
            quantidade: 300,
            valorUnitario: 0.5,
            valorTotal: 150,
          }),
        ],
      }),
    ]);
    expect(sugestoes[0]).toMatchObject({
      nome: 'PC28150',
      qualidade: 'parecido',
      confianca: 'firme',
      motivosDuvida: [],
      sinais: ['cnpj', 'descricao'],
    });
    expect(sugestoes[0]?.itens[0]).toMatchObject({ quantidadeIgual: false, valorIgual: true });
  });

  it('parecido com total e data distantes fica em dúvida', () => {
    const sugestoes = sugerirVinculos(
      {
        dataEmissao: '2026-12-02',
        itens: [
          {
            codigo: '000000000000100003',
            descricao: 'ONU 1075 GLP 2,1 GAS',
            unidade: 'KG',
            quantidade: 1072,
            valorUnitario: 7.11,
            valorTotal: 7191.27,
          },
        ],
      },
      [
        pedido({
          idPedido: 26575,
          nome: 'PC26575',
          dataEmissao: '2026-05-28',
          itens: [
            itemPedido({
              idItem: 1,
              descricao: 'Gás GLP granel',
              codigoFornecedor: '000000000000100003',
              quantidade: 1268,
              valorUnitario: 6.51,
              valorTotal: 8261.68,
            }),
          ],
        }),
      ],
    );
    expect(sugestoes[0]).toMatchObject({
      qualidade: 'parecido',
      confianca: 'duvida',
      motivosDuvida: ['valor', 'data'],
    });
  });

  it('parecido com o mesmo total e emissão distante fica em dúvida só pela data', () => {
    const sugestoes = sugerirVinculos(nota, [
      pedido({
        idPedido: 8,
        nome: 'PC-ANTIGO',
        dataEmissao: '2026-06-01',
        itens: [
          itemPedido({
            idItem: 8,
            descricao: 'SACO 50X70 PARA ASSENTO/ENCOSTO',
            codigoFornecedor: '134663',
            quantidade: 300,
            valorUnitario: 0.5,
            valorTotal: 150,
          }),
        ],
      }),
    ]);
    expect(sugestoes[0]).toMatchObject({ confianca: 'duvida', motivosDuvida: ['data'] });
  });

  it('parecido com total distante e emissão próxima fica em dúvida só pelo valor', () => {
    const sugestoes = sugerirVinculos(nota, [
      pedido({
        idPedido: 7,
        nome: 'PC-VALOR',
        dataEmissao: '2026-11-20',
        itens: [
          itemPedido({
            idItem: 7,
            descricao: 'SACO PLAST 50X70 ALTA C/100',
            codigoFornecedor: '134288',
            quantidade: 3,
            valorUnitario: 80,
            valorTotal: 240,
          }),
        ],
      }),
    ]);
    expect(sugestoes[0]).toMatchObject({ qualidade: 'parecido', confianca: 'duvida', motivosDuvida: ['valor'] });
  });

  it('mostra o pedido escrito na nota mesmo sem semelhança de item', () => {
    const citado = pedido({
      idPedido: 12,
      nome: 'PC28212',
      itens: [
        itemPedido({
          idItem: 12,
          descricao: 'CAIXA BEBEDOURO 25 LITROS',
          codigoFornecedor: 'OUTRO',
          status: 'atendido_totalmente',
        }),
      ],
    });
    expect(sugerirVinculos(nota, [citado])).toEqual([]);
    const sugestao = sugestaoDePedidoMencionado(nota, citado);
    expect(sugestao).toMatchObject({
      nome: 'PC28212',
      mencionado: true,
      confianca: 'firme',
      status: 'atendido_totalmente',
      sinais: ['mencionado', 'cnpj'],
    });
    expect(sugestao.itens.some((item) => item.descricaoPedido === 'CAIXA BEBEDOURO 25 LITROS')).toBe(true);
  });

  it('não sugere pedido de outro fornecedor sem código em comum', () => {
    const sugestoes = sugerirVinculos(nota, [
      pedido({
        idPedido: 4,
        nome: 'PC-OUTRO',
        mesmoFornecedor: false,
        itens: [itemPedido({ idItem: 4, descricao: 'SACO PLAST 50X70 ALTA C/100', codigoFornecedor: '999' })],
      }),
    ]);
    expect(sugestoes).toEqual([]);
  });
});
