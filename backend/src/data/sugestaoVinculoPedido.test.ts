import { describe, expect, it } from 'vitest';
import {
  extrairNotaParaBusca,
  fatorUnidadeComercial,
  relacaoNomeFornecedor,
  statusItemPedidoSugestao,
  juntarSugestoes,
  sugestaoDePedidoMencionado,
  pedidoAbertoParaSugestao,
  pedidoAtendidoPorVinculoCompleto,
  pedidoFinalizado,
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
    expect(sugestoes[0]?.itens[0]).toMatchObject({ quantidadeIgual: true, valorIgual: true, fatorUnidade: 100 });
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
          status: 'liberado',
        }),
      ],
    });
    expect(sugerirVinculos(nota, [citado])).toEqual([]);
    const sugestao = sugestaoDePedidoMencionado(nota, citado);
    expect(sugestao).toMatchObject({
      nome: 'PC28212',
      mencionado: true,
      confianca: 'firme',
      status: 'liberado',
      sinais: ['mencionado', 'cnpj'],
    });
    expect(sugestao.itens.some((item) => item.descricaoPedido === 'CAIXA BEBEDOURO 25 LITROS')).toBe(true);
  });

  it('considera finalizado o pedido atendido totalmente ou atendido com corte', () => {
    const total = pedido({
      idPedido: 12,
      nome: 'PC28212',
      itens: [itemPedido({ idItem: 12, descricao: 'CAIXA BEBEDOURO 25 LITROS', status: 'atendido_totalmente' })],
    });
    const corte = pedido({
      idPedido: 28375,
      nome: 'PC28375',
      itens: [itemPedido({ idItem: 1, descricao: 'BOBINA INTERNA FINA FRIA 0,40X1000MM', status: 'atendido_com_corte' })],
    });
    expect(pedidoFinalizado(total)).toBe(true);
    expect(pedidoFinalizado(corte)).toBe(true);
    expect(pedidoAbertoParaSugestao(total)).toBeNull();
    expect(pedidoAbertoParaSugestao(corte)).toBeNull();
  });

  it('lê cento da nota e unidade do pedido no mesmo fator', () => {
    expect(fatorUnidadeComercial(10, 1000, 6.5, 0.06711)).toBe(100);
    expect(fatorUnidadeComercial(15, 1500, 52.42, 0.54123)).toBe(100);
    expect(fatorUnidadeComercial(70, 70, 28, 28.91)).toBeNull();
    expect(fatorUnidadeComercial(150, 300, 7.8, 7.8)).toBeNull();
    const sugestoes = sugerirVinculos(
      {
        dataEmissao: '2026-11-30',
        valor: 65,
        itens: [
          {
            codigo: 'PE78.031',
            descricao: 'PONTEIRA 7/8 EXTERNA PE PRETO',
            unidade: 'CT',
            quantidade: 10,
            valorUnitario: 6.5,
            valorTotal: 65,
          },
        ],
      },
      [
        pedido({
          idPedido: 1,
          nome: 'PC28435',
          itens: [
            itemPedido({
              idItem: 1,
              descricao: 'PONTEIRA PLASTICA REDONDA EXTERNA 7/8',
              codigoFornecedor: 'PE78.031',
              unidade: 'UN',
              quantidade: 1000,
              valorUnitario: 0.06711,
              valorTotal: 67.11,
            }),
          ],
        }),
      ],
    );
    expect(sugestoes[0]?.itens[0]).toMatchObject({
      fatorUnidade: 100,
      quantidadeIgual: true,
      unidadeNota: 'CT',
      unidadePedido: 'UN',
      qtdePedido: 1000,
    });
  });

  it('item com liberação gravada não fica aguardando, mesmo com status 3', () => {
    expect(statusItemPedidoSugestao(3, 1)).toBe('liberado');
    expect(statusItemPedidoSugestao(3, 0)).toBe('aguardando_liberacao');
    expect(statusItemPedidoSugestao(2, null)).toBe('liberado');
    expect(statusItemPedidoSugestao(1, 1)).toBe('atendido_totalmente');
    expect(statusItemPedidoSugestao(4, 1)).toBe('atendido_parcialmente');
  });

  it('usa o total do pedido e não a soma dos produtos', () => {
    const sugestoes = sugerirVinculos(nota, [
      pedido({
        idPedido: 50,
        nome: 'PC28504',
        valorTotal: 3967.12,
        itens: [itemPedido({ idItem: 50, descricao: 'FECHADURA', codigoFornecedor: '134288', valorTotal: 3725 })],
      }),
    ]);
    expect(sugestoes[0]?.valor).toBe(3967.12);
  });

  it('devolve um pedido para cada item quando a nota tem mais de um pedido', () => {
    const sugestoes = sugerirVinculos(
      {
        dataEmissao: '2026-11-30',
        valor: 142,
        itens: [
          {
            codigo: '3855',
            descricao: 'BITS CRUZADO 1/4X50MM N2',
            unidade: 'UN',
            quantidade: 8,
            valorUnitario: 3.3,
            valorTotal: 26.4,
          },
          {
            codigo: '1173',
            descricao: 'LIMPA CONTATO 300ML',
            unidade: 'UN',
            quantidade: 1,
            valorUnitario: 18.9,
            valorTotal: 18.9,
          },
          {
            codigo: '3611',
            descricao: 'TRENA BOLSO STARRET 5MTS',
            unidade: 'UN',
            quantidade: 3,
            valorUnitario: 28.9,
            valorTotal: 86.7,
          },
        ],
      },
      [
        pedido({
          idPedido: 1,
          nome: 'PC28407',
          valorTotal: 83.99,
          itens: [
            itemPedido({
              idItem: 1,
              descricao: 'TRENA 5 M',
              codigoFornecedor: '3611',
              quantidade: 3,
              valorUnitario: 26,
              valorTotal: 78,
            }),
          ],
        }),
        pedido({
          idPedido: 2,
          nome: 'PC28434',
          valorTotal: 24,
          itens: [
            itemPedido({
              idItem: 2,
              descricao: 'BITS PONTA PHILLIPS 1/4X50MM',
              codigoFornecedor: '000011407',
              quantidade: 8,
              valorUnitario: 3,
              valorTotal: 24,
            }),
          ],
        }),
      ],
    );
    expect(sugestoes.map((item) => item.nome).sort()).toEqual(['PC28407', 'PC28434']);
    expect(sugestoes.every((item) => item.papel === 'sugerido')).toBe(true);
  });

  it('liga os itens da nota ao pedido quando o código está na descrição e o preço é o mesmo', () => {
    const sugestoes = sugerirVinculos(
      {
        dataEmissao: '2026-11-26',
        valor: 7705.28,
        itens: [
          {
            codigo: 'MP4794',
            descricao: 'PERFIL P.ETIQ HOME 8 VM8004 1290MM',
            unidade: 'UN',
            quantidade: 150,
            valorUnitario: 7.8,
            valorTotal: 1170,
          },
          {
            codigo: 'MP4961',
            descricao: 'PERFIL P.ETIQ HOME 8 AM3010 1290MM',
            unidade: 'UN',
            quantidade: 700,
            valorUnitario: 7.8,
            valorTotal: 5460,
          },
          {
            codigo: 'MP7783',
            descricao: 'PERFIL P.ETIQ HOME 8 AM3010 1000MM',
            unidade: 'UN',
            quantidade: 100,
            valorUnitario: 6.05,
            valorTotal: 605,
          },
        ],
      },
      [
        pedido({
          idPedido: 32,
          nome: 'PC28432',
          dataEmissao: '2026-11-26',
          valorTotal: 15410.55,
          itens: [
            itemPedido({
              idItem: 1,
              descricao: 'PERFIL PORTA ETIQUETA COMERCIAL 1290 MM -VERMELHO - 8004',
              codigoFornecedor: 'VM8004',
              quantidade: 300,
              valorUnitario: 7.8,
              valorTotal: 2340,
            }),
            itemPedido({
              idItem: 2,
              descricao: 'PERFIL PORTA ETIQUETA COMERCIAL 1290 MM - AMARELO - 3010',
              codigoFornecedor: 'MP4961',
              quantidade: 1400,
              valorUnitario: 7.8,
              valorTotal: 10920,
            }),
            itemPedido({
              idItem: 3,
              descricao: 'PERFIL PORTA ETIQUETA COMERCIAL 1000 MM - AMARELO - 3010',
              quantidade: 200,
              valorUnitario: 6.05,
              valorTotal: 1210,
            }),
          ],
        }),
      ],
    );
    expect(sugestoes).toHaveLength(1);
    expect(sugestoes[0]?.itens).toHaveLength(3);
    expect(sugestoes[0]?.valor).toBe(15410.55);
    expect(sugestoes[0]?.confianca).toBe('firme');
  });

  it('liga pela razão social quando as quantidades fecham e ignora outra nota da mesma razão', () => {
    expect(relacaoNomeFornecedor('RMC COMERCIO DE ALIMENTOS LTDA', 'RMC COMERCIO DE ALIMENTOS LTDA')).toBe('igual');
    expect(relacaoNomeFornecedor('MATEUS SUPERMERCADOS S.A.', 'ARMAZEM MATEUS S.A. - MIX MATEUS')).toBe('token');
    const pc = pedido({
      idPedido: 507,
      nome: 'PC28507',
      valorTotal: 66.37,
      mesmoFornecedor: true,
      vinculoFornecedor: 'nome',
      itens: [
        itemPedido({ idItem: 1, descricao: 'AÇUCAR CRISTAL 1KG', quantidade: 10, valorUnitario: 3.4, valorTotal: 34 }),
        itemPedido({
          idItem: 2,
          descricao: 'VASSOURA DE PALHA - CARNAÚBA',
          quantidade: 6,
          valorUnitario: 2.9,
          valorTotal: 17.4,
        }),
        itemPedido({ idItem: 3, descricao: 'POLPA DE FRUTA - CAJA', quantidade: 3, valorUnitario: 4.99, valorTotal: 14.97 }),
      ],
    });
    const certa = sugerirVinculos(
      {
        dataEmissao: '2026-11-28',
        valor: 66.91,
        itens: [
          {
            codigo: '14060',
            descricao: 'ACUCAR CRISTAL OLHO D AGUA 1KG',
            unidade: 'UN',
            quantidade: 10,
            valorUnitario: 3.89,
            valorTotal: 38.9,
          },
          {
            codigo: '28853',
            descricao: 'VASSOURA PALHA MILTON',
            unidade: 'UN',
            quantidade: 6,
            valorUnitario: 2.99,
            valorTotal: 17.94,
          },
          {
            codigo: '391937',
            descricao: 'POLPA FRUTA 400G ACEROLA',
            unidade: 'UN',
            quantidade: 3,
            valorUnitario: 4.99,
            valorTotal: 14.97,
          },
        ],
      },
      [pc],
    );
    expect(certa[0]).toMatchObject({ nome: 'PC28507', valor: 66.37 });
    expect(certa[0]?.sinais).toContain('nome');
    const outra = sugerirVinculos(
      {
        dataEmissao: '2026-11-27',
        valor: 29.58,
        itens: [
          {
            codigo: '14060',
            descricao: 'ACUCAR CRISTAL OLHO D AGUA 1KG',
            unidade: 'UN',
            quantidade: 2,
            valorUnitario: 3.89,
            valorTotal: 7.78,
          },
          {
            codigo: '42808',
            descricao: 'CAFE MOIDO STA CLARA 250G VACUO',
            unidade: 'UN',
            quantidade: 2,
            valorUnitario: 10.9,
            valorTotal: 21.8,
          },
        ],
      },
      [pc],
    );
    expect(outra).toEqual([]);
  });

  it('desempata pelo saldo a receber quando a nota traz o que ainda falta', () => {
    const notaCaixa = {
      dataEmissao: '2026-11-30',
      valor: 1620,
      itens: [
        {
          codigo: 'BBSA25',
          descricao: 'CAIXA BEBEDOURO 25 LITROS - COR NATURAL - 1,750G - SO ACO',
          unidade: 'PC',
          quantidade: 11,
          valorUnitario: 20,
          valorTotal: 220,
        },
        {
          codigo: 'BBSA50',
          descricao: 'CAIXA BEBEDOURO 50 LITROS - COR NATURAL - 2,250G - SO ACO',
          unidade: 'PC',
          quantidade: 56,
          valorUnitario: 25,
          valorTotal: 1400,
        },
      ],
    };
    const parcial = pedido({
      idPedido: 28212,
      nome: 'PC28212',
      itens: [
        itemPedido({
          idItem: 1,
          descricao: 'TANQUE CAIXA DE BEBEDOURO 25L - 310X328X404 MM',
          quantidade: 50,
          qtdeAtendida: 39,
          valorUnitario: 20,
          valorTotal: 1000,
          status: 'atendido_parcialmente',
        }),
        itemPedido({
          idItem: 2,
          descricao: 'TANQUE CAIXA DE BEBEDOURO 50L - 425X433X404 MM',
          quantidade: 121,
          qtdeAtendida: 65,
          valorUnitario: 25,
          valorTotal: 3025,
          status: 'atendido_parcialmente',
        }),
      ],
    });
    const novo = pedido({
      idPedido: 28501,
      nome: 'PC28501',
      itens: [
        itemPedido({
          idItem: 3,
          descricao: 'TANQUE CAIXA DE BEBEDOURO 25L - 310X328X404 MM',
          quantidade: 50,
          qtdeAtendida: 0,
          valorUnitario: 20,
          valorTotal: 1000,
        }),
        itemPedido({
          idItem: 4,
          descricao: 'TANQUE CAIXA DE BEBEDOURO 50L - 425X433X404 MM',
          quantidade: 100,
          qtdeAtendida: 0,
          valorUnitario: 25,
          valorTotal: 2500,
        }),
      ],
    });
    const sugestoes = sugerirVinculos(notaCaixa, [novo, parcial]);
    expect(sugestoes.map((item) => item.nome)).toEqual(['PC28212']);
    expect(sugestoes[0]).toMatchObject({ desempate: true, criterioDesempate: 'saldo', qualidade: 'parecido' });
    expect(sugestoes[0]?.itens.map((item) => item.qtdeSaldo)).toEqual([11, 56]);
    expect(sugestoes[0]?.itens.every((item) => item.peloSaldo && item.quantidadeIgual && item.valorIgual)).toBe(true);

    const citado = sugestaoDePedidoMencionado(notaCaixa, parcial);
    const junto = juntarSugestoes([citado], sugerirVinculos(notaCaixa, [novo, parcial]));
    expect(junto.map((item) => item.nome)).toEqual(['PC28212']);
    expect(junto[0]?.criterioDesempate).toBe('saldo');
  });

  it('não sugere pedido atendido com corte nem atendido totalmente', () => {
    const corte = pedido({
      idPedido: 28375,
      nome: 'PC28375',
      itens: [
        itemPedido({
          idItem: 1,
          descricao: 'BOBINA INTERNA FINA FRIA 0,40X1000MM',
          quantidade: 10000,
          qtdeAtendida: 8870,
          unidade: 'QUILOGRAMA',
          valorUnitario: 7.14,
          valorTotal: 71401.5,
          status: 'atendido_com_corte',
        }),
      ],
    });
    const total = pedido({
      idPedido: 2,
      nome: 'PC2',
      itens: [itemPedido({ idItem: 2, descricao: 'SACO PLAST 50X70 ALTA C/100', codigoFornecedor: '134288', status: 'atendido_totalmente' })],
    });
    const notaBobina = {
      dataEmissao: '2026-12-15',
      itens: [
        {
          codigo: null,
          descricao: 'BOB FF SLIT 0,40 998MM I',
          unidade: 'TN',
          quantidade: 8.87,
          valorUnitario: 7147.7,
          valorTotal: 63400.09,
        },
      ],
    };
    expect(sugerirVinculos(notaBobina, [corte])).toEqual([]);
    expect(sugerirVinculos(nota, [total])).toEqual([]);
    expect(pedidoAbertoParaSugestao(corte)).toBeNull();
  });

  it('não sugere pedido liberado cuja pré-entrada já atendeu o pedido por completo', () => {
    const pedidoPeso = pedido({
      idPedido: 28373,
      nome: 'PC28373',
      itens: [
        itemPedido({
          idItem: 1,
          descricao: 'BOBINA SLITADA FINA FRIA 0,75X58MM',
          quantidade: 4350,
          qtdeVinculada: 3635,
          qtdeAtendida: 3635,
          unidade: 'QUILOGRAMA',
          valorUnitario: 6.94,
          valorTotal: 30175.84,
        }),
        itemPedido({
          idItem: 2,
          descricao: 'BOBINA SLITADA FINA FRIA 0,75X31MM',
          quantidade: 800,
          qtdeVinculada: 600,
          qtdeAtendida: 600,
          unidade: 'QUILOGRAMA',
          valorUnitario: 6.94,
          valorTotal: 5549.58,
        }),
        itemPedido({
          idItem: 3,
          descricao: 'BOBINA SLITADA FINA FRIA 0,75X490MM',
          quantidade: 4083,
          qtdeVinculada: 4740,
          qtdeAtendida: 4740,
          unidade: 'QUILOGRAMA',
          valorUnitario: 6.94,
          valorTotal: 28323.87,
        }),
        itemPedido({
          idItem: 4,
          descricao: 'BOBINA SLITADA FINA FRIA 0,75X45MM',
          quantidade: 700,
          qtdeVinculada: 871,
          qtdeAtendida: 871,
          unidade: 'QUILOGRAMA',
          valorUnitario: 6.94,
          valorTotal: 4855.88,
        }),
      ],
    });
    expect(pedidoAtendidoPorVinculoCompleto(pedidoPeso)).toBe(true);
    const notaBobina = {
      dataEmissao: '2026-12-15',
      itens: [
        {
          codigo: '374110013',
          descricao: 'BOB FF SLIT 0,75 58MM I',
          unidade: 'TN',
          quantidade: 3.635,
          valorUnitario: 6944.31,
          valorTotal: 25242.59,
        },
      ],
    };
    expect(sugerirVinculos(notaBobina, [pedidoPeso])).toEqual([]);
  });

  it('traz o item do pedido mesmo com outra marca, unidade e quantidade', () => {
    const notaOleo = {
      dataEmissao: '2026-12-22',
      valor: 563.83,
      itens: [
        {
          codigo: '59675',
          descricao: 'FILTRO COMBUSTIVEL MAN 28440 TGX SERIES',
          unidade: 'PC',
          quantidade: 1,
          valorUnitario: 80.93,
          valorTotal: 80.93,
        },
        {
          codigo: '97248',
          descricao: 'OLEO MONTANA MAAX PLUS MINERAL 15W40 API',
          unidade: 'BD',
          quantidade: 1,
          valorUnitario: 482.9,
          valorTotal: 482.9,
        },
      ],
    };
    const sugestoes = sugerirVinculos(notaOleo, [
      pedido({
        idPedido: 28670,
        nome: 'PC28670',
        dataEmissao: '2026-12-21',
        itens: [
          itemPedido({
            idItem: 1,
            descricao: 'FILTRO SEPARADOR DE ÁGUA (RACOR) REF. WEGA FCD 30123 - VW 24250',
            codigoFornecedor: '59675',
            quantidade: 1,
            valorUnitario: 80.93,
            valorTotal: 80.93,
            unidade: 'UND',
          }),
          itemPedido({
            idItem: 2,
            descricao: 'OLEO LUBRIFICANTE 15W40 - LUBRAX',
            quantidade: 20,
            valorUnitario: 22.4,
            valorTotal: 448,
            unidade: 'L',
          }),
        ],
      }),
    ]);
    expect(sugestoes).toHaveLength(1);
    expect(sugestoes[0]?.itens.map((item) => item.descricaoPedido)).toEqual([
      'FILTRO SEPARADOR DE ÁGUA (RACOR) REF. WEGA FCD 30123 - VW 24250',
      'OLEO LUBRIFICANTE 15W40 - LUBRAX',
    ]);
    expect(sugestoes[0]?.itens[1]).toMatchObject({ quantidadeIgual: false, valorIgual: false, qtdePedido: 20 });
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
