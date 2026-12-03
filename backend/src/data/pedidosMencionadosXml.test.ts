import { describe, expect, it } from 'vitest';
import { extrairPedidosMencionadosXml } from './pedidosMencionadosXml.js';

describe('extrairPedidosMencionadosXml', () => {
  it('lê o pedido no campo oficial, na descrição, no item, no complemento e no fisco', () => {
    const xml = `<infNFe>
      <det><prod><xProd>PONTEIRA - OC - PC28325 - MP3571</xProd><xPed>PC28325</xPed></prod>
      <infAdProd>Ped Comp:PC27461 Item:1</infAdProd></det>
      <infAdic>
        <infCpl>&amp;||&amp;PEDIDO DE COMPRA: PC28485 | Pedido de Venda: PV008328045</infCpl>
        <infAdFisco>Requisição do Cliente PC25394</infAdFisco>
      </infAdic>
    </infNFe>`;
    expect(extrairPedidosMencionadosXml(xml)).toEqual([
      { nome: 'PC25394', origens: ['fisco'] },
      { nome: 'PC27461', origens: ['item'] },
      { nome: 'PC28325', origens: ['xPed', 'descricao'] },
      { nome: 'PC28485', origens: ['complemento'] },
    ]);
  });

  it('ignora código de produto, pedido de venda e número sem o prefixo PC', () => {
    const xml = `<infNFe>
      <prod><xProd>Conex reta (EPC-0802) MODULO MPC4004</xProd><xPed>28415</xPed></prod>
      <infCpl>PEDIDO DE VENDA: 3166323-P PEDIDO N. 319314</infCpl>
    </infNFe>`;
    expect(extrairPedidosMencionadosXml(xml)).toEqual([]);
  });

  it('aceita espaço ou hífen entre PC e o número', () => {
    const xml = `<infNFe><infAdProd>PC 27622|0001</infAdProd><xProd>ETIQUETA -PC-23429</xProd></infNFe>`;
    expect(extrairPedidosMencionadosXml(xml).map((item) => item.nome)).toEqual(['PC23429', 'PC27622']);
  });
});
