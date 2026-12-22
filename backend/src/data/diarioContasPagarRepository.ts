/**
 * Diário Financeiro — contas a pagar (Shop9 + Nomus) por data de vencimento.
 * Nomus: empresas 1 e 2, agendamento P e lançamento LP órfão.
 */

import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import sql from 'mssql';
import type { ResultSetHeader } from 'mysql2';
import { getShop9Pool, isShop9Enabled } from '../config/shop9Db.js';
import { getNomusPool, isNomusEnabled, queryNomus as executarQueryNomus } from '../config/nomusDb.js';
import { prisma } from '../config/prisma.js';
import { formatSqlDateYmd } from './dfcDateUtils.js';
import {
  formaPagamentoShop9Diario,
  formasPagamentoShop9Diario,
  nomeShop9Condicao,
} from './crmFinanceiro/shop9TipoConta.js';
import { resolverNomusIdEmpresaShop9 } from './dfcShop9Empresa.js';
import { resolverIdContaFinanceiroShop9 } from './dfcShop9PlanoContasMap.js';
import {
  SHOP9_DESCRICAO_MAX,
  descricaoPrimeiraReprogramacao,
} from './diarioContasPagarDescricao.js';
import {
  aplicarReprogramacoesDiario,
  extrairReprogramacaoLinha,
  gravarReprogramacaoOriginal,
} from './diarioReprogramacao.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SQL_SHOP9 = readFileSync(join(__dirname, 'sql', 'diarioContasPagarShop9.sql'), 'utf-8');
const SQL_SHOP9_ABERTOS = readFileSync(join(__dirname, 'sql', 'diarioContasPagarShop9Abertos.sql'), 'utf-8');
const SQL_SHOP9_ITENS_ABERTOS = readFileSync(join(__dirname, 'sql', 'diarioContasPagarShop9ItensAbertos.sql'), 'utf-8');

/** Só Aço (1) e Só Móveis (2), como no recorte do diário. */
const NOMUS_EMPRESAS = [1, 2];

const SQL_NOMUS = `
SELECT
  COALESCE(lf.idContaBancaria, af.idContaBancaria) AS idContaBancaria,
  cb.nome AS contaBancaria,
  af.id AS codigoConta,
  af.discriminador AS tipoConta,
  lf.dataLancamento AS dataBaixa,
  af.dataVencimento AS dataVencimento,
  af.descricaoLancamento AS descricaoLancamento,
  CASE
    WHEN COALESCE(af.descricaoLancamento, lf.descricao) = 'DESCONTO DE DUPLICATAS'
         AND af.discriminador = 'P'
      THEN 2
    ELSE COALESCE(af.idContaFinanceiro, lf.idContaFinanceiro)
  END AS idPlanoContas,
  cf.nome AS planoContas,
  COALESCE(td.comentarios, af.comentarios) AS comentarios,
  fp.nome AS formaPagamento,
  af.valorBaixar / COUNT(af.id) OVER (PARTITION BY af.id) AS valorBaixar,
  lf.valor AS valorBaixado,
  af.saldoBaixar / COUNT(af.id) OVER (PARTITION BY af.id) AS saldoBaixar,
  af.idEmpresa AS idEmpresa,
  emp.nome AS empresa,
  pe.nomeRazaoSocial AS nomeRazaoSocial,
  pe.nome AS clienteFornecedor,
  af.id AS idAgendamento
FROM agendamentofinanceiro af
LEFT JOIN lancamentofinanceiro lf
  ON COALESCE(lf.idAgendamentoPagamento, lf.idAgendamentoRecebimento) = af.id
LEFT JOIN pessoa pe ON pe.id = af.idPessoa
LEFT JOIN contafinanceiro cf
  ON cf.id = CASE
    WHEN COALESCE(af.descricaoLancamento, lf.descricao) = 'DESCONTO DE DUPLICATAS'
         AND af.discriminador = 'P'
      THEN 2
    ELSE COALESCE(af.idContaFinanceiro, lf.idContaFinanceiro)
  END
LEFT JOIN contabancaria cb ON cb.id = COALESCE(lf.idContaBancaria, af.idContaBancaria)
LEFT JOIN empresa emp ON emp.id = af.idEmpresa
LEFT JOIN formapagamento fp ON fp.id = af.idFormaPagamento
LEFT JOIN parcelapagamento pg ON pg.id = af.idParcelaDocumentoSaida
LEFT JOIN (
  SELECT DISTINCT
    idAgendamentoRecebimento,
    CASE
      WHEN comentarios LIKE '%DESCONTADO%' THEN 'DESCONTADO ANTECI'
      ELSE NULL
    END AS comentarios
  FROM lancamentofinanceiro
  WHERE idAgendamentoRecebimento IS NOT NULL
    AND comentarios LIKE '%DESCONTADO%'
) td ON td.idAgendamentoRecebimento = af.id
WHERE af.idEmpresa IN (?, ?)
  AND af.discriminador = 'P'
  AND DATE(af.dataVencimento) BETWEEN ? AND ?
  AND af.idPedidoCompra IS NULL
  AND COALESCE(td.comentarios, af.comentarios, '') NOT LIKE '%DESCONTADO ANTECI%'

UNION ALL

SELECT
  COALESCE(lf.idContaBancaria, af.idContaBancaria) AS idContaBancaria,
  cb.nome AS contaBancaria,
  COALESCE(af.id, lf.id) AS codigoConta,
  lf.discriminador AS tipoConta,
  lf.dataLancamento AS dataBaixa,
  COALESCE(af.dataVencimento, lf.dataLancamento) AS dataVencimento,
  COALESCE(af.descricaoLancamento, lf.descricao) AS descricaoLancamento,
  CASE
    WHEN COALESCE(af.descricaoLancamento, lf.descricao) = 'DESCONTO DE DUPLICATAS'
         AND lf.discriminador = 'LP'
      THEN 2
    ELSE COALESCE(af.idContaFinanceiro, lf.idContaFinanceiro)
  END AS idPlanoContas,
  cf.nome AS planoContas,
  COALESCE(af.comentarios, lf.comentarios) AS comentarios,
  fp.nome AS formaPagamento,
  af.valorBaixar AS valorBaixar,
  lf.valor AS valorBaixado,
  COALESCE(af.saldoBaixar, 0) AS saldoBaixar,
  COALESCE(af.idEmpresa, lf.idEmpresa) AS idEmpresa,
  emp.nome AS empresa,
  pe.nomeRazaoSocial AS nomeRazaoSocial,
  pe.nome AS clienteFornecedor,
  NULL AS idAgendamento
FROM lancamentofinanceiro lf
LEFT JOIN agendamentofinanceiro af
  ON COALESCE(lf.idAgendamentoPagamento, lf.idAgendamentoRecebimento) = af.id
LEFT JOIN pessoa pe ON pe.id = COALESCE(af.idPessoa, lf.idPessoa)
LEFT JOIN contafinanceiro cf
  ON cf.id = CASE
    WHEN COALESCE(af.descricaoLancamento, lf.descricao) = 'DESCONTO DE DUPLICATAS'
         AND lf.discriminador = 'LP'
      THEN 2
    ELSE COALESCE(af.idContaFinanceiro, lf.idContaFinanceiro)
  END
LEFT JOIN empresa emp ON emp.id = COALESCE(af.idEmpresa, lf.idEmpresa)
LEFT JOIN formapagamento fp ON fp.id = COALESCE(af.idFormaPagamento, lf.idFormaPagamento)
LEFT JOIN parcelapagamento pg ON pg.id = af.idParcelaDocumentoSaida
LEFT JOIN contabancaria cb ON cb.id = COALESCE(lf.idContaBancaria, af.idContaBancaria)
WHERE lf.idEmpresa IN (?, ?)
  AND af.id IS NULL
  AND lf.discriminador = 'LP'
  AND DATE(COALESCE(af.dataVencimento, lf.dataLancamento)) BETWEEN ? AND ?
`.trim();

