/**
 * Notas destinadas importadas, ainda sem documento, e o pedido que o fornecedor
 * escreveu no XML. O pedido é cruzado com pedidocompra pelo nome (PC + número).
 */

import { getNomusPool, isNomusEnabled, nomusQueryWithRetry } from '../config/nomusDb.js';
import { formatSqlDateYmd } from './dfcDateUtils.js';
import {
  extrairPedidosMencionadosXml,
  type OrigemPedidoMencionado,
} from './pedidosMencionadosXml.js';
import { RECEBIMENTO_ID_EMPRESA_SO_ACO } from './recebimentoNomusRepository.js';

export type LinhaPedidoMencionado = {
  idDestinada: number;
  numero: string;
  serie: string | null;
  nomeFornecedor: string | null;
  dataEmissao: string | null;
  valor: number | null;
  pedido: string;
  origens: OrigemPedidoMencionado[];
  idPedido: number | null;
  dataEmissaoPedido: string | null;
  fornecedorPedido: string | null;
  comprador: string | null;
};

export type GradePedidosMencionados = {
  dataInicio: string;
  dataFim: string;
  notasSemDocumento: number;
  notasComPedido: number;
  linhas: LinhaPedidoMencionado[];
};

const SQL_TOTAL_SEM_DOCUMENTO = `
SELECT COUNT(*) AS total
FROM nfedestinadaimportada n
WHERE n.idEmpresa = ${RECEBIMENTO_ID_EMPRESA_SO_ACO}
  AND DATE(n.dataHoraEmissao) BETWEEN ? AND ?
  AND (n.idDocumentoEntrada IS NULL OR n.idDocumentoEntrada = 0)
  AND (n.manifestacao IS NULL OR n.manifestacao NOT IN (3, 4))
`.trim();

const SQL_NOTAS = `
SELECT
  n.id AS idDestinada,
  TRIM(n.numero) AS numero,
  NULLIF(TRIM(n.serie), '') AS serie,
  NULLIF(TRIM(n.nomeFornecedor), '') AS nomeFornecedor,
  DATE(n.dataHoraEmissao) AS dataEmissao,
  CASE
    WHEN n.xml LIKE '%<vNF>%</vNF>%' THEN
      CAST(SUBSTRING_INDEX(SUBSTRING_INDEX(n.xml, '</vNF>', 1), '<vNF>', -1) AS DECIMAL(18,2))
    ELSE NULL
  END AS valor,
  n.xml AS xml
FROM nfedestinadaimportada n
WHERE n.idEmpresa = ${RECEBIMENTO_ID_EMPRESA_SO_ACO}
  AND DATE(n.dataHoraEmissao) BETWEEN ? AND ?
  AND (n.idDocumentoEntrada IS NULL OR n.idDocumentoEntrada = 0)
  AND (n.manifestacao IS NULL OR n.manifestacao NOT IN (3, 4))
  AND n.xml LIKE '%PC%'
ORDER BY n.dataHoraEmissao DESC, n.id DESC
`.trim();

const SQL_PEDIDOS = `
SELECT
  pc.id AS idPedido,
  TRIM(pc.nome) AS nome,
  DATE(pc.dataEmissao) AS dataEmissao,
  NULLIF(TRIM(forn.nome), '') AS nomeFornecedor,
  COALESCE(
    NULLIF(TRIM(u.nome), ''),
    NULLIF(TRIM(f.nome), ''),
    NULLIF(TRIM(p.nome), ''),
    (
      SELECT COALESCE(NULLIF(TRIM(uc.nome), ''), NULLIF(TRIM(fc.nome), ''), NULLIF(TRIM(pcot.nome), ''))
      FROM itempedidocompra ipc
      JOIN solicitacaocompraitempedidocompra scipc ON scipc.idItemPedidoCompra = ipc.id
      JOIN solicitacaocompra_itemcotacaocompra scicc
        ON scicc.idSolicitacaoCompra = scipc.idSolicitacaoCompra
      JOIN itemcotacaocompra icc ON icc.id = scicc.idItemCotacaoCompra
      JOIN cotacaocompra c ON c.id = icc.idCotacaoCompra
      LEFT JOIN usuario uc ON uc.id = c.idComprador
      LEFT JOIN funcionario fc ON fc.id = uc.idFuncionario
      LEFT JOIN pessoa pcot ON pcot.id = c.idComprador
      WHERE ipc.idPedidoCompra = pc.id
        AND COALESCE(NULLIF(TRIM(uc.nome), ''), NULLIF(TRIM(fc.nome), ''), NULLIF(TRIM(pcot.nome), '')) IS NOT NULL
      ORDER BY c.id
      LIMIT 1
    )
  ) AS nomeComprador
FROM pedidocompra pc
LEFT JOIN pessoa forn ON forn.id = pc.idFornecedor
LEFT JOIN usuario u ON u.id = pc.idComprador
LEFT JOIN funcionario f ON f.id = u.idFuncionario
LEFT JOIN pessoa p ON p.id = pc.idComprador
WHERE UPPER(REPLACE(REPLACE(REPLACE(TRIM(pc.nome), ' ', ''), '-', ''), '.', '')) IN (__NOMES__)
`.trim();

type NotaSemDocumento = {
  idDestinada: number;
  numero: string;
  serie: string | null;
  nomeFornecedor: string | null;
  dataEmissao: string | null;
  valor: number | null;
  xml: string;
};

