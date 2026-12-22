/**
 * Gravação completa da venda da empresa 5 no Nomus.
 * A API REST recusa documento de saída com setor de entrada vazio.
 * Esta rotina copia a venda real: saída no setor da loja, entrada vazia,
 * estoque, financeiro, pedido e NFC-e já autorizada.
 */
import type { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { getNomusPool } from '../config/nomusDb.js';
import { PdvErro } from './pdvErro.js';
import type { ConfigNomusPdv, ItemNomusPdv } from './pdvNomusVenda.js';

const EMPRESA_SQL = 5;

type XmlNota = {
  xml: string;
  chave: string;
  protocolo: string;
  serie: string;
  numero: string;
  modelo: string;
  tpAmb: number;
  tpEmis: number;
  finNFe: number;
  dhEmi: string | null;
  cnpj: string;
  vProd: number;
  vDesc: number;
  vNF: number;
  vICMS: number;
  vPIS: number;
  vCOFINS: number;
  vBC: number;
  itens: XmlItem[];
};

type XmlItem = {
  cfop: string;
  orig: number;
  csosn: string;
  cstIcms: string;
  cstPis: string;
  cstCofins: string;
  vProd: number;
  vDesc: number;
  vICMS: number;
  vPIS: number;
  vCOFINS: number;
  vBC: number;
};

function tag(xml: string, name: string): string {
  const m = xml.match(new RegExp(`<${name}>([^<]*)</${name}>`));
  return m ? m[1].trim() : '';
}

function num(v: unknown): number {
  const n = Number(String(v ?? '0').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
}

function money(n: number): string {
  return n.toFixed(2);
}

function agoraSql(): string {
  const d = new Date();
  const p = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function dataSql(iso: string | null): string {
  if (!iso) return agoraSql();
  const m = iso.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})/);
  return m ? `${m[1]} ${m[2]}` : agoraSql();
}

function soDigitos(v: string): string {
  return String(v || '').replace(/\D/g, '');
}

function lerXmlNota(xmlBruto: string, chave: string, protocolo: string): XmlNota {
  const xml = String(xmlBruto || '');
  if (!xml.includes('<infNFe') || !chave || chave.length !== 44) {
    throw new PdvErro('A NFC-e autorizada não tem XML completo para gravar no Nomus.', 409);
  }
  const dets = xml.split(/<det[\s>]/).slice(1);
  const itens: XmlItem[] = dets.map((bloco) => ({
    cfop: tag(bloco, 'CFOP') || '5102',
    orig: Number(tag(bloco, 'orig') || '0') || 0,
    csosn: tag(bloco, 'CSOSN'),
    cstIcms: tag(bloco, 'CST'),
    cstPis: (bloco.match(/<PIS>[\s\S]*?<CST>([^<]+)<\/CST>/) || [])[1] || '07',
    cstCofins: (bloco.match(/<COFINS>[\s\S]*?<CST>([^<]+)<\/CST>/) || [])[1] || '07',
    vProd: num(tag(bloco, 'vProd')),
    vDesc: num(tag(bloco, 'vDesc')),
    vICMS: num(tag(bloco, 'vICMS')),
    vPIS: num(tag(bloco, 'vPIS')),
    vCOFINS: num(tag(bloco, 'vCOFINS')),
    vBC: num(tag(bloco, 'vBC')),
  }));
  const emit = xml.match(/<emit>[\s\S]*?<\/emit>/)?.[0] || xml;
  return {
    xml,
    chave,
    protocolo,
    serie: tag(xml, 'serie') || String(Number(chave.slice(22, 25))),
    numero: tag(xml, 'nNF') || String(Number(chave.slice(25, 34))),
    modelo: tag(xml, 'mod') || chave.slice(20, 22),
    tpAmb: Number(tag(xml, 'tpAmb') || '2') || 2,
    tpEmis: Number(tag(xml, 'tpEmis') || '1') || 1,
    finNFe: Number(tag(xml, 'finNFe') || '1') || 1,
    dhEmi: tag(xml, 'dhEmi') || null,
    cnpj: soDigitos(tag(emit, 'CNPJ')),
    vProd: num(tag(xml, 'vProd')),
    vDesc: num(tag(xml, 'vDesc')),
    vNF: num(tag(xml, 'vNF')),
    vICMS: num(tag(xml, 'vICMS')),
    vPIS: num(tag(xml, 'vPIS')),
    vCOFINS: num(tag(xml, 'vCOFINS')),
    vBC: num(tag(xml, 'vBC')),
    itens,
  };
}

