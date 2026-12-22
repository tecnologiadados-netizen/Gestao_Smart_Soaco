import { describe, expect, it } from 'vitest';
import { lerArquivoCielo, normalizarNsu, type CieloLinhaImportada } from './conciliacaoCartoesCieloParser.js';
import { cruzarCartoesCielo, type TituloCartaoShop9 } from './conciliacaoCartoesCruzamento.js';

function linhaCielo(over: Partial<CieloLinhaImportada> = {}): CieloLinhaImportada {
  return {
    linha: 2,
    nsu: '288469',
    autorizacao: 'A1B2C3',
    parcela: 1,
    totalParcelas: 6,
    valorBruto: 148.35,
    valorLiquido: 140,
    valorTotalVenda: null,
    taxaPct: 4.5,
    valorTaxa: 8.35,
    dataVenda: '2026-12-22',
    dataPagamento: null,
    cartaoFinal: '3027',
    bandeira: '001',
    tipo: 'C',
    estabelecimento: null,
    ...over,
  };
}

function linhaE(opts: {
  parcela: string;
  total: string;
  autorizacao: string;
  tipoLanc: string;
  tipoLiq: string;
  cartao: string;
  nsu: string;
  valorParcela: string;
  data: string;
}): string {
  const buf = Array.from({ length: 760 }, () => ' ');
  const put = (ini: number, fim: number, val: string) => {
    const s = val.padStart(fim - ini + 1, '0').slice(-(fim - ini + 1));
    for (let i = 0; i < s.length; i++) buf[ini - 1 + i] = s[i]!;
  };
  const putA = (ini: number, fim: number, val: string) => {
    const s = val.padEnd(fim - ini + 1, ' ').slice(0, fim - ini + 1);
    for (let i = 0; i < s.length; i++) buf[ini - 1 + i] = s[i]!;
  };
  buf[0] = 'E';
  put(2, 11, '1234567890');
  put(12, 14, '001');
  put(15, 17, opts.tipoLiq);
  put(18, 19, opts.parcela);
  put(20, 21, opts.total);
  putA(22, 27, opts.autorizacao);
  put(28, 29, opts.tipoLanc);
  buf[163] = 'N';
  put(172, 175, opts.cartao);
  put(176, 181, opts.nsu);
  buf[260] = '+';
  put(262, 274, opts.valorParcela);
  buf[274] = '+';
  put(276, 288, opts.valorParcela);
  put(242, 246, '00450');
  put(566, 573, opts.data);
  return buf.join('');
}

describe('arquivo Cielo', () => {
  it('normaliza NSU tirando zeros à esquerda', () => {
    expect(normalizarNsu('000262')).toBe('262');
    expect(normalizarNsu('298137')).toBe('298137');
  });

  it('lê registro E do EDI layout 15', () => {
    const header = `0${' '.repeat(46)}CIELO${' '.repeat(20)}015`;
    const e = linhaE({
      parcela: '02',
      total: '06',
      autorizacao: 'A1B2C3',
      tipoLanc: '03',
      tipoLiq: '002',
      cartao: '3027',
      nsu: '288469',
      valorParcela: '0000000014833',
      data: '22122026',
    });
    const lido = lerArquivoCielo(Buffer.from(`${header}\n${e}\n`, 'latin1'), 'CIELO03.TXT');
    expect(lido.formato).toBe('edi15');
    expect(lido.linhas).toHaveLength(1);
    expect(lido.linhas[0]?.nsu).toBe('288469');
    expect(lido.linhas[0]?.autorizacao.trim()).toBe('A1B2C3');
    expect(lido.linhas[0]?.parcela).toBe(2);
    expect(lido.linhas[0]?.valorBruto).toBe(148.33);
    expect(lido.linhas[0]?.taxaPct).toBe(4.5);
    expect(lido.linhas[0]?.dataVenda).toBe('2026-12-22');
    expect(lido.linhas[0]?.cartaoFinal).toBe('3027');
    expect(lido.linhas[0]?.tipo).toBe('C');
  });

  it('lê planilha com NSU e autorização', () => {
    const csv = [
      'Data da venda;NSU/DOC;Código da autorização;Número da parcela;Valor bruto;Número do cartão;Forma de pagamento',
      '22/12/2026;288469;A1B2C3;1;148,35;3027;Crédito parcelado',
    ].join('\n');
    const lido = lerArquivoCielo(Buffer.from(csv, 'utf8'), 'recebiveis.csv');
    expect(lido.formato).toBe('planilha');
    expect(lido.linhas).toHaveLength(1);
    expect(lido.linhas[0]?.nsu).toBe('288469');
    expect(lido.linhas[0]?.autorizacao).toBe('A1B2C3');
    expect(lido.linhas[0]?.parcela).toBe(1);
    expect(lido.linhas[0]?.valorBruto).toBe(148.35);
    expect(lido.linhas[0]?.dataVenda).toBe('2026-12-22');
  });

  it('trata taxa negativa da planilha pelo valor absoluto', () => {
    const csv = [
      'Data da venda;NSU/DOC;Código da autorização;Número da parcela;Valor bruto;Valor líquido;Taxa;Valor da taxa',
      '22/12/2026;288469;A1B2C3;1;148,35;147,37;-0,66;-0,98',
    ].join('\n');
    const lido = lerArquivoCielo(Buffer.from(csv, 'utf8'), 'recebiveis.csv');
    expect(lido.linhas[0]?.taxaPct).toBe(0.66);
    expect(lido.linhas[0]?.valorTaxa).toBe(0.98);
    expect(lido.linhas[0]?.valorBruto).toBe(148.35);
  });
});