type PedidoNomus = {
  idPedido: number;
  dataEmissao: string | null;
  fornecedor: string | null;
  comprador: string | null;
};

function toInt(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
}

function strOrNull(v: unknown): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  return s || null;
}

function xmlTexto(v: unknown): string {
  if (v == null) return '';
  if (typeof Buffer !== 'undefined' && Buffer.isBuffer(v)) return v.toString('utf8');
  return String(v);
}

function toValor(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

function chaveNome(nome: string): string {
  return nome.toUpperCase().replace(/[\s.\-]/g, '');
}

async function buscarPedidos(nomes: string[]): Promise<Map<string, PedidoNomus>> {
  const mapa = new Map<string, PedidoNomus>();
  const unicos = [...new Set(nomes.map(chaveNome).filter((nome) => /^PC\d{4,7}$/.test(nome)))];
  if (unicos.length === 0) return mapa;
  const pool = getNomusPool();
  if (!pool) return mapa;
  for (const parte of chunk(unicos, 200)) {
    const sql = SQL_PEDIDOS.replace('__NOMES__', parte.map(() => '?').join(', '));
    const [rows] = await nomusQueryWithRetry<Record<string, unknown>[]>(pool, sql, parte);
    for (const row of Array.isArray(rows) ? rows : []) {
      const idPedido = toInt(row.idPedido);
      const nome = strOrNull(row.nome);
      if (idPedido <= 0 || !nome) continue;
      const chave = chaveNome(nome);
      if (!/^PC\d{4,7}$/.test(chave)) continue;
      const candidato: PedidoNomus = {
        idPedido,
        dataEmissao: formatSqlDateYmd(row.dataEmissao),
        fornecedor: strOrNull(row.nomeFornecedor),
        comprador: strOrNull(row.nomeComprador),
      };
      const atual = mapa.get(chave);
      const dataNova = candidato.dataEmissao ?? '';
      const dataAtual = atual?.dataEmissao ?? '';
      const substitui =
        !atual || dataNova > dataAtual || (dataNova === dataAtual && candidato.idPedido > atual.idPedido);
      if (substitui) mapa.set(chave, candidato);
    }
  }
  return mapa;
}

export async function queryPedidosMencionadosDestinadas(params: {
  dataInicio: string;
  dataFim: string;
}): Promise<{ data?: GradePedidosMencionados; erro?: string }> {
  if (!isNomusEnabled()) return { erro: 'NOMUS_DB_URL não configurado' };
  const pool = getNomusPool();
  if (!pool) return { erro: 'NOMUS_DB_URL não configurado' };
  try {
    const [totais] = await nomusQueryWithRetry<Record<string, unknown>[]>(pool, SQL_TOTAL_SEM_DOCUMENTO, [
      params.dataInicio,
      params.dataFim,
    ]);
    const notasSemDocumento = toInt(Array.isArray(totais) ? totais[0]?.total : 0);
    const [rows] = await nomusQueryWithRetry<Record<string, unknown>[]>(pool, SQL_NOTAS, [
      params.dataInicio,
      params.dataFim,
    ]);
    const notas: NotaSemDocumento[] = [];
    for (const row of Array.isArray(rows) ? rows : []) {
      const idDestinada = toInt(row.idDestinada);
      const numero = strOrNull(row.numero);
      if (idDestinada <= 0 || !numero) continue;
      notas.push({
        idDestinada,
        numero,
        serie: strOrNull(row.serie),
        nomeFornecedor: strOrNull(row.nomeFornecedor),
        dataEmissao: formatSqlDateYmd(row.dataEmissao),
        valor: toValor(row.valor),
        xml: xmlTexto(row.xml),
      });
    }

    const extraidas = notas.map((nota) => ({
      nota,
      pedidos: extrairPedidosMencionadosXml(nota.xml),
    }));
    const comPedido = extraidas.filter((item) => item.pedidos.length > 0);
    const nomes = comPedido.flatMap((item) => item.pedidos.map((pedido) => pedido.nome));
    const pedidosNomus = await buscarPedidos(nomes);

    const linhas: LinhaPedidoMencionado[] = [];
    for (const item of comPedido) {
      for (const pedido of item.pedidos) {
        const achado = pedidosNomus.get(chaveNome(pedido.nome)) ?? null;
        linhas.push({
          idDestinada: item.nota.idDestinada,
          numero: item.nota.numero,
          serie: item.nota.serie,
          nomeFornecedor: item.nota.nomeFornecedor,
          dataEmissao: item.nota.dataEmissao,
          valor: item.nota.valor,
          pedido: pedido.nome,
          origens: pedido.origens,
          idPedido: achado?.idPedido ?? null,
          dataEmissaoPedido: achado?.dataEmissao ?? null,
          fornecedorPedido: achado?.fornecedor ?? null,
          comprador: achado?.comprador ?? null,
        });
      }
    }
    linhas.sort(
      (a, b) =>
        (b.dataEmissao ?? '').localeCompare(a.dataEmissao ?? '') ||
        a.numero.localeCompare(b.numero, 'pt-BR') ||
        a.pedido.localeCompare(b.pedido, 'pt-BR')
    );

    return {
      data: {
        dataInicio: params.dataInicio,
        dataFim: params.dataFim,
        notasSemDocumento,
        notasComPedido: comPedido.length,
        linhas,
      },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[gestaoEntradasPedidosMencionados]', msg);
    return { erro: 'Falha ao ler os pedidos mencionados nas notas destinadas.' };
  }
}