/** Agendamentos P em aberto, sem recorte de vencimento. Baixados ficam de fora. */
const SQL_NOMUS_ABERTOS = `
SELECT
  COALESCE(lf.idContaBancaria, af.idContaBancaria) AS idContaBancaria,
  cb.nome AS contaBancaria,
  af.id AS codigoConta,
  af.discriminador AS tipoConta,
  lf.dataLancamento AS dataBaixa,
  af.dataVencimento AS dataVencimento,
  af.descricaoLancamento AS descricaoLancamento,
  CASE
    WHEN COALESCE(af.descricaoLancamento, lf.descricao) = 'DESCONTO DE DUPLICATAS'
         AND af.discriminador = 'P'
      THEN 2
    ELSE COALESCE(af.idContaFinanceiro, lf.idContaFinanceiro)
  END AS idPlanoContas,
  cf.nome AS planoContas,
  COALESCE(td.comentarios, af.comentarios) AS comentarios,
  fp.nome AS formaPagamento,
  af.valorBaixar / COUNT(af.id) OVER (PARTITION BY af.id) AS valorBaixar,
  lf.valor AS valorBaixado,
  af.saldoBaixar / COUNT(af.id) OVER (PARTITION BY af.id) AS saldoBaixar,
  af.idEmpresa AS idEmpresa,
  emp.nome AS empresa,
  pe.nomeRazaoSocial AS nomeRazaoSocial,
  pe.nome AS clienteFornecedor,
  af.id AS idAgendamento
FROM agendamentofinanceiro af
LEFT JOIN lancamentofinanceiro lf
  ON COALESCE(lf.idAgendamentoPagamento, lf.idAgendamentoRecebimento) = af.id
LEFT JOIN pessoa pe ON pe.id = af.idPessoa
LEFT JOIN contafinanceiro cf
  ON cf.id = CASE
    WHEN COALESCE(af.descricaoLancamento, lf.descricao) = 'DESCONTO DE DUPLICATAS'
         AND af.discriminador = 'P'
      THEN 2
    ELSE COALESCE(af.idContaFinanceiro, lf.idContaFinanceiro)
  END
LEFT JOIN contabancaria cb ON cb.id = COALESCE(lf.idContaBancaria, af.idContaBancaria)
LEFT JOIN empresa emp ON emp.id = af.idEmpresa
LEFT JOIN formapagamento fp ON fp.id = af.idFormaPagamento
LEFT JOIN parcelapagamento pg ON pg.id = af.idParcelaDocumentoSaida
LEFT JOIN (
  SELECT DISTINCT
    idAgendamentoRecebimento,
    CASE
      WHEN comentarios LIKE '%DESCONTADO%' THEN 'DESCONTADO ANTECI'
      ELSE NULL
    END AS comentarios
  FROM lancamentofinanceiro
  WHERE idAgendamentoRecebimento IS NOT NULL
    AND comentarios LIKE '%DESCONTADO%'
) td ON td.idAgendamentoRecebimento = af.id
WHERE af.idEmpresa IN (?, ?)
  AND af.discriminador = 'P'
  AND af.idPedidoCompra IS NULL
  AND COALESCE(td.comentarios, af.comentarios, '') NOT LIKE '%DESCONTADO ANTECI%'
  AND NOT EXISTS (
    SELECT 1
    FROM lancamentofinanceiro lf2
    WHERE COALESCE(lf2.idAgendamentoPagamento, lf2.idAgendamentoRecebimento) = af.id
      AND lf2.dataLancamento IS NOT NULL
  )
`.trim();

const SQL_NOMUS_DOCUMENTO = `
SELECT
  af.id AS idAgendamento,
  pc.nome AS pedidoCompra,
  u.nome AS usuarioLiberacao,
  COALESCE(nfe.numero, de.numeroNFe, de.numeroDocumentoFiscal) AS notaFiscal,
  ide.id AS idItem,
  COALESCE(p.nome, ide.cProdXml, ide.nomeItem) AS codigoProduto,
  COALESCE(p.descricao, ide.xProdXml, ide.nomeItem, p.nome) AS produtoDescricao,
  ide.qtde AS qtde,
  ide.valorUnitario AS valorUnitario,
  ide.valorTotal AS valorTotal,
  ide.valorDesconto AS valorDesconto,
  ide.valorTotalComDesconto AS valorTotalComDesconto
FROM agendamentofinanceiro af
LEFT JOIN (
  SELECT DISTINCT
    idAgendamentoRecebimento,
    CASE
      WHEN comentarios LIKE '%DESCONTADO%' THEN 'DESCONTADO ANTECI'
      ELSE NULL
    END AS comentarios
  FROM lancamentofinanceiro
  WHERE idAgendamentoRecebimento IS NOT NULL
    AND comentarios LIKE '%DESCONTADO%'
) td ON td.idAgendamentoRecebimento = af.id
LEFT JOIN documentoestoque de ON de.id = af.idDocumentoEntrada
LEFT JOIN nfe ON nfe.idDocumentoEstoque = de.id
LEFT JOIN itemdocumentoestoque ide ON ide.idDocumentoEstoque = de.id
LEFT JOIN itemdocumentoestoque_itempedidocompra ideipc ON ideipc.idItemDocumentoEstoque = ide.id
LEFT JOIN itempedidocompra ipc ON ipc.id = ideipc.idItemPedidoCompra
LEFT JOIN pedidocompra pc ON pc.id = ipc.idPedidoCompra
LEFT JOIN usuario u ON u.id = ipc.idUsuarioLiberacao
LEFT JOIN produto p ON p.id = COALESCE(ide.idProduto, ipc.idProduto)
WHERE af.idEmpresa IN (?, ?)
  AND af.discriminador = 'P'
  AND DATE(af.dataVencimento) BETWEEN ? AND ?
  AND af.idPedidoCompra IS NULL
  AND COALESCE(td.comentarios, af.comentarios, '') NOT LIKE '%DESCONTADO ANTECI%'
  AND af.idDocumentoEntrada IS NOT NULL
`.trim();

/** Documentos dos agendamentos P em aberto, sem recorte de vencimento. */
const SQL_NOMUS_DOCUMENTO_ABERTOS = `
SELECT
  af.id AS idAgendamento,
  pc.nome AS pedidoCompra,
  u.nome AS usuarioLiberacao,
  COALESCE(nfe.numero, de.numeroNFe, de.numeroDocumentoFiscal) AS notaFiscal,
  ide.id AS idItem,
  COALESCE(p.nome, ide.cProdXml, ide.nomeItem) AS codigoProduto,
  COALESCE(p.descricao, ide.xProdXml, ide.nomeItem, p.nome) AS produtoDescricao,
  ide.qtde AS qtde,
  ide.valorUnitario AS valorUnitario,
  ide.valorTotal AS valorTotal,
  ide.valorDesconto AS valorDesconto,
  ide.valorTotalComDesconto AS valorTotalComDesconto
FROM agendamentofinanceiro af
LEFT JOIN (
  SELECT DISTINCT
    idAgendamentoRecebimento,
    CASE
      WHEN comentarios LIKE '%DESCONTADO%' THEN 'DESCONTADO ANTECI'
      ELSE NULL
    END AS comentarios
  FROM lancamentofinanceiro
  WHERE idAgendamentoRecebimento IS NOT NULL
    AND comentarios LIKE '%DESCONTADO%'
) td ON td.idAgendamentoRecebimento = af.id
LEFT JOIN documentoestoque de ON de.id = af.idDocumentoEntrada
LEFT JOIN nfe ON nfe.idDocumentoEstoque = de.id
LEFT JOIN itemdocumentoestoque ide ON ide.idDocumentoEstoque = de.id
LEFT JOIN itemdocumentoestoque_itempedidocompra ideipc ON ideipc.idItemDocumentoEstoque = ide.id
LEFT JOIN itempedidocompra ipc ON ipc.id = ideipc.idItemPedidoCompra
LEFT JOIN pedidocompra pc ON pc.id = ipc.idPedidoCompra
LEFT JOIN usuario u ON u.id = ipc.idUsuarioLiberacao
LEFT JOIN produto p ON p.id = COALESCE(ide.idProduto, ipc.idProduto)
WHERE af.idEmpresa IN (?, ?)
  AND af.discriminador = 'P'
  AND af.idPedidoCompra IS NULL
  AND COALESCE(td.comentarios, af.comentarios, '') NOT LIKE '%DESCONTADO ANTECI%'
  AND af.idDocumentoEntrada IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM lancamentofinanceiro lf2
    WHERE COALESCE(lf2.idAgendamentoPagamento, lf2.idAgendamentoRecebimento) = af.id
      AND lf2.dataLancamento IS NOT NULL
  )
`.trim();

const SQL_SHOP9_ITENS = `
SELECT
  fc.Ordem AS ordemFinanceira,
  CAST(ps.Codigo AS VARCHAR(40)) AS codigoProduto,
  ps.Nome AS produto,
  mps.Quantidade AS qtde,
  mps.Preco_Unitario AS valorUnitario,
  mps.Preco_Total_Sem_Desconto AS valorTotal,
  mps.Desconto_Valor AS valorDesconto,
  mps.Preco_Total_Com_Desconto AS valorTotalComDesconto
FROM Financeiro_Contas fc
INNER JOIN Movimento m
  ON m.Sequencia = fc.Codigo_Sequencia
 AND ISNULL(fc.Codigo_Sequencia, 0) <> 0
 AND fc.Ordem_Filial = m.Ordem_Filial
 AND m.Efetivado_Financeiro = 1
 AND fc.Ordem_Plano_Contas3 <> 10008
INNER JOIN Movimento_Prod_Serv mps ON mps.Ordem_Movimento = m.Ordem
LEFT JOIN Prod_Serv ps ON ps.Ordem = mps.Ordem_Prod_Serv
WHERE fc.Pagar_Receber = 'P'
  AND fc.Situacao = 'A'
  AND fc.Data_Vencimento IS NOT NULL
  AND CAST(fc.Data_Vencimento AS DATE) >= @dataInicio
  AND CAST(fc.Data_Vencimento AS DATE) <= @dataFim
  AND ISNULL(fc.Valor_Total_Calculado, 0) > 0
  AND (fc.Descricao IS NULL OR fc.Descricao NOT LIKE '%conta pai%')
UNION ALL
SELECT
  fc.Ordem AS ordemFinanceira,
  CAST(ps.Codigo AS VARCHAR(40)) AS codigoProduto,
  ps.Nome AS produto,
  mps.Quantidade AS qtde,
  mps.Preco_Unitario AS valorUnitario,
  mps.Preco_Total_Sem_Desconto AS valorTotal,
  mps.Desconto_Valor AS valorDesconto,
  mps.Preco_Total_Com_Desconto AS valorTotalComDesconto
FROM Financeiro_Contas fc
INNER JOIN Movimento m
  ON m.Sequencia = fc.Codigo_Sequencia
 AND ISNULL(fc.Codigo_Sequencia, 0) <> 0
 AND fc.Ordem_Filial = m.Ordem_Filial
 AND m.Efetivado_Financeiro = 1
 AND fc.Ordem_Plano_Contas3 <> 10008
INNER JOIN Movimento_Prod_Serv mps ON mps.Ordem_Movimento = m.Ordem
LEFT JOIN Prod_Serv ps ON ps.Ordem = mps.Ordem_Prod_Serv
WHERE fc.Pagar_Receber = 'P'
  AND fc.Situacao <> 'C'
  AND fc.Data_Quitacao IS NOT NULL
  AND CAST(fc.Data_Quitacao AS DATE) <= CAST(GETDATE() AS DATE)
  AND fc.Tipo_Recebido_Pago <> ''
  AND fc.Tipo_Conta <> 'A'
  AND fc.Tipo_Conta <> 'J'
  AND fc.Data_Vencimento IS NOT NULL
  AND CAST(fc.Data_Vencimento AS DATE) >= @dataInicio
  AND CAST(fc.Data_Vencimento AS DATE) <= @dataFim
  AND ISNULL(fc.Valor_Quitado, 0) > 0
  AND (fc.Descricao IS NULL OR fc.Descricao NOT LIKE '%conta pai%')
`.trim();