describe('cruzamento NSU', () => {
  const titulo = (over: Partial<TituloCartaoShop9> = {}): TituloCartaoShop9 => ({
    ordemFinanceira: 1,
    ordemFilial: 6,
    ordemCaixa: 32,
    ordemPai: 10,
    ordemContaBancaria: null,
    idEmpresa: 2,
    empresa: 'Só Móveis',
    tipoCartao: 'C',
    descricao: 'Saída 7746 - 1/6',
    nota: '1',
    parcelaNumero: 1,
    parcelaDescricao: '1/6',
    dataEmissao: '2026-12-22',
    dataVencimento: '2026-12-23',
    valor: 148.35,
    valorTaxa: 6.68,
    cartaoNumero: '3027',
    nsu: '288469',
    autorizacao: '',
    administradora: 'VISA 6X - CIELO',
    cliente: 'Cliente',
    ...over,
  });

  it('confere pelo NSU do campo TEF_SNSU e pela parcela, sem marcar conciliado', () => {
    const r = cruzarCartoesCielo(
      [titulo(), titulo({ ordemFinanceira: 2, parcelaNumero: 2, parcelaDescricao: '2/6', valor: 148.33 })],
      [linhaCielo()],
    );
    expect(r.titulos[0]?.situacao).toBe('conferido');
    expect(r.titulos[0]?.cieloAutorizacao).toBe('A1B2C3');
    expect(r.titulos[1]?.situacao).toBe('so_shop9');
    expect(r.cieloSemTitulo).toHaveLength(0);
  });

  it('marca divergência quando o valor não bate', () => {
    const r = cruzarCartoesCielo(
      [titulo()],
      [linhaCielo({ nsu: '000288469', autorizacao: 'XYZ', valorBruto: 200, valorLiquido: 190, taxaPct: 5, valorTaxa: 10, bandeira: null })],
    );
    expect(r.titulos[0]?.situacao).toBe('divergente');
  });

  it('confere as parcelas do mesmo NSU quando a Cielo recebe a venda de uma vez', () => {
    const r = cruzarCartoesCielo(
      [
        titulo({ valor: 753.66, parcelaDescricao: '1/3', parcelaNumero: 1, nsu: '298127' }),
        titulo({ ordemFinanceira: 2, valor: 753.67, parcelaDescricao: '2/3', parcelaNumero: 2, nsu: '298127' }),
        titulo({ ordemFinanceira: 3, valor: 753.67, parcelaDescricao: '3/3', parcelaNumero: 3, nsu: '298127' }),
      ],
      [
        linhaCielo({
          nsu: '298127',
          parcela: 1,
          totalParcelas: 3,
          valorBruto: 2261,
          valorLiquido: 2227.76,
          valorTotalVenda: 2261,
          taxaPct: 1.47,
          valorTaxa: 33.24,
        }),
      ],
    );
    expect(r.titulos.map((t) => t.situacao)).toEqual(['conferido', 'conferido', 'conferido']);
    expect(r.titulos.every((t) => String(t.motivo ?? '').includes('uma vez'))).toBe(true);
    expect(r.titulos[0]?.cieloValor).toBe(753.66);
    expect(r.titulos.every((t) => (t.cieloValorTaxa ?? 0) > 0)).toBe(true);
    expect(r.cieloSemTitulo).toHaveLength(0);
  });

  it('reaproveita a taxa preenchida só em uma das parcelas do mesmo NSU', () => {
    const r = cruzarCartoesCielo(
      [
        titulo({ valor: 100, parcelaDescricao: '1/2', parcelaNumero: 1, nsu: '111' }),
        titulo({ ordemFinanceira: 2, valor: 100, parcelaDescricao: '2/2', parcelaNumero: 2, nsu: '111' }),
      ],
      [
        linhaCielo({
          linha: 2,
          nsu: '111',
          parcela: 1,
          totalParcelas: 2,
          valorBruto: 100,
          valorLiquido: 97,
          taxaPct: 3,
          valorTaxa: 3,
        }),
        linhaCielo({
          linha: 3,
          nsu: '111',
          parcela: 2,
          totalParcelas: 2,
          valorBruto: 100,
          valorLiquido: 100,
          taxaPct: null,
          valorTaxa: null,
        }),
      ],
    );
    expect(r.titulos[0]?.situacao).toBe('conferido');
    expect(r.titulos[1]?.situacao).toBe('conferido');
    expect(r.titulos[1]?.cieloTaxaPct).toBe(3);
    expect(r.titulos[1]?.cieloValorTaxa).toBe(3);
  });
});