async function insertId(conn: PoolConnection, sql: string, params: unknown[]): Promise<number> {
  const [res] = await conn.query<ResultSetHeader>(sql, params);
  const id = Number(res.insertId);
  if (!id) throw new Error('O Nomus não devolveu o id da gravação.');
  return id;
}

async function situacaoId(
  conn: PoolConnection,
  discriminador: string,
  codigo: string,
): Promise<number | null> {
  if (!codigo) return null;
  const [rows] = await conn.query<RowDataPacket[]>(
    `SELECT id FROM situacaotributaria
     WHERE discriminador = ? AND codigo = ?
     ORDER BY id ASC LIMIT 1`,
    [discriminador, codigo],
  );
  const id = Number(rows[0]?.id || 0);
  return id > 0 ? id : null;
}

async function cfopId(conn: PoolConnection, cfop: string): Promise<number> {
  const [rows] = await conn.query<RowDataPacket[]>(
    `SELECT id FROM cfop WHERE cfop = ? LIMIT 1`,
    [cfop],
  );
  const id = Number(rows[0]?.id || 0);
  if (!id) throw new PdvErro(`CFOP ${cfop} não encontrado no Nomus.`, 409);
  return id;
}

export async function criarDocumentoSaidaEmpresa5Sql(input: {
  config: ConfigNomusPdv;
  idCliente: number;
  observacao: string;
  itens: ItemNomusPdv[];
  idFormaPagamento: number | null;
  idCondicaoPagamento: number | null;
  idPedido: number;
  xmlNota: string;
  chave: string;
  protocolo: string;
  idPessoaVendedor?: number | null;
}): Promise<number> {
  if (input.config.idEmpresa !== EMPRESA_SQL) {
    throw new PdvErro('A gravação SQL da venda está liberada só para a empresa 5.', 409);
  }
  if (!input.idPedido) {
    throw new PdvErro('A venda da empresa 5 precisa do pedido no Nomus antes do documento.', 409);
  }
  const nota = lerXmlNota(input.xmlNota, input.chave, input.protocolo);
  if (nota.modelo !== '65' && nota.modelo !== '55') {
    throw new PdvErro('A nota autorizada não é NFC-e nem NF-e.', 409);
  }
  if (nota.itens.length !== input.itens.length) {
    throw new PdvErro('A quantidade de itens da nota não confere com a venda.', 409);
  }

  const pool = getNomusPool();
  if (!pool) throw new PdvErro('NOMUS_DB_URL não configurado.', 503);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [existente] = await conn.query<RowDataPacket[]>(
      `SELECT id, idDocumentoEstoque FROM nfe WHERE chave = ? LIMIT 1 FOR UPDATE`,
      [nota.chave],
    );
    if (existente[0]?.idDocumentoEstoque) {
      await conn.commit();
      return Number(existente[0].idDocumentoEstoque);
    }

    const [setorRows] = await conn.query<RowDataPacket[]>(
      `SELECT id, idEmpresa, ativo FROM setorestoque WHERE id = ? LIMIT 1`,
      [input.config.idSetorSaida],
    );
    const setor = setorRows[0];
    if (!setor || Number(setor.idEmpresa) !== EMPRESA_SQL || Number(setor.ativo) !== 1) {
      throw new PdvErro('O setor de saída da empresa 5 está inválido.', 409);
    }

    const [tipoRows] = await conn.query<RowDataPacket[]>(
      `SELECT id, natureza, atualizaEstoque, geraAgendamentos, idCfopPadraoDentroEstado,
              idContaFinanceiroEntrada, consumidorFinal
       FROM tipomovimentacao WHERE id = ? LIMIT 1`,
      [input.config.idTipoMovimentacao],
    );
    const tipo = tipoRows[0];
    if (!tipo || Number(tipo.natureza) !== 1) {
      throw new PdvErro('O tipo de movimentação da empresa 5 não é venda.', 409);
    }

    const [origemTipo] = await conn.query<RowDataPacket[]>(
      `SELECT idSetorEstoque FROM tipomovimentacao_setorestoqueorigem
       WHERE idTipoMovimentacao = ? AND idSetorEstoque = ? LIMIT 1`,
      [input.config.idTipoMovimentacao, input.config.idSetorSaida],
    );
    if (!origemTipo[0]) {
      throw new PdvErro('O setor da loja não está liberado como saída deste tipo de venda.', 409);
    }

    const [pedidoRows] = await conn.query<RowDataPacket[]>(
      `SELECT id, idEmpresa, idUsuario, idCliente, idVendedor FROM pedido WHERE id = ? LIMIT 1 FOR UPDATE`,
      [input.idPedido],
    );
    const pedido = pedidoRows[0];
    if (!pedido || Number(pedido.idEmpresa) !== EMPRESA_SQL) {
      throw new PdvErro('O pedido da venda não está na empresa 5.', 409);
    }
    const idUsuario = Number(pedido.idUsuario || 0);
    if (!idUsuario) throw new PdvErro('O pedido da empresa 5 está sem usuário do Nomus.', 409);
    const idVendedor = Number(input.idPessoaVendedor || pedido.idVendedor || input.config.idPessoaVendedor || 0);
    if (!idVendedor) {
      throw new PdvErro('Selecione o vendedor no PDV antes de emitir a nota da empresa 5.', 409);
    }
    const [vendedorRows] = await conn.query<RowDataPacket[]>(
      `SELECT id FROM pessoa WHERE id = ? AND vendedor = 1 AND ativo = 1 LIMIT 1`,
      [idVendedor],
    );
    if (!vendedorRows[0]) {
      throw new PdvErro('O vendedor selecionado no PDV não está ativo no Nomus.', 409);
    }
    if (Number(pedido.idVendedor || 0) !== idVendedor) {
      await conn.query(`UPDATE pedido SET idVendedor = ? WHERE id = ? AND idEmpresa = ?`, [
        idVendedor,
        input.idPedido,
        EMPRESA_SQL,
      ]);
    }

    const [cfgRows] = await conn.query<RowDataPacket[]>(
      `SELECT id, valor FROM configuracao
       WHERE chave = 'documentoSaida.proximoNumeroDocumento' LIMIT 1 FOR UPDATE`,
    );
    const proximo = Number(cfgRows[0]?.valor || 0);
    if (!cfgRows[0] || !(proximo > 0)) {
      throw new PdvErro('O Nomus está sem o próximo número de documento de saída.', 409);
    }

    const [empRows] = await conn.query<RowDataPacket[]>(
      `SELECT id, cnpj, idMunicipio FROM empresa WHERE id = ? LIMIT 1`,
      [EMPRESA_SQL],
    );
    const empresa = empRows[0];
    const idMunicipio = Number(empresa?.idMunicipio || 0) || null;
    const cnpjEmitente = nota.cnpj || soDigitos(String(empresa?.cnpj || ''));

    const dataEmissao = dataSql(nota.dhEmi);
    const agora = agoraSql();
    const idContaFinanceiro = Number(tipo.idContaFinanceiroEntrada || 2);
    const idForma = input.idFormaPagamento || input.config.idFormaPagamento;
    const idCondicao = input.idCondicaoPagamento || input.config.idCondicaoPagamento;

    const idTotal = await insertId(
      conn,
      `INSERT INTO totaltributacao
        (vBC, vICMS, vICMSDeson, vBCST, vST, vProd, vFrete, vSeg, vDesc, vII, vIPI, vPIS, vCOFINS,
         vOutro, vNF, vTotTrib, vBCPIS, vBCCOFINS, valorTotalParcelas, vProdDesc,
         valorTotalComDescontoFinanceiro)
       VALUES (?, ?, 0, 0, 0, ?, 0, 0, ?, 0, 0, ?, ?, 0, ?, 0, ?, ?, ?, ?, ?)`,
      [
        money(nota.vBC),
        money(nota.vICMS),
        money(nota.vProd),
        money(nota.vDesc),
        money(nota.vPIS),
        money(nota.vCOFINS),
        money(nota.vNF),
        money(Math.max(0, nota.vNF - nota.vICMS)),
        money(Math.max(0, nota.vNF - nota.vICMS)),
        money(nota.vNF),
        money(nota.vProd - nota.vDesc),
        money(nota.vNF),
      ],
    );

    const idDocumento = await insertId(
      conn,
      `INSERT INTO documentoestoque
        (dataEmissao, idUsuario, observacoes, idEmpresaSaida, idParceiro, status,
         numeroDocumentoFiscal, dataEmissaoDocumentoFiscal, idTipoMovimentacao, discriminador,
         idSetorSaida, idSetorEntrada, valorTotalFrete, valorTotalSeguro, valorTotalOutrasDespesas,
         metodoRateiroValoresItensDocumentoSaida, idTotalTributacao, idCondicaoPagamento,
         modalidadeTransporte, formaEmissaoNFe, finNFe, consumidorFinal, tipoAtendimento,
         dataBaseParcelas, geraAgendamentoFinanceiro, idContaFinanceiroContaReceber,
         idContaBancariaContaReceber, idTabelaPreco, idFormaPagamento, idVendedor, dataCriacao, dataModificacao)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, 'DocumentoSaida', ?, NULL, 0, 0, 0, 1, ?, ?, 0, ?, ?, ?, 1,
               ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        dataEmissao,
        idUsuario,
        input.observacao,
        EMPRESA_SQL,
        input.idCliente,
        String(proximo),
        dataEmissao,
        input.config.idTipoMovimentacao,
        input.config.idSetorSaida,
        idTotal,
        idCondicao,
        nota.tpEmis,
        nota.finNFe,
        Number(tipo.consumidorFinal) === 1 ? 1 : 0,
        dataEmissao,
        Number(tipo.geraAgendamentos) === 1 ? 1 : 0,
        idContaFinanceiro,
        input.config.idContaBancaria,
        input.config.idTabelaPreco,
        idForma,
        idVendedor,
        agora,
        agora,
      ],
    );

    await conn.query(`UPDATE totaltributacao SET idDocumentoSaida = ? WHERE id = ?`, [idDocumento, idTotal]);
    await conn.query(
      `UPDATE configuracao SET valor = ? WHERE id = ? AND chave = 'documentoSaida.proximoNumeroDocumento'`,
      [String(proximo + 1), cfgRows[0].id],
    );

    const [itensPedido] = await conn.query<RowDataPacket[]>(
      `SELECT id, idProduto, qtde, qtdeAtendida FROM itempedido WHERE idPedido = ? ORDER BY id FOR UPDATE`,
      [input.idPedido],
    );

    for (let i = 0; i < input.itens.length; i++) {
      const item = input.itens[i];
      const xmlItem = nota.itens[i];
      const qtde = Number(item.quantidade) || 0;
      if (!(qtde > 0)) throw new PdvErro('Item da venda com quantidade inválida.', 409);
      const bruto = Number((qtde * Number(item.valorUnitario)).toFixed(2));
      const desconto = Number(Math.min(bruto, bruto * (Number(item.descontoPercentual) || 0) / 100).toFixed(2));
      const liquido = Number((bruto - desconto).toFixed(2));
      const idCfop = await cfopId(conn, xmlItem.cfop || '5102');

      const [saldoSetorRows] = await conn.query<RowDataPacket[]>(
        `SELECT * FROM saldoestoque_produto
         WHERE idProduto = ? AND idEmpresa = ? AND idSetorEstoque = ?
         ORDER BY id DESC LIMIT 1 FOR UPDATE`,
        [item.idProduto, EMPRESA_SQL, input.config.idSetorSaida],
      );
      const [saldoEmpRows] = await conn.query<RowDataPacket[]>(
        `SELECT * FROM saldoestoque_produto
         WHERE idProduto = ? AND idEmpresa = ?
         ORDER BY id DESC LIMIT 1 FOR UPDATE`,
        [item.idProduto, EMPRESA_SQL],
      );
      const saldoSetor = saldoSetorRows[0];
      const saldoEmp = saldoEmpRows[0] || saldoSetor;
      if (!saldoSetor) {
        throw new PdvErro(`O produto ${item.idProduto} não tem saldo no setor da loja.`, 409);
      }
      const saldoSetorAtual = num(saldoSetor.saldoSetorFinal);
      if (saldoSetorAtual + 1e-9 < qtde) {
        throw new PdvErro(`Saldo insuficiente do produto ${item.idProduto} no setor da loja.`, 409);
      }
      const custoMedio = num(saldoEmp.custoMedioUnitarioEmpresaFinal);
      const custoMov = Number((qtde * custoMedio).toFixed(10));
      const saldoSetorFinal = saldoSetorAtual - qtde;
      const saldoEmpAtual = num(saldoEmp.saldoEmpresaFinal);
      const saldoEmpFinal = saldoEmpAtual - qtde;
      const custoEmpAtual = num(saldoEmp.custoTotalEmpresaFinal);
      const custoSetorAtual = num(saldoSetor.custoTotalSetorFinal);
      const custoEmpFinal = Number((custoEmpAtual - custoMov).toFixed(10));
      const custoSetorFinal = Number((custoSetorAtual - custoMov).toFixed(10));

      const idItem = await insertId(
        conn,
        `INSERT INTO itemdocumentoestoque
          (idProduto, qtde, valorTotal, valorDesconto, valorTotalComDesconto, idSetorSaida, idSetorEntrada,
           valorUnitario, discriminador, idCfop, tipoDesconto, percentualDesconto, valorFrete, valorSeguro,
           valorOutrasDespesas, valorItemCompoeValorTotal, idTipoMovimentacao, qtdeInformada, idUnidadeMedida,
           idTabelaPreco, idContaFinanceiro, tipo, ordenacao, numeracao, idDocumentoEstoque)
         VALUES (?, ?, ?, ?, ?, ?, NULL, ?, 'ItemDocumentoSaida', ?, ?, ?, 0, 0, 0, 1, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
        [
          item.idProduto,
          qtde,
          money(bruto),
          money(desconto),
          money(liquido),
          input.config.idSetorSaida,
          item.valorUnitario,
          idCfop,
          item.descontoPercentual ? 1 : 0,
          item.descontoPercentual || 0,
          input.config.idTipoMovimentacao,
          qtde,
          item.idUnidadeMedida || 1,
          input.config.idTabelaPreco,
          idContaFinanceiro,
          i + 1,
          String(i + 1),
          idDocumento,
        ],
      );

      const codigoIcms = xmlItem.csosn || xmlItem.cstIcms || '102';
      const idSitIcms = await situacaoId(conn, 'ICMS', codigoIcms);
      const idSitPis = await situacaoId(conn, 'PIS', xmlItem.cstPis || '07');
      const idSitCofins = await situacaoId(conn, 'COFINS', xmlItem.cstCofins || '07');
      const idSitIpi = await situacaoId(conn, 'IPI', '53');
      await conn.query(
        `INSERT INTO tributacao
          (orig, idSituacaoTributariaIPI, idSituacaoTributariaICMS, idSituacaoTributariaCOFINS,
           idSituacaoTributariaPIS, vBCICMS, vBCPIS, vBCCOFINS, valorICMS, valorPIS, valorCOFINS,
           aliquotaICMS, aliquotaPIS, aliquotaCOFINS, idMunicipio, idItemDocumentoEstoque)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?)`,
        [
          xmlItem.orig,
          idSitIpi,
          idSitIcms,
          idSitCofins,
          idSitPis,
          money(xmlItem.vBC),
          money(xmlItem.vPIS > 0 ? liquido : 0),
          money(xmlItem.vCOFINS > 0 ? liquido : 0),
          money(xmlItem.vICMS),
          money(xmlItem.vPIS),
          money(xmlItem.vCOFINS),
          idMunicipio,
          idItem,
        ],
      );

      if (Number(tipo.atualizaEstoque) === 1) {
        const idMov = await insertId(
          conn,
          `INSERT INTO movimentacaoproducao
            (idTipoMovimentacao, data, qtde, idProduto, devolvido, idUsuario, discriminador, idEmpresa,
             idSetorEstoqueSaida, idSetorEstoqueEntrada, valorUnitario, custoTotal, dataCriacao, dataEstoque,
             idItemDocumentoEstoque, idPessoaPoderTerceiros)
           VALUES (?, ?, ?, ?, 0, ?, 'ItemDocumentoSaida', ?, ?, NULL, ?, ?, ?, ?, ?, ?)`,
          [
            input.config.idTipoMovimentacao,
            dataEmissao,
            qtde,
            item.idProduto,
            idUsuario,
            EMPRESA_SQL,
            input.config.idSetorSaida,
            custoMedio,
            custoMov,
            agora,
            dataEmissao,
            idItem,
            input.idCliente,
          ],
        );
        await conn.query(
          `INSERT INTO saldoestoque_produto
            (idProduto, idSetorEstoque, idEmpresa, saldoSetorInicial, saldoEmpresaInicial, dataMovimentacao,
             qtdeEntrada, qtdeSaida, saldoSetorFinal, saldoEmpresaFinal, idMovimentacao,
             custoTotalEmpresaInicial, custoTotalEmpresaFinal, custoMedioUnitarioEmpresaInicial,
             custoMedioUnitarioEmpresaFinal, custoTotalMovimentacao, saldoEmpresaApuracaoCustoInicial,
             saldoEmpresaApuracaoCustoFinal, custoTotalSetorInicial, custoTotalSetorFinal)
           VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            item.idProduto,
            input.config.idSetorSaida,
            EMPRESA_SQL,
            saldoSetorAtual,
            saldoEmpAtual,
            dataEmissao,
            qtde,
            saldoSetorFinal,
            saldoEmpFinal,
            idMov,
            custoEmpAtual,
            custoEmpFinal,
            custoMedio,
            custoMedio,
            custoMov,
            num(saldoEmp.saldoEmpresaApuracaoCustoFinal ?? saldoEmpAtual),
            num(saldoEmp.saldoEmpresaApuracaoCustoFinal ?? saldoEmpAtual) - qtde,
            custoSetorAtual,
            custoSetorFinal,
          ],
        );
      }

      const itemPed = itensPedido.find((p) => Number(p.idProduto) === Number(item.idProduto));
      if (itemPed) {
        await conn.query(
          `INSERT INTO itemdocumentoestoque_itempedidovenda
            (idItemDocumentoEstoque, idItemPedidoVenda, qtde, encerraItem)
           VALUES (?, ?, ?, 1)`,
          [idItem, itemPed.id, qtde],
        );
        const atendida = num(itemPed.qtdeAtendida) + qtde;
        const encerra = atendida + 1e-9 >= num(itemPed.qtde);
        await conn.query(
          `UPDATE itempedido
           SET qtdeAtendida = ?, status = ?, encerrado = ?, idUsuarioEncerramento = ?, dataHoraEncerramento = ?
           WHERE id = ?`,
          [atendida, encerra ? 4 : 2, encerra ? 1 : 0, encerra ? idUsuario : null, encerra ? agora : null, itemPed.id],
        );
      }
    }

    await conn.query(
      `INSERT INTO cambiomultimoeda (idMoeda, idDocumentoSaida) VALUES (1, ?)`,
      [idDocumento],
    );

    if (Number(tipo.geraAgendamentos) === 1) {
      const idParcela = await insertId(
        conn,
        `INSERT INTO parcelapagamento
          (idEntidadeOrigem, dataVencimento, valor, discriminador, idContaBancaria, numero, geraAdiantamento, idFormaPagamento)
         VALUES (?, ?, ?, 'DocumentoSaida', ?, 1, 0, ?)`,
        [idDocumento, dataEmissao, money(nota.vNF), input.config.idContaBancaria, idForma],
      );
      await conn.query(
        `INSERT INTO agendamentofinanceiro
          (valorBaixar, dataVencimento, dataAgendamento, valorBaixarAgendado, dataCompetencia,
           descricaoLancamento, baixada, valorBaixado, saldoBaixar, idContaFinanceiro, idEmpresa,
           idContaBancaria, idPessoa, discriminador, idParcelaDocumentoSaida, idDocumentoSaida,
           idUsuario, dataHoraCriacao, valorContabil, tipoConta, idFormaPagamento)
         VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?, 'R', ?, ?, ?, ?, ?, 1, ?)`,
        [
          money(nota.vNF),
          dataEmissao,
          dataEmissao,
          money(nota.vNF),
          dataEmissao,
          `Documento ${proximo} - Parcela 1 de 1`,
          money(nota.vNF),
          idContaFinanceiro,
          EMPRESA_SQL,
          input.config.idContaBancaria,
          input.idCliente,
          idParcela,
          idDocumento,
          idUsuario,
          agora,
          money(nota.vNF),
          idForma,
        ],
      );
    }

    if (existente[0]?.id) {
      await conn.query(
        `UPDATE nfe SET idDocumentoEstoque = ?, xml = ?, protocolo = ?, status = 4, ambiente = ?,
                cnpjEmitente = ?, serie = ?, numero = ?, dataModificacao = ?
         WHERE id = ?`,
        [
          idDocumento,
          nota.xml,
          nota.protocolo,
          nota.tpAmb,
          cnpjEmitente,
          nota.serie,
          nota.numero,
          agora,
          existente[0].id,
        ],
      );
    } else {
      await conn.query(
        `INSERT INTO nfe
          (serie, numero, chave, protocolo, xml, status, cnpjEmitente, tipoOperacao, tipoEmissao,
           finalidade, dataHoraProcessamento, idDocumentoEstoque, idUsuario, origemCriacao, ambiente,
           versao, sincronizado, dataCriacao, dataModificacao)
         VALUES (?, ?, ?, ?, ?, 4, ?, 1, ?, ?, ?, ?, ?, 1, ?, '4.00', 1, ?, ?)`,
        [
          nota.serie,
          nota.numero,
          nota.chave,
          nota.protocolo,
          nota.xml,
          cnpjEmitente,
          nota.tpEmis,
          nota.finNFe,
          agora,
          idDocumento,
          idUsuario,
          nota.tpAmb,
          agora,
          agora,
        ],
      );
    }

    const [checkDoc] = await conn.query<RowDataPacket[]>(
      `SELECT idSetorSaida, idSetorEntrada, idEmpresaSaida, idVendedor FROM documentoestoque WHERE id = ?`,
      [idDocumento],
    );
    const [checkItem] = await conn.query<RowDataPacket[]>(
      `SELECT idSetorSaida, idSetorEntrada FROM itemdocumentoestoque WHERE idDocumentoEstoque = ?`,
      [idDocumento],
    );
    const [checkMov] = await conn.query<RowDataPacket[]>(
      `SELECT idSetorEstoqueSaida, idSetorEstoqueEntrada
       FROM movimentacaoproducao mp
       INNER JOIN itemdocumentoestoque ide ON ide.id = mp.idItemDocumentoEstoque
       WHERE ide.idDocumentoEstoque = ?`,
      [idDocumento],
    );
    if (
      Number(checkDoc[0]?.idEmpresaSaida) !== EMPRESA_SQL ||
      checkDoc[0]?.idSetorEntrada != null ||
      Number(checkDoc[0]?.idSetorSaida) !== input.config.idSetorSaida ||
      Number(checkDoc[0]?.idVendedor || 0) !== idVendedor ||
      checkItem.some((r) => r.idSetorEntrada != null || Number(r.idSetorSaida) !== input.config.idSetorSaida) ||
      checkMov.some((r) => r.idSetorEstoqueEntrada != null || Number(r.idSetorEstoqueSaida) !== input.config.idSetorSaida)
    ) {
      throw new Error('A gravação tentou usar setor de entrada. A transação foi desfeita.');
    }

    await conn.commit();
    return idDocumento;
  } catch (err) {
    try {
      await conn.rollback();
    } catch {
      /* conexão já encerrada */
    }
    if (err instanceof PdvErro) throw err;
    throw new PdvErro(
      err instanceof Error ? err.message : 'Falha ao gravar a venda da empresa 5 no Nomus.',
      502,
      { etapa: 'nomus-documento-saida-sql' },
    );
  } finally {
    conn.release();
  }
}