export type DiarioContaPagarStatus = 'Em aberto' | 'Baixado';

export interface DiarioContaPagarItem {
  codigo: string | null;
  produto: string | null;
  descricao: string | null;
  qtde: number | null;
  valorUnitario: number | null;
  valorTotal: number | null;
  valorDesconto: number | null;
  valorTotalComDesconto: number | null;
}

export interface DiarioContaPagarLinha {
  origem: 'Shop9' | 'Nomus';
  codigo: number;
  status: DiarioContaPagarStatus;
  dataVencimento: string | null;
  dataBaixa: string | null;
  fornecedor: string | null;
  empresa: string | null;
  filial: string | null;
  /** Código do plano de contas exibido em Classificação. */
  codigoClassificacao: number | null;
  planoContas: string | null;
  descricao: string | null;
  observacao: string | null;
  formaPagamento: string | null;
  contaBancaria: string | null;
  valor: number;
  valorBaixado: number;
  saldo: number;
  /** Nomus: agendamentofinanceiro.id. Nulo no lançamento LP sem agendamento. Shop9 não usa. */
  idAgendamento: number | null;
  idEmpresa: number | null;
  idContaFinanceiro: number | null;
  tipoRef: 'A' | 'L' | 'S' | null;
  idRef: number | null;
  pedidoCompra: string | null;
  notaFiscal: string | null;
  /** Texto gravado neste projeto. Não vem do Nomus nem do Shop9. */
  anotacao: string | null;
  /** Cor da observação gravada neste projeto. */
  anotacaoCor: string | null;
  /** Vencimento original gravado quando o título foi reprogramado. */
  reprogramado: string | null;
  /** Apontamento local: título em cartório. */
  emCartorio: boolean;
  itens: DiarioContaPagarItem[];
}

function toNum(v: unknown): number {
  if (v == null || v === '') return 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function texto(v: unknown): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  return s || null;
}

function primeiroTexto(...vals: unknown[]): string | null {
  for (const v of vals) {
    const s = texto(v);
    if (s) return s;
  }
  return null;
}

function saldoZerado(saldo: number): boolean {
  return Math.abs(saldo) < 0.005;
}

function statusNomus(dataBaixa: string | null, saldo: number): DiarioContaPagarStatus {
  return dataBaixa || saldoZerado(saldo) ? 'Baixado' : 'Em aberto';
}

function idPositivo(v: unknown): number | null {
  const n = Math.trunc(toNum(v));
  return n > 0 ? n : null;
}

function numeroOuNulo(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function juntarDistintos(vals: Array<string | null | undefined>): string | null {
  const set = new Set<string>();
  for (const v of vals) {
    const s = v?.trim();
    if (s) set.add(s);
  }
  if (set.size === 0) return null;
  return [...set].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true })).join(', ');
}

interface DocAcum {
  /** Nome do pedido de compra e os usuários que liberaram os itens. */
  pedidos: Map<string, Set<string>>;
  notas: string[];
  itens: DiarioContaPagarItem[];
  vistos: Set<string>;
}

function textoPedidoCompra(nome: string, usuarios: Set<string>): string {
  const pessoas = juntarDistintos([...usuarios]);
  return pessoas ? `${nome} liberado por ${pessoas}` : nome;
}

function juntarPedidosCompra(pedidos: Map<string, Set<string>>): string | null {
  return juntarDistintos([...pedidos.entries()].map(([nome, usuarios]) => textoPedidoCompra(nome, usuarios)));
}

function acumularDocumento(
  map: Map<number, DocAcum>,
  chave: number,
  pedido: string | null,
  nota: string | null,
  item: DiarioContaPagarItem | null,
  chaveItem: string | null,
  usuarioLiberacao: string | null = null,
) {
  if (!(chave > 0)) return;
  let acc = map.get(chave);
  if (!acc) {
    acc = { pedidos: new Map(), notas: [], itens: [], vistos: new Set() };
    map.set(chave, acc);
  }
  if (pedido) {
    let usuarios = acc.pedidos.get(pedido);
    if (!usuarios) {
      usuarios = new Set();
      acc.pedidos.set(pedido, usuarios);
    }
    if (usuarioLiberacao) usuarios.add(usuarioLiberacao);
  }
  if (nota && !acc.notas.includes(nota)) acc.notas.push(nota);
  if (!item || !chaveItem || acc.vistos.has(chaveItem)) return;
  acc.vistos.add(chaveItem);
  acc.itens.push(item);
}

function aplicarDocumento(linha: DiarioContaPagarLinha, acc: DocAcum | undefined, notaTitulo: string | null) {
  linha.pedidoCompra = acc ? juntarPedidosCompra(acc.pedidos) : null;
  linha.notaFiscal = juntarDistintos([notaTitulo, ...(acc?.notas ?? [])]);
  linha.itens = acc?.itens ?? [];
}

function itemPreenchido(item: DiarioContaPagarItem): boolean {
  return Boolean(item.codigo || item.produto || item.descricao || item.qtde != null || item.valorUnitario != null || item.valorTotal != null);
}

function formaPagamentoShop9(row: Record<string, unknown>): string | null {
  const tipo = texto(row.tipoContaCodigo);
  const administradora = texto(row.administradoraNome);
  if (!tipo && !administradora) return null;
  return nomeShop9Condicao({
    tipoConta: tipo,
    administradora,
    parcela: texto(row.parcelaDescricao),
  });
}

function mapShop9(row: Record<string, unknown>): DiarioContaPagarLinha {
  const saldo = toNum(row.saldoBaixar);
  const statusRaw = texto(row.statusBaixa);
  const status: DiarioContaPagarStatus = statusRaw === 'Baixado' || saldoZerado(saldo) ? 'Baixado' : 'Em aberto';
  const ordemFilial = toNum(row.idEmpresa);
  const codigo = toNum(row.ordemFinanceira ?? row.codigoConta);
  const idEmpresa =
    resolverNomusIdEmpresaShop9({
      empresa: texto(row.empresa),
      centrocusto: texto(row.centrocusto),
      nomeFilial: texto(row.nomeFilial),
      ordemFilial,
      idEmpresa: ordemFilial,
    }) ?? (ordemFilial === 6 ? 2 : 1);
  return {
    origem: 'Shop9',
    codigo,
    status,
    dataVencimento: formatSqlDateYmd(row.dataVencimento),
    dataBaixa: formatSqlDateYmd(row.dataBaixa),
    fornecedor: primeiroTexto(row.clienteFornecedor, row.nomeRazaoSocial),
    empresa: texto(row.empresa),
    filial: texto(row.nomeFilial),
    codigoClassificacao: idPositivo(row.idPlanoContas),
    planoContas: texto(row.planoContas),
    descricao: texto(row.descricaoLancamento),
    observacao: null,
    formaPagamento: formaPagamentoShop9(row),
    contaBancaria: texto(row.contaBancaria),
    valor: toNum(row.valorTotalCalculado),
    valorBaixado: toNum(row.valorBaixado),
    saldo,
    idAgendamento: null,
    idEmpresa,
    idContaFinanceiro: resolverIdContaFinanceiroShop9(String(row.tipoContaCodigo ?? ''), row.idPlanoContas, row.planoContas),
    tipoRef: codigo > 0 ? 'S' : null,
    idRef: codigo > 0 ? codigo : null,
    pedidoCompra: null,
    notaFiscal: texto(row.notaFiscal),
    anotacao: null,
    anotacaoCor: null,
    reprogramado: null,
    emCartorio: false,
    itens: [],
  };
}

function mapNomus(row: Record<string, unknown>): DiarioContaPagarLinha {
  const dataBaixa = formatSqlDateYmd(row.dataBaixa);
  const valorBaixar = toNum(row.valorBaixar);
  const valorBaixado = toNum(row.valorBaixado);
  const saldo = toNum(row.saldoBaixar);
  const codigo = toNum(row.codigoConta);
  const idAgendamento = toNum(row.idAgendamento) > 0 ? toNum(row.idAgendamento) : null;
  return {
    origem: 'Nomus',
    codigo,
    status: statusNomus(dataBaixa, saldo),
    dataVencimento: formatSqlDateYmd(row.dataVencimento),
    dataBaixa,
    fornecedor: primeiroTexto(row.clienteFornecedor, row.nomeRazaoSocial),
    empresa: texto(row.empresa),
    filial: null,
    codigoClassificacao: idPositivo(row.idPlanoContas),
    planoContas: texto(row.planoContas),
    descricao: texto(row.descricaoLancamento),
    observacao: texto(row.comentarios),
    formaPagamento: texto(row.formaPagamento),
    contaBancaria: texto(row.contaBancaria),
    valor: valorBaixar > 0 ? valorBaixar : valorBaixado + saldo,
    valorBaixado,
    saldo,
    idAgendamento,
    idEmpresa: idPositivo(row.idEmpresa),
    idContaFinanceiro: idPositivo(row.idPlanoContas),
    tipoRef: idAgendamento != null ? 'A' : codigo > 0 ? 'L' : null,
    idRef: idAgendamento ?? (codigo > 0 ? codigo : null),
    pedidoCompra: null,
    notaFiscal: null,
    anotacao: null,
    anotacaoCor: null,
    reprogramado: null,
    emCartorio: false,
    itens: [],
  };
}

function mapItemShop9(row: Record<string, unknown>): DiarioContaPagarItem | null {
  const item: DiarioContaPagarItem = {
    codigo: texto(row.codigoProduto),
    produto: texto(row.produto),
    descricao: null,
    qtde: numeroOuNulo(row.qtde),
    valorUnitario: numeroOuNulo(row.valorUnitario),
    valorTotal: numeroOuNulo(row.valorTotal),
    valorDesconto: numeroOuNulo(row.valorDesconto),
    valorTotalComDesconto: numeroOuNulo(row.valorTotalComDesconto),
  };
  return itemPreenchido(item) ? item : null;
}

function chaveItemShop9(item: DiarioContaPagarItem): string {
  return [item.codigo, item.produto, item.qtde, item.valorUnitario, item.valorTotal, item.valorDesconto, item.valorTotalComDesconto].join('|');
}

async function queryShop9(
  dataInicio: string,
  dataFim: string,
  incluirItens: boolean,
): Promise<{ linhas: DiarioContaPagarLinha[]; erro?: string }> {
  if (!isShop9Enabled()) return { linhas: [], erro: 'Shop9 não configurado' };
  const pool = await getShop9Pool();
  if (!pool) return { linhas: [], erro: 'Shop9: falha ao conectar' };
  const inicio = new Date(`${dataInicio}T12:00:00`);
  const fim = new Date(`${dataFim}T12:00:00`);
  try {
    const req = pool.request();
    req.input('dataInicio', sql.Date, inicio);
    req.input('dataFim', sql.Date, fim);
    const result = await req.query(SQL_SHOP9);
    const list = (Array.isArray(result.recordset) ? result.recordset : []) as Record<string, unknown>[];
    const linhas = list.map((r) => mapShop9(r));
    if (!incluirItens) return { linhas };
    const docs = new Map<number, DocAcum>();
    let erroItens: string | undefined;
    try {
      const reqItens = pool.request();
      reqItens.input('dataInicio', sql.Date, inicio);
      reqItens.input('dataFim', sql.Date, fim);
      const itens = await reqItens.query(SQL_SHOP9_ITENS);
      const rows = (Array.isArray(itens.recordset) ? itens.recordset : []) as Record<string, unknown>[];
      for (const row of rows) {
        const item = mapItemShop9(row);
        acumularDocumento(docs, toNum(row.ordemFinanceira), null, null, item, item ? chaveItemShop9(item) : null);
      }
    } catch (err) {
      erroItens = err instanceof Error ? err.message : String(err);
      console.error('[diarioContasPagar] Shop9 itens:', erroItens);
    }
    for (const linha of linhas) aplicarDocumento(linha, docs.get(linha.codigo), linha.notaFiscal);
    return { linhas, erro: erroItens ? `Itens da nota: ${erroItens}` : undefined };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[diarioContasPagar] Shop9:', msg);
    return { linhas: [], erro: msg };
  }
}

function mapItemNomus(row: Record<string, unknown>): DiarioContaPagarItem | null {
  const item: DiarioContaPagarItem = {
    codigo: texto(row.codigoProduto),
    produto: null,
    descricao: texto(row.produtoDescricao),
    qtde: numeroOuNulo(row.qtde),
    valorUnitario: numeroOuNulo(row.valorUnitario),
    valorTotal: numeroOuNulo(row.valorTotal),
    valorDesconto: numeroOuNulo(row.valorDesconto),
    valorTotalComDesconto: numeroOuNulo(row.valorTotalComDesconto),
  };
  return itemPreenchido(item) ? item : null;
}

async function queryShop9Abertos(): Promise<{ linhas: DiarioContaPagarLinha[]; erro?: string }> {
  if (!isShop9Enabled()) return { linhas: [], erro: 'Shop9 não configurado' };
  const pool = await getShop9Pool();
  if (!pool) return { linhas: [], erro: 'Shop9: falha ao conectar' };
  try {
    const result = await pool.request().query(SQL_SHOP9_ABERTOS);
    const list = (Array.isArray(result.recordset) ? result.recordset : []) as Record<string, unknown>[];
    const linhas = list.map((r) => mapShop9(r));
    const docs = new Map<number, DocAcum>();
    let erroItens: string | undefined;
    try {
      const itens = await pool.request().query(SQL_SHOP9_ITENS_ABERTOS);
      const rows = (Array.isArray(itens.recordset) ? itens.recordset : []) as Record<string, unknown>[];
      for (const row of rows) {
        const item = mapItemShop9(row);
        acumularDocumento(docs, toNum(row.ordemFinanceira), null, null, item, item ? chaveItemShop9(item) : null);
      }
    } catch (err) {
      erroItens = err instanceof Error ? err.message : String(err);
      console.error('[diarioContasPagar] Shop9 itens abertos:', erroItens);
    }
    for (const linha of linhas) aplicarDocumento(linha, docs.get(linha.codigo), linha.notaFiscal);
    return { linhas, erro: erroItens ? `Itens da nota: ${erroItens}` : undefined };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[diarioContasPagar] Shop9 abertos:', msg);
    return { linhas: [], erro: msg };
  }
}

async function queryNomusAbertos(): Promise<{ linhas: DiarioContaPagarLinha[]; erro?: string }> {
  try {
    const [rows] = await executarQueryNomus<Record<string, unknown>[]>(SQL_NOMUS_ABERTOS, [...NOMUS_EMPRESAS]);
    const list = Array.isArray(rows) ? rows : [];
    const linhas = list.map((r) => mapNomus(r));
    const docs = new Map<number, DocAcum>();
    let erroItens: string | undefined;
    try {
      const [docRows] = await executarQueryNomus<Record<string, unknown>[]>(SQL_NOMUS_DOCUMENTO_ABERTOS, [...NOMUS_EMPRESAS]);
      for (const row of Array.isArray(docRows) ? docRows : []) {
        const item = mapItemNomus(row);
        const idItem = idPositivo(row.idItem);
        acumularDocumento(
          docs,
          toNum(row.idAgendamento),
          texto(row.pedidoCompra),
          texto(row.notaFiscal),
          item,
          idItem != null ? `ide:${idItem}` : item ? [item.produto, item.descricao, item.qtde, item.valorTotal].join('|') : null,
          texto(row.usuarioLiberacao),
        );
      }
    } catch (err) {
      erroItens = err instanceof Error ? err.message : String(err);
      console.error('[diarioContasPagar] Nomus documento abertos:', erroItens);
    }
    for (const linha of linhas) {
      if (linha.idAgendamento == null) continue;
      aplicarDocumento(linha, docs.get(linha.idAgendamento), null);
    }
    return { linhas, erro: erroItens ? `Itens da nota: ${erroItens}` : undefined };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[diarioContasPagar] Nomus abertos:', msg);
    return { linhas: [], erro: msg };
  }
}

function hojeYmdLocal(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function ehVencidoOuReprogramadoAberto(l: DiarioContaPagarLinha, hoje: string): boolean {
  if (l.status !== 'Em aberto') return false;
  const venc = (l.dataVencimento ?? '').slice(0, 10);
  if (venc && venc < hoje) return true;
  if (l.reprogramado?.trim()) return true;
  return extrairReprogramacaoLinha(l.descricao, l.observacao) != null;
}

function ordenarLinhasDiario(linhas: DiarioContaPagarLinha[]): DiarioContaPagarLinha[] {
  return [...linhas].sort((a, b) => {
    const dv = (a.dataVencimento ?? '').localeCompare(b.dataVencimento ?? '');
    if (dv !== 0) return dv;
    const fo = (a.fornecedor ?? '').localeCompare(b.fornecedor ?? '', 'pt-BR');
    if (fo !== 0) return fo;
    return a.origem.localeCompare(b.origem);
  });
}

async function enriquecerLinhasDiario(linhas: DiarioContaPagarLinha[]): Promise<void> {
  await Promise.all([aplicarContaLocalShop9(linhas), aplicarFormaLocalShop9(linhas)]);
  const { aplicarAnotacoesDiario } = await import('./diarioAnotacao.js');
  const { aplicarCartoriosDiario } = await import('./diarioCartorio.js');
  await aplicarAnotacoesDiario(linhas);
  await aplicarReprogramacoesDiario(linhas);
  await aplicarCartoriosDiario(linhas);
}

async function queryNomus(
  dataInicio: string,
  dataFim: string,
  incluirItens: boolean,
): Promise<{ linhas: DiarioContaPagarLinha[]; erro?: string }> {
  const params = [...NOMUS_EMPRESAS, dataInicio, dataFim, ...NOMUS_EMPRESAS, dataInicio, dataFim];
  try {
    const [rows] = await executarQueryNomus<Record<string, unknown>[]>(SQL_NOMUS, params);
    const list = Array.isArray(rows) ? rows : [];
    const linhas = list.map((r) => mapNomus(r));
    if (!incluirItens) return { linhas };
    const docs = new Map<number, DocAcum>();
    let erroItens: string | undefined;
    try {
      const [docRows] = await executarQueryNomus<Record<string, unknown>[]>(SQL_NOMUS_DOCUMENTO, [
        ...NOMUS_EMPRESAS,
        dataInicio,
        dataFim,
      ]);
      for (const row of Array.isArray(docRows) ? docRows : []) {
        const item = mapItemNomus(row);
        const idItem = idPositivo(row.idItem);
        acumularDocumento(
          docs,
          toNum(row.idAgendamento),
          texto(row.pedidoCompra),
          texto(row.notaFiscal),
          item,
          idItem != null ? `ide:${idItem}` : item ? [item.produto, item.descricao, item.qtde, item.valorTotal].join('|') : null,
          texto(row.usuarioLiberacao),
        );
      }
    } catch (err) {
      erroItens = err instanceof Error ? err.message : String(err);
      console.error('[diarioContasPagar] Nomus documento:', erroItens);
    }
    for (const linha of linhas) {
      if (linha.idAgendamento == null) continue;
      aplicarDocumento(linha, docs.get(linha.idAgendamento), null);
    }
    return { linhas, erro: erroItens ? `Itens da nota: ${erroItens}` : undefined };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[diarioContasPagar] Nomus:', msg);
    return { linhas: [], erro: msg };
  }
}

export async function queryDiarioContasPagar(params: {
  dataInicio: string;
  dataFim: string;
  /** A grade de contas a pagar e a de vencidos precisam dos itens da nota. */
  incluirItens?: boolean;
}): Promise<{
  linhas: DiarioContaPagarLinha[];
  erroShop9?: string;
  erroNomus?: string;
}> {
  const incluirItens = params.incluirItens !== false;
  const [shop9, nomus] = await Promise.all([
    queryShop9(params.dataInicio, params.dataFim, incluirItens),
    queryNomus(params.dataInicio, params.dataFim, incluirItens),
  ]);
  const linhas = ordenarLinhasDiario([...shop9.linhas, ...nomus.linhas]);
  await enriquecerLinhasDiario(linhas);
  return {
    linhas,
    erroShop9: shop9.erro,
    erroNomus: nomus.erro,
  };
}

/** Aba Vencidos/Reprogramados: só em aberto, sem recorte de data. */
export async function queryDiarioVencidosReprogramados(): Promise<{
  linhas: DiarioContaPagarLinha[];
  erroShop9?: string;
  erroNomus?: string;
}> {
  const [shop9, nomus] = await Promise.all([queryShop9Abertos(), queryNomusAbertos()]);
  const linhas = ordenarLinhasDiario([...shop9.linhas, ...nomus.linhas]);
  await enriquecerLinhasDiario(linhas);
  const hoje = hojeYmdLocal();
  return {
    linhas: linhas.filter((l) => ehVencidoOuReprogramadoAberto(l, hoje)),
    erroShop9: shop9.erro,
    erroNomus: nomus.erro,
  };
}

/** O nome gravado neste projeto prevalece sobre Contas_Bancarias do Shop9. */
async function aplicarContaLocalShop9(linhas: DiarioContaPagarLinha[]): Promise<void> {
  const ordens = [
    ...new Set(linhas.filter((l) => l.origem === 'Shop9' && l.codigo > 0).map((l) => l.codigo)),
  ];
  if (ordens.length === 0) return;
  try {
    const rows = await prisma.diarioShop9ContaBancaria.findMany({
      where: { ordemFinanceira: { in: ordens } },
      select: { ordemFinanceira: true, nomeConta: true },
    });
    const porOrdem = new Map(rows.map((r) => [r.ordemFinanceira, r.nomeConta]));
    for (const linha of linhas) {
      if (linha.origem !== 'Shop9') continue;
      const nome = porOrdem.get(linha.codigo);
      if (nome) linha.contaBancaria = nome;
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[diarioContasPagar] conta local Shop9:', msg);
  }
}

const SQL_CRIAR_FORMA_SHOP9 = `
CREATE TABLE IF NOT EXISTS diario_shop9_forma_pagamento (
  id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  ordem_financeira INTEGER NOT NULL,
  codigo_forma TEXT NOT NULL,
  nome_forma TEXT NOT NULL,
  usuario TEXT NOT NULL,
  atualizado_em DATETIME NOT NULL,
  criado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS diario_shop9_forma_pagamento_ordem_financeira_key
  ON diario_shop9_forma_pagamento(ordem_financeira);
`;

async function garantirTabelaFormaShop9(): Promise<void> {
  const comandos = SQL_CRIAR_FORMA_SHOP9.split(';').map((s) => s.trim()).filter(Boolean);
  for (const comando of comandos) {
    await prisma.$executeRawUnsafe(comando);
  }
}

/** O nome gravado neste projeto prevalece sobre a forma calculada do Shop9. */
async function aplicarFormaLocalShop9(linhas: DiarioContaPagarLinha[]): Promise<void> {
  const ordens = [
    ...new Set(linhas.filter((l) => l.origem === 'Shop9' && l.codigo > 0).map((l) => l.codigo)),
  ];
  if (ordens.length === 0) return;
  try {
    await garantirTabelaFormaShop9();
    const marcas = ordens.map(() => '?').join(', ');
    const rows = await prisma.$queryRawUnsafe<{ ordem_financeira: number; nome_forma: string }[]>(
      `SELECT ordem_financeira, nome_forma FROM diario_shop9_forma_pagamento WHERE ordem_financeira IN (${marcas})`,
      ...ordens,
    );
    const porOrdem = new Map(rows.map((r) => [Number(r.ordem_financeira), r.nome_forma]));
    for (const linha of linhas) {
      if (linha.origem !== 'Shop9') continue;
      const nome = porOrdem.get(linha.codigo);
      if (nome) linha.formaPagamento = nome;
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[diarioContasPagar] forma local Shop9:', msg);
  }
}

const MAX_REPROGRAMAR = 5000;

export interface ReprogramarVencimentoItem {
  origem: 'Nomus' | 'Shop9';
  id: number;
}

export interface ReprogramarVencimentoIgnorado {
  origem: 'Nomus' | 'Shop9';
  id: number;
  motivo: string;
}

export interface ReprogramarVencimentoResultado {
  dataVencimento: string;
  atualizados: number;
  ignorados: ReprogramarVencimentoIgnorado[];
  erroNomus?: string;
  erroShop9?: string;
}

/**
 * Nomus: `agendamentofinanceiro.dataVencimento` e, na primeira vez,
 * `descricaoLancamento`. Sempre WHERE id do agendamento.
 * Shop9: `Financeiro_Contas.Data_Vencimento` e, na primeira vez, `Descricao`
 * (varchar 80; a descrição antiga é abreviada para caber). Sempre WHERE Ordem.
 * Baixado não entra.
 */
const SQL_NOMUS_ELEGIVEL = `
SELECT af.descricaoLancamento AS descricao, af.dataVencimento AS dataVencimento
FROM agendamentofinanceiro af
WHERE af.id = ?
  AND af.discriminador = 'P'
  AND af.idEmpresa IN (1, 2)
  AND af.idPedidoCompra IS NULL
  AND NOT EXISTS (
    SELECT 1
    FROM lancamentofinanceiro lf
    WHERE COALESCE(lf.idAgendamentoPagamento, lf.idAgendamentoRecebimento) = af.id
      AND lf.dataLancamento IS NOT NULL
  )
LIMIT 1
`;

const SQL_UPDATE_NOMUS_DATA = `
UPDATE agendamentofinanceiro af
SET af.dataVencimento = ?
WHERE af.id = ?
  AND af.discriminador = 'P'
  AND af.idEmpresa IN (1, 2)
  AND af.idPedidoCompra IS NULL
  AND NOT EXISTS (
    SELECT 1
    FROM lancamentofinanceiro lf
    WHERE COALESCE(lf.idAgendamentoPagamento, lf.idAgendamentoRecebimento) = af.id
      AND lf.dataLancamento IS NOT NULL
  )
`;

const SQL_UPDATE_NOMUS_DATA_E_DESCRICAO = `
UPDATE agendamentofinanceiro af
SET af.dataVencimento = ?, af.descricaoLancamento = ?
WHERE af.id = ?
  AND af.discriminador = 'P'
  AND af.idEmpresa IN (1, 2)
  AND af.idPedidoCompra IS NULL
  AND NOT EXISTS (
    SELECT 1
    FROM lancamentofinanceiro lf
    WHERE COALESCE(lf.idAgendamentoPagamento, lf.idAgendamentoRecebimento) = af.id
      AND lf.dataLancamento IS NOT NULL
  )
`;

const SQL_SHOP9_ELEGIVEL = `
SELECT TOP 1 fc.Descricao AS descricao, fc.Data_Vencimento AS dataVencimento
FROM Financeiro_Contas fc
WHERE fc.Ordem = @ordem
  AND fc.Pagar_Receber = 'P'
  AND fc.Situacao = 'A'
  AND (fc.Descricao IS NULL OR fc.Descricao NOT LIKE '%conta pai%')
`;

const SQL_UPDATE_SHOP9_DATA = `
UPDATE Financeiro_Contas
SET Data_Vencimento = @dataVencimento
WHERE Ordem = @ordem
  AND Pagar_Receber = 'P'
  AND Situacao = 'A'
  AND (Descricao IS NULL OR Descricao NOT LIKE '%conta pai%')
`;

const SQL_UPDATE_SHOP9_DATA_E_DESCRICAO = `
UPDATE Financeiro_Contas
SET Data_Vencimento = @dataVencimento, Descricao = @descricao
WHERE Ordem = @ordem
  AND Pagar_Receber = 'P'
  AND Situacao = 'A'
  AND (Descricao IS NULL OR Descricao NOT LIKE '%conta pai%')
`;

const MOTIVO_IGNORADO = 'Título baixado, inexistente ou fora do contas a pagar em aberto.';

function idsUnicos(itens: ReprogramarVencimentoItem[], origem: 'Nomus' | 'Shop9'): number[] {
  const set = new Set<number>();
  for (const item of itens) {
    if (item.origem !== origem) continue;
    if (!Number.isInteger(item.id) || item.id <= 0) continue;
    set.add(item.id);
  }
  return [...set];
}

async function reprogramarNomus(
  ids: number[],
  dataVencimento: string,
): Promise<{ atualizados: number; ignorados: ReprogramarVencimentoIgnorado[]; erro?: string }> {
  if (ids.length === 0) return { atualizados: 0, ignorados: [] };
  const pool = getNomusPool();
  if (!pool || !isNomusEnabled()) {
    return { atualizados: 0, ignorados: [], erro: 'Nomus não configurado' };
  }
  const connection = await pool.getConnection();
  const ignorados: ReprogramarVencimentoIgnorado[] = [];
  let atualizados = 0;
  try {
    await connection.beginTransaction();
    for (const id of ids) {
      const [found] = await connection.query(SQL_NOMUS_ELEGIVEL, [id]);
      const row = Array.isArray(found) ? (found[0] as Record<string, unknown> | undefined) : undefined;
      if (!row) {
        ignorados.push({ origem: 'Nomus', id, motivo: MOTIVO_IGNORADO });
        continue;
      }
      const novaDescricao = descricaoPrimeiraReprogramacao(row.descricao, row.dataVencimento);
      const [result] = novaDescricao
        ? await connection.execute(SQL_UPDATE_NOMUS_DATA_E_DESCRICAO, [dataVencimento, novaDescricao, id])
        : await connection.execute(SQL_UPDATE_NOMUS_DATA, [dataVencimento, id]);
      let affected = (result as ResultSetHeader).affectedRows ?? 0;
      if (affected === 0) {
        const [again] = await connection.query(SQL_NOMUS_ELEGIVEL, [id]);
        if (Array.isArray(again) && again.length > 0) affected = 1;
      }
      if (affected > 0) {
        atualizados += 1;
        const original = formatSqlDateYmd(row.dataVencimento);
        await gravarReprogramacaoOriginal('Nomus', id, original);
      } else ignorados.push({ origem: 'Nomus', id, motivo: MOTIVO_IGNORADO });
    }
    await connection.commit();
    return { atualizados, ignorados };
  } catch (err) {
    try {
      await connection.rollback();
    } catch {
      /* rollback best-effort */
    }
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[diarioContasPagar] reprogramar Nomus:', msg);
    return { atualizados: 0, ignorados: [], erro: msg };
  } finally {
    connection.release();
  }
}

async function reprogramarShop9(
  ids: number[],
  dataVencimento: string,
): Promise<{ atualizados: number; ignorados: ReprogramarVencimentoIgnorado[]; erro?: string }> {
  if (ids.length === 0) return { atualizados: 0, ignorados: [] };
  if (!isShop9Enabled()) return { atualizados: 0, ignorados: [], erro: 'Shop9 não configurado' };
  const pool = await getShop9Pool();
  if (!pool) return { atualizados: 0, ignorados: [], erro: 'Shop9: falha ao conectar' };
  const data = new Date(`${dataVencimento}T12:00:00`);
  const transaction = new sql.Transaction(pool);
  const ignorados: ReprogramarVencimentoIgnorado[] = [];
  let atualizados = 0;
  try {
    await transaction.begin();
    for (const ordem of ids) {
      const leitura = new sql.Request(transaction);
      leitura.input('ordem', sql.Int, ordem);
      const found = await leitura.query(SQL_SHOP9_ELEGIVEL);
      const row = found.recordset?.[0] as Record<string, unknown> | undefined;
      if (!row) {
        ignorados.push({ origem: 'Shop9', id: ordem, motivo: MOTIVO_IGNORADO });
        continue;
      }
      const novaDescricao = descricaoPrimeiraReprogramacao(
        row.descricao,
        row.dataVencimento,
        SHOP9_DESCRICAO_MAX,
      );
      const req = new sql.Request(transaction);
      req.input('dataVencimento', sql.Date, data);
      req.input('ordem', sql.Int, ordem);
      if (novaDescricao) req.input('descricao', sql.VarChar(SHOP9_DESCRICAO_MAX), novaDescricao);
      const result = await req.query(novaDescricao ? SQL_UPDATE_SHOP9_DATA_E_DESCRICAO : SQL_UPDATE_SHOP9_DATA);
      let affected = result.rowsAffected?.[0] ?? 0;
      if (affected === 0) {
        const check = new sql.Request(transaction);
        check.input('ordem', sql.Int, ordem);
        const still = await check.query(SQL_SHOP9_ELEGIVEL);
        if ((still.recordset?.length ?? 0) > 0) affected = 1;
      }
      if (affected > 0) {
        atualizados += 1;
        const original = formatSqlDateYmd(row.dataVencimento);
        await gravarReprogramacaoOriginal('Shop9', ordem, original);
      } else ignorados.push({ origem: 'Shop9', id: ordem, motivo: MOTIVO_IGNORADO });
    }
    await transaction.commit();
    return { atualizados, ignorados };
  } catch (err) {
    try {
      await transaction.rollback();
    } catch {
      /* rollback best-effort */
    }
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[diarioContasPagar] reprogramar Shop9:', msg);
    return { atualizados: 0, ignorados: [], erro: msg };
  }
}

export async function reprogramarVencimentoContasPagar(params: {
  dataVencimento: string;
  itens: ReprogramarVencimentoItem[];
}): Promise<ReprogramarVencimentoResultado> {
  const idsNomus = idsUnicos(params.itens, 'Nomus');
  const idsShop9 = idsUnicos(params.itens, 'Shop9');
  const [nomus, shop9] = await Promise.all([
    reprogramarNomus(idsNomus, params.dataVencimento),
    reprogramarShop9(idsShop9, params.dataVencimento),
  ]);
  return {
    dataVencimento: params.dataVencimento,
    atualizados: nomus.atualizados + shop9.atualizados,
    ignorados: [...nomus.ignorados, ...shop9.ignorados],
    erroNomus: nomus.erro,
    erroShop9: shop9.erro,
  };
}

export { MAX_REPROGRAMAR };

export interface ContaBancariaOpcao {
  id: number;
  nome: string;
}

export interface DefinirContaBancariaResultado {
  origem: 'Nomus' | 'Shop9';
  idContaBancaria: number;
  nomeConta: string;
  atualizados: number;
  ignorados: ReprogramarVencimentoIgnorado[];
  erro?: string;
}

const SQL_NOMUS_CONTA_ATIVA = `
SELECT cb.id AS id, cb.nome AS nome
FROM contabancaria cb
WHERE cb.id = ?
  AND IFNULL(cb.ativo, 1) = 1
  AND TRIM(IFNULL(cb.nome, '')) <> ''
LIMIT 1
`;

const SQL_NOMUS_CONTAS = `
SELECT cb.id AS id, cb.nome AS nome
FROM contabancaria cb
WHERE IFNULL(cb.ativo, 1) = 1
  AND TRIM(IFNULL(cb.nome, '')) <> ''
ORDER BY cb.nome
LIMIT 300
`;

const SQL_NOMUS_CONTA_ATUAL = `
SELECT af.idContaBancaria AS idContaBancaria
FROM agendamentofinanceiro af
WHERE af.id = ?
  AND af.discriminador = 'P'
  AND af.idEmpresa IN (1, 2)
  AND af.idPedidoCompra IS NULL
  AND NOT EXISTS (
    SELECT 1
    FROM lancamentofinanceiro lf
    WHERE COALESCE(lf.idAgendamentoPagamento, lf.idAgendamentoRecebimento) = af.id
      AND lf.dataLancamento IS NOT NULL
  )
LIMIT 1
`;

/** Só o agendamento em aberto. Lançamento já baixado não é reescrito. */
const SQL_UPDATE_NOMUS_CONTA = `
UPDATE agendamentofinanceiro af
SET af.idContaBancaria = ?
WHERE af.id = ?
  AND af.discriminador = 'P'
  AND af.idEmpresa IN (1, 2)
  AND af.idPedidoCompra IS NULL
  AND NOT EXISTS (
    SELECT 1
    FROM lancamentofinanceiro lf
    WHERE COALESCE(lf.idAgendamentoPagamento, lf.idAgendamentoRecebimento) = af.id
      AND lf.dataLancamento IS NOT NULL
  )
`;

const SQL_SHOP9_CONTA = `
SELECT TOP 1 cb.Ordem AS id, cb.Nome AS nome
FROM Contas_Bancarias cb
WHERE cb.Ordem = @ordem
  AND LTRIM(RTRIM(ISNULL(cb.Nome, ''))) <> ''
`;

const SQL_SHOP9_CONTAS = `
SELECT cb.Ordem AS id, cb.Nome AS nome
FROM Contas_Bancarias cb
WHERE LTRIM(RTRIM(ISNULL(cb.Nome, ''))) <> ''
ORDER BY cb.Nome
`;

export async function listarContasBancariasDiario(
  origem: 'Nomus' | 'Shop9',
): Promise<{ contas: ContaBancariaOpcao[]; erro?: string }> {
  if (origem === 'Nomus') {
    if (!isNomusEnabled()) return { contas: [], erro: 'Nomus não configurado' };
    try {
      const [rows] = await executarQueryNomus<Record<string, unknown>[]>(SQL_NOMUS_CONTAS, []);
      const list: Record<string, unknown>[] = Array.isArray(rows) ? rows : [];
      return {
        contas: list
          .map((r) => ({ id: toNum(r.id), nome: texto(r.nome) ?? '' }))
          .filter((c) => c.id > 0 && c.nome),
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return { contas: [], erro: msg };
    }
  }
  if (!isShop9Enabled()) return { contas: [], erro: 'Shop9 não configurado' };
  const pool = await getShop9Pool();
  if (!pool) return { contas: [], erro: 'Shop9: falha ao conectar' };
  try {
    const result = await pool.request().query(SQL_SHOP9_CONTAS);
    const list = (Array.isArray(result.recordset) ? result.recordset : []) as Record<string, unknown>[];
    return {
      contas: list
        .map((r) => ({ id: toNum(r.id), nome: texto(r.nome) ?? '' }))
        .filter((c) => c.id > 0 && c.nome),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { contas: [], erro: msg };
  }
}

async function definirContaNomus(
  ids: number[],
  idContaBancaria: number,
): Promise<DefinirContaBancariaResultado> {
  const vazio = (erro?: string): DefinirContaBancariaResultado => ({
    origem: 'Nomus',
    idContaBancaria,
    nomeConta: '',
    atualizados: 0,
    ignorados: [],
    erro,
  });
  const pool = getNomusPool();
  if (!pool || !isNomusEnabled()) return vazio('Nomus não configurado');
  const connection = await pool.getConnection();
  const ignorados: ReprogramarVencimentoIgnorado[] = [];
  let atualizados = 0;
  try {
    const [contaRows] = await connection.query(SQL_NOMUS_CONTA_ATIVA, [idContaBancaria]);
    const conta = Array.isArray(contaRows)
      ? (contaRows[0] as Record<string, unknown> | undefined)
      : undefined;
    const nomeConta = texto(conta?.nome);
    if (!conta || !nomeConta) {
      return vazio('Conta bancária inexistente ou inativa no Nomus.');
    }
    await connection.beginTransaction();
    for (const id of ids) {
      const [result] = await connection.execute(SQL_UPDATE_NOMUS_CONTA, [idContaBancaria, id]);
      let affected = (result as ResultSetHeader).affectedRows ?? 0;
      if (affected === 0) {
        const [again] = await connection.query(SQL_NOMUS_CONTA_ATUAL, [id]);
        const row = Array.isArray(again) ? (again[0] as Record<string, unknown> | undefined) : undefined;
        if (row && toNum(row.idContaBancaria) === idContaBancaria) affected = 1;
      }
      if (affected > 0) atualizados += 1;
      else ignorados.push({ origem: 'Nomus', id, motivo: MOTIVO_IGNORADO });
    }
    await connection.commit();
    return { origem: 'Nomus', idContaBancaria, nomeConta, atualizados, ignorados };
  } catch (err) {
    try {
      await connection.rollback();
    } catch {
      /* rollback best-effort */
    }
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[diarioContasPagar] conta Nomus:', msg);
    return vazio(msg);
  } finally {
    connection.release();
  }
}

async function definirContaShop9(
  ids: number[],
  idContaBancaria: number,
  usuario: string,
): Promise<DefinirContaBancariaResultado> {
  const vazio = (erro?: string): DefinirContaBancariaResultado => ({
    origem: 'Shop9',
    idContaBancaria,
    nomeConta: '',
    atualizados: 0,
    ignorados: [],
    erro,
  });
  if (!isShop9Enabled()) return vazio('Shop9 não configurado');
  const pool = await getShop9Pool();
  if (!pool) return vazio('Shop9: falha ao conectar');
  const reqConta = pool.request();
  reqConta.input('ordem', sql.Int, idContaBancaria);
  const contaRes = await reqConta.query(SQL_SHOP9_CONTA);
  const conta = contaRes.recordset?.[0] as Record<string, unknown> | undefined;
  const nomeConta = texto(conta?.nome);
  const ordemConta = toNum(conta?.id);
  if (!nomeConta || ordemConta <= 0) return vazio('Conta bancária inexistente no Shop9.');

  const elegiveis: number[] = [];
  const ignorados: ReprogramarVencimentoIgnorado[] = [];
  for (const ordem of ids) {
    const leitura = pool.request();
    leitura.input('ordem', sql.Int, ordem);
    const found = await leitura.query(SQL_SHOP9_ELEGIVEL);
    if ((found.recordset?.length ?? 0) > 0) elegiveis.push(ordem);
    else ignorados.push({ origem: 'Shop9', id: ordem, motivo: MOTIVO_IGNORADO });
  }

  try {
    await prisma.$transaction(async (tx) => {
      for (const ordem of elegiveis) {
        await tx.diarioShop9ContaBancaria.upsert({
          where: { ordemFinanceira: ordem },
          create: {
            ordemFinanceira: ordem,
            ordemContaBancaria: ordemConta,
            nomeConta,
            usuario,
          },
          update: {
            ordemContaBancaria: ordemConta,
            nomeConta,
            usuario,
          },
        });
      }
    });
    return {
      origem: 'Shop9',
      idContaBancaria: ordemConta,
      nomeConta,
      atualizados: elegiveis.length,
      ignorados,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[diarioContasPagar] conta Shop9 local:', msg);
    return vazio(msg);
  }
}

/**
 * Nomus: UPDATE só em agendamentofinanceiro.idContaBancaria, no título em aberto
 * (discriminador P, empresas 1 e 2, sem pedido de compra, sem baixa).
 * Shop9: não escreve em Financeiro_Contas; grava a Ordem neste projeto.
 * A seleção precisa ser de uma única origem.
 */
export async function definirContaBancariaDiario(params: {
  idContaBancaria: number;
  itens: ReprogramarVencimentoItem[];
  usuario: string;
}): Promise<DefinirContaBancariaResultado> {
  const origens = new Set(params.itens.map((i) => i.origem));
  if (origens.size !== 1) {
    return {
      origem: 'Nomus',
      idContaBancaria: params.idContaBancaria,
      nomeConta: '',
      atualizados: 0,
      ignorados: [],
      erro: 'Selecione títulos de uma só origem.',
    };
  }
  const origem = params.itens[0]?.origem;
  if (origem === 'Nomus') {
    return definirContaNomus(idsUnicos(params.itens, 'Nomus'), params.idContaBancaria);
  }
  return definirContaShop9(idsUnicos(params.itens, 'Shop9'), params.idContaBancaria, params.usuario);
}

export interface FormaPagamentoOpcao {
  id: string;
  nome: string;
}

export interface DefinirFormaPagamentoResultado {
  origem: 'Nomus' | 'Shop9';
  idFormaPagamento: string;
  nomeForma: string;
  atualizados: number;
  ignorados: ReprogramarVencimentoIgnorado[];
  erro?: string;
}

const SQL_NOMUS_FORMA_ATIVA = `
SELECT fp.id AS id, fp.nome AS nome
FROM formapagamento fp
WHERE fp.id = ?
  AND IFNULL(fp.ativo, 1) = 1
  AND TRIM(IFNULL(fp.nome, '')) <> ''
LIMIT 1
`;

const SQL_NOMUS_FORMAS = `
SELECT fp.id AS id, fp.nome AS nome
FROM formapagamento fp
WHERE IFNULL(fp.ativo, 1) = 1
  AND TRIM(IFNULL(fp.nome, '')) <> ''
ORDER BY fp.nome
LIMIT 300
`;

const SQL_NOMUS_FORMA_ATUAL = `
SELECT af.idFormaPagamento AS idFormaPagamento
FROM agendamentofinanceiro af
WHERE af.id = ?
  AND af.discriminador = 'P'
  AND af.idEmpresa IN (1, 2)
  AND af.idPedidoCompra IS NULL
  AND NOT EXISTS (
    SELECT 1
    FROM lancamentofinanceiro lf
    WHERE COALESCE(lf.idAgendamentoPagamento, lf.idAgendamentoRecebimento) = af.id
      AND lf.dataLancamento IS NOT NULL
  )
LIMIT 1
`;

const SQL_UPDATE_NOMUS_FORMA = `
UPDATE agendamentofinanceiro af
SET af.idFormaPagamento = ?
WHERE af.id = ?
  AND af.discriminador = 'P'
  AND af.idEmpresa IN (1, 2)
  AND af.idPedidoCompra IS NULL
  AND NOT EXISTS (
    SELECT 1
    FROM lancamentofinanceiro lf
    WHERE COALESCE(lf.idAgendamentoPagamento, lf.idAgendamentoRecebimento) = af.id
      AND lf.dataLancamento IS NOT NULL
  )
`;

async function listarFormasNomus(): Promise<{ formas: FormaPagamentoOpcao[]; erro?: string }> {
  if (!isNomusEnabled()) return { formas: [], erro: 'Nomus não configurado' };
  try {
    const [rows] = await executarQueryNomus<Record<string, unknown>[]>(SQL_NOMUS_FORMAS, []);
    const list: Record<string, unknown>[] = Array.isArray(rows) ? rows : [];
    return {
      formas: list
        .map((r) => ({ id: String(toNum(r.id)), nome: texto(r.nome) ?? '' }))
        .filter((c) => Number(c.id) > 0 && c.nome),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { formas: [], erro: msg };
  }
}

export async function listarFormasPagamentoDiario(
  origem: 'Nomus' | 'Shop9',
): Promise<{ formas: FormaPagamentoOpcao[]; erro?: string }> {
  if (origem === 'Nomus') return listarFormasNomus();
  const porNome = new Map<string, FormaPagamentoOpcao>();
  for (const forma of formasPagamentoShop9Diario()) {
    porNome.set(forma.nome.trim().toLocaleLowerCase('pt-BR'), forma);
  }
  const nomus = await listarFormasNomus();
  for (const forma of nomus.formas) {
    const chave = forma.nome.trim().toLocaleLowerCase('pt-BR');
    if (!porNome.has(chave)) porNome.set(chave, { id: forma.nome.trim(), nome: forma.nome.trim() });
  }
  return {
    formas: [...porNome.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
    erro: nomus.erro,
  };
}

async function definirFormaNomus(
  ids: number[],
  idFormaPagamento: number,
): Promise<DefinirFormaPagamentoResultado> {
  const idTexto = String(idFormaPagamento);
  const vazio = (erro?: string): DefinirFormaPagamentoResultado => ({
    origem: 'Nomus',
    idFormaPagamento: idTexto,
    nomeForma: '',
    atualizados: 0,
    ignorados: [],
    erro,
  });
  const pool = getNomusPool();
  if (!pool || !isNomusEnabled()) return vazio('Nomus não configurado');
  const connection = await pool.getConnection();
  const ignorados: ReprogramarVencimentoIgnorado[] = [];
  let atualizados = 0;
  try {
    const [formaRows] = await connection.query(SQL_NOMUS_FORMA_ATIVA, [idFormaPagamento]);
    const forma = Array.isArray(formaRows)
      ? (formaRows[0] as Record<string, unknown> | undefined)
      : undefined;
    const nomeForma = texto(forma?.nome);
    if (!forma || !nomeForma) {
      return vazio('Forma de pagamento inexistente ou inativa no Nomus.');
    }
    await connection.beginTransaction();
    for (const id of ids) {
      const [result] = await connection.execute(SQL_UPDATE_NOMUS_FORMA, [idFormaPagamento, id]);
      let affected = (result as ResultSetHeader).affectedRows ?? 0;
      if (affected === 0) {
        const [again] = await connection.query(SQL_NOMUS_FORMA_ATUAL, [id]);
        const row = Array.isArray(again) ? (again[0] as Record<string, unknown> | undefined) : undefined;
        if (row && toNum(row.idFormaPagamento) === idFormaPagamento) affected = 1;
      }
      if (affected > 0) atualizados += 1;
      else ignorados.push({ origem: 'Nomus', id, motivo: MOTIVO_IGNORADO });
    }
    await connection.commit();
    return { origem: 'Nomus', idFormaPagamento: idTexto, nomeForma, atualizados, ignorados };
  } catch (err) {
    try {
      await connection.rollback();
    } catch {
      /* rollback best-effort */
    }
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[diarioContasPagar] forma Nomus:', msg);
    return vazio(msg);
  } finally {
    connection.release();
  }
}

async function definirFormaShop9(
  ids: number[],
  codigoForma: string,
  usuario: string,
): Promise<DefinirFormaPagamentoResultado> {
  const forma = formaPagamentoShop9Diario(codigoForma);
  const vazio = (erro?: string): DefinirFormaPagamentoResultado => ({
    origem: 'Shop9',
    idFormaPagamento: forma?.id ?? codigoForma,
    nomeForma: forma?.nome ?? '',
    atualizados: 0,
    ignorados: [],
    erro,
  });
  if (!forma) return vazio('Forma de pagamento inexistente no Shop9.');
  if (!isShop9Enabled()) return vazio('Shop9 não configurado');
  const pool = await getShop9Pool();
  if (!pool) return vazio('Shop9: falha ao conectar');

  const elegiveis: number[] = [];
  const ignorados: ReprogramarVencimentoIgnorado[] = [];
  for (const ordem of ids) {
    const leitura = pool.request();
    leitura.input('ordem', sql.Int, ordem);
    const found = await leitura.query(SQL_SHOP9_ELEGIVEL);
    if ((found.recordset?.length ?? 0) > 0) elegiveis.push(ordem);
    else ignorados.push({ origem: 'Shop9', id: ordem, motivo: MOTIVO_IGNORADO });
  }

  try {
    await garantirTabelaFormaShop9();
    for (const ordem of elegiveis) {
      await prisma.$executeRawUnsafe(
        `INSERT INTO diario_shop9_forma_pagamento
           (ordem_financeira, codigo_forma, nome_forma, usuario, atualizado_em, criado_em)
         VALUES (?, ?, ?, ?, datetime('now'), datetime('now'))
         ON CONFLICT(ordem_financeira) DO UPDATE SET
           codigo_forma = excluded.codigo_forma,
           nome_forma = excluded.nome_forma,
           usuario = excluded.usuario,
           atualizado_em = datetime('now')`,
        ordem,
        forma.id,
        forma.nome,
        usuario,
      );
    }
    return {
      origem: 'Shop9',
      idFormaPagamento: forma.id,
      nomeForma: forma.nome,
      atualizados: elegiveis.length,
      ignorados,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[diarioContasPagar] forma Shop9 local:', msg);
    return vazio(msg);
  }
}

/**
 * Nomus: UPDATE só em agendamentofinanceiro.idFormaPagamento, no título em aberto.
 * Shop9: não escreve em Financeiro_Contas; grava a forma neste projeto.
 * A seleção precisa ser de uma única origem.
 */
export async function definirFormaPagamentoDiario(params: {
  idFormaPagamento: string;
  itens: ReprogramarVencimentoItem[];
  usuario: string;
}): Promise<DefinirFormaPagamentoResultado> {
  const origens = new Set(params.itens.map((i) => i.origem));
  const vazio = (erro: string): DefinirFormaPagamentoResultado => ({
    origem: params.itens[0]?.origem === 'Shop9' ? 'Shop9' : 'Nomus',
    idFormaPagamento: params.idFormaPagamento,
    nomeForma: '',
    atualizados: 0,
    ignorados: [],
    erro,
  });
  if (origens.size !== 1) return vazio('Selecione títulos de uma só origem.');
  const origem = params.itens[0]?.origem;
  if (origem === 'Nomus') {
    const id = Number(params.idFormaPagamento);
    if (!Number.isInteger(id) || id <= 0) return vazio('Selecione uma forma de pagamento.');
    return definirFormaNomus(idsUnicos(params.itens, 'Nomus'), id);
  }
  return definirFormaShop9(idsUnicos(params.itens, 'Shop9'), params.idFormaPagamento, params.usuario);
}
