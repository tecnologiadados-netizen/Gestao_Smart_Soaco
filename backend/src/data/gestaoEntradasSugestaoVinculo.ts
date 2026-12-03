/**
 * Notas destinadas sem documento e os pedidos que a descrição, o CNPJ
 * ou o código no fornecedor aproximam da nota.
 */

import { getNomusPool, isNomusEnabled, nomusQueryWithRetry } from '../config/nomusDb.js';
import { formatSqlDateYmd } from './dfcDateUtils.js';
import { RECEBIMENTO_ID_EMPRESA_SO_ACO } from './recebimentoNomusRepository.js';
import { extrairPedidosMencionadosXml, type PedidoMencionadoXml } from './pedidosMencionadosXml.js';
import {
  extrairNotaParaBusca,
  sugestaoDePedidoMencionado,
  sugerirVinculos,
  type ItemNotaBusca,
  type ItemComparado,
  type ItemPedidoBusca,
  type PedidoBusca,
  type SinalBusca,
  type StatusPedidoSugestao,
  type SugestaoVinculo,
} from './sugestaoVinculoPedido.js';

export type LinhaSugestaoVinculo = {
  idDestinada: number;
  numero: string;
  serie: string | null;
  nomeFornecedor: string | null;
  cnpj: string | null;
  dataEmissao: string | null;
  valor: number | null;
  itens: ItemNotaBusca[];
  sugestoes: SugestaoVinculo[];
};

export type GradeSugestaoVinculo = {
  dataInicio: string;
  dataFim: string;
  notasDestinadas: number;
  notasSemDocumento: number;
  notasComSugestao: number;
  linhas: LinhaSugestaoVinculo[];
};

const SQL_TOTAL_DESTINADAS = `
SELECT COUNT(*) AS total
FROM nfedestinadaimportada n
WHERE n.idEmpresa = ${RECEBIMENTO_ID_EMPRESA_SO_ACO}
  AND DATE(n.dataHoraEmissao) BETWEEN ? AND ?
`.trim();

const SQL_TOTAL = `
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
ORDER BY n.dataHoraEmissao DESC, n.id DESC
`.trim();

const SQL_FORNECEDORES = `
SELECT
  id,
  REPLACE(REPLACE(REPLACE(REPLACE(IFNULL(cnpjCpf, ''), '.', ''), '/', ''), '-', ''), ' ', '') AS cnpj
FROM pessoa
WHERE REPLACE(REPLACE(REPLACE(REPLACE(IFNULL(cnpjCpf, ''), '.', ''), '/', ''), '-', ''), ' ', '') IN (__CNPJS__)
`.trim();

const SQL_ITENS = `
SELECT
  pc.id AS idPedido,
  TRIM(pc.nome) AS nome,
  DATE(pc.dataEmissao) AS dataEmissao,
  NULLIF(TRIM(forn.nome), '') AS nomeFornecedor,
  REPLACE(REPLACE(REPLACE(REPLACE(IFNULL(forn.cnpjCpf, ''), '.', ''), '/', ''), '-', ''), ' ', '') AS cnpj,
  COALESCE(NULLIF(TRIM(u.nome), ''), NULLIF(TRIM(f.nome), ''), NULLIF(TRIM(pes.nome), '')) AS comprador,
  ipc.id AS idItem,
  ipc.status AS status,
  ipc.qtde AS qtde,
  ipc.precoUnitario AS precoUnitario,
  COALESCE(ipc.valorTotalComDesconto, ipc.valorTotal, 0) AS valorTotal,
  NULLIF(TRIM(prod.descricao), '') AS descricao,
  NULLIF(TRIM(cpe.codigo), '') AS codigoFornecedor
FROM itempedidocompra ipc
INNER JOIN pedidocompra pc ON pc.id = ipc.idPedidoCompra
INNER JOIN produto prod ON prod.id = ipc.idProduto
LEFT JOIN pessoa forn ON forn.id = pc.idFornecedor
LEFT JOIN usuario u ON u.id = pc.idComprador
LEFT JOIN funcionario f ON f.id = u.idFuncionario
LEFT JOIN pessoa pes ON pes.id = pc.idComprador
LEFT JOIN codigoprodutoexterno cpe
  ON cpe.idProduto = ipc.idProduto AND cpe.idPessoa = pc.idFornecedor
WHERE __FILTRO__
  AND ipc.status IN (2, 3, 4)
`.trim();

type NotaPronta = {
  idDestinada: number;
  numero: string;
  serie: string | null;
  nomeFornecedor: string | null;
  cnpj: string | null;
  dataEmissao: string | null;
  valor: number | null;
  itens: ReturnType<typeof extrairNotaParaBusca>['itens'];
  mencionados: PedidoMencionadoXml[];
};

type PedidoMontado = PedidoBusca & { cnpj: string | null };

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

function toNum(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function soDigitos(valor: string | null | undefined): string {
  return String(valor ?? '').replace(/\D/g, '');
}

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

function statusDe(codigo: number): StatusPedidoSugestao | null {
  if (codigo === 1) return 'atendido_totalmente';
  if (codigo === 2) return 'liberado';
  if (codigo === 3) return 'aguardando_liberacao';
  if (codigo === 4) return 'atendido_parcialmente';
  if (codigo === 5) return 'atendido_com_corte';
  if (codigo === 6) return 'cancelado';
  return null;
}

function chaveNome(nome: string): string {
  return nome.toUpperCase().replace(/[\s.\-]/g, '');
}

async function queryIn(sqlBase: string, marcador: string, valores: Array<string | number>): Promise<Record<string, unknown>[]> {
  const pool = getNomusPool();
  if (!pool || valores.length === 0) return [];
  const saida: Record<string, unknown>[] = [];
  for (const parte of chunk(valores, 150)) {
    const sql = sqlBase.replace(marcador, parte.map(() => '?').join(', '));
    const [rows] = await nomusQueryWithRetry<Record<string, unknown>[]>(pool, sql, parte);
    saida.push(...(Array.isArray(rows) ? rows : []));
  }
  return saida;
}

function fundirPedido(destino: Map<number, PedidoMontado>, pedido: PedidoMontado) {
  const atual = destino.get(pedido.idPedido);
  if (!atual) {
    destino.set(pedido.idPedido, pedido);
    return;
  }
  const porItem = new Map(atual.itens.map((item) => [item.idItem, item]));
  for (const item of pedido.itens) {
    const existe = porItem.get(item.idItem);
    if (!existe) {
      atual.itens.push(item);
      continue;
    }
    for (const codigo of item.codigosFornecedor) {
      if (!existe.codigosFornecedor.includes(codigo)) existe.codigosFornecedor.push(codigo);
    }
  }
}

function montarPedidos(rows: Record<string, unknown>[]): PedidoMontado[] {
  const porPedido = new Map<number, PedidoMontado>();
  const porItem = new Map<number, ItemPedidoBusca>();
  for (const row of rows) {
    const idPedido = toInt(row.idPedido);
    const idItem = toInt(row.idItem);
    const status = statusDe(toInt(row.status));
    const descricao = strOrNull(row.descricao);
    if (idPedido <= 0 || idItem <= 0 || !status || !descricao) continue;
    let pedido = porPedido.get(idPedido);
    if (!pedido) {
      pedido = {
        idPedido,
        nome: strOrNull(row.nome) || `PC${idPedido}`,
        dataEmissao: formatSqlDateYmd(row.dataEmissao),
        nomeFornecedor: strOrNull(row.nomeFornecedor),
        comprador: strOrNull(row.comprador),
        mesmoFornecedor: false,
        cnpj: soDigitos(strOrNull(row.cnpj)) || null,
        itens: [],
      };
      porPedido.set(idPedido, pedido);
    }
    let item = porItem.get(idItem);
    if (!item) {
      item = {
        idItem,
        status,
        codigosFornecedor: [],
        descricao,
        quantidade: toNum(row.qtde),
        valorUnitario: toNum(row.precoUnitario),
        valorTotal: toNum(row.valorTotal),
      };
      porItem.set(idItem, item);
      pedido.itens.push(item);
    }
    const codigo = strOrNull(row.codigoFornecedor);
    if (codigo && !item.codigosFornecedor.includes(codigo)) item.codigosFornecedor.push(codigo);
  }
  return [...porPedido.values()];
}

export async function querySugestaoVinculoDestinadas(params: {
  dataInicio: string;
  dataFim: string;
}): Promise<{ data?: GradeSugestaoVinculo; erro?: string }> {
  if (!isNomusEnabled()) return { erro: 'NOMUS_DB_URL não configurado' };
  const pool = getNomusPool();
  if (!pool) return { erro: 'NOMUS_DB_URL não configurado' };
  try {
    const [[destinadas], [totais]] = await Promise.all([
      nomusQueryWithRetry<Record<string, unknown>[]>(pool, SQL_TOTAL_DESTINADAS, [params.dataInicio, params.dataFim]),
      nomusQueryWithRetry<Record<string, unknown>[]>(pool, SQL_TOTAL, [params.dataInicio, params.dataFim]),
    ]);
    const notasDestinadas = toInt(Array.isArray(destinadas) ? destinadas[0]?.total : 0);
    const notasSemDocumento = toInt(Array.isArray(totais) ? totais[0]?.total : 0);
    const [rows] = await nomusQueryWithRetry<Record<string, unknown>[]>(pool, SQL_NOTAS, [
      params.dataInicio,
      params.dataFim,
    ]);
    const notas: NotaPronta[] = [];
    const cnpjs = new Set<string>();
    const codigos = new Set<string>();
    for (const row of Array.isArray(rows) ? rows : []) {
      const idDestinada = toInt(row.idDestinada);
      const numero = strOrNull(row.numero);
      if (idDestinada <= 0 || !numero) continue;
      const extraido = extrairNotaParaBusca(xmlTexto(row.xml));
      if (extraido.cnpj) cnpjs.add(extraido.cnpj);
      for (const item of extraido.itens) {
        const codigo = String(item.codigo ?? '').trim();
        if (codigo.length >= 3) codigos.add(codigo);
      }
      notas.push({
        idDestinada,
        numero,
        serie: strOrNull(row.serie),
        nomeFornecedor: strOrNull(row.nomeFornecedor),
        cnpj: extraido.cnpj,
        dataEmissao: formatSqlDateYmd(row.dataEmissao),
        valor: toValor(row.valor),
        itens: extraido.itens,
        mencionados: extrairPedidosMencionadosXml(xmlTexto(row.xml)),
      });
    }

    const fornecedores = await queryIn(SQL_FORNECEDORES, '__CNPJS__', [...cnpjs]);
    const idPorCnpj = new Map<string, number[]>();
    for (const row of fornecedores) {
      const id = toInt(row.id);
      const cnpj = soDigitos(strOrNull(row.cnpj));
      if (id <= 0 || cnpj.length !== 14) continue;
      const lista = idPorCnpj.get(cnpj) ?? [];
      lista.push(id);
      idPorCnpj.set(cnpj, lista);
    }
    const idsFornecedor = [...new Set([...idPorCnpj.values()].flat())];
    const porFornecedor = montarPedidos(
      await queryIn(SQL_ITENS.replace('__FILTRO__', 'pc.idFornecedor IN (__LISTA__)'), '__LISTA__', idsFornecedor)
    );
    const porCodigo = montarPedidos(
      await queryIn(SQL_ITENS.replace('__FILTRO__', 'cpe.codigo IN (__LISTA__)'), '__LISTA__', [...codigos])
    );
    const pedidos = new Map<number, PedidoMontado>();
    for (const pedido of [...porFornecedor, ...porCodigo]) fundirPedido(pedidos, pedido);
    const lista = [...pedidos.values()];
    const pedidosPorCnpj = new Map<string, PedidoMontado[]>();
    const pedidosPorCodigo = new Map<string, PedidoMontado[]>();
    for (const pedido of lista) {
      if (pedido.cnpj) {
        const doCnpj = pedidosPorCnpj.get(pedido.cnpj) ?? [];
        doCnpj.push(pedido);
        pedidosPorCnpj.set(pedido.cnpj, doCnpj);
      }
      for (const item of pedido.itens) {
        for (const codigo of item.codigosFornecedor) {
          const chave = codigo.trim().toUpperCase();
          const doCodigo = pedidosPorCodigo.get(chave) ?? [];
          if (!doCodigo.includes(pedido)) doCodigo.push(pedido);
          pedidosPorCodigo.set(chave, doCodigo);
        }
      }
    }

    const nomesMencionados = [
      ...new Set(notas.flatMap((nota) => nota.mencionados.map((pedido) => chaveNome(pedido.nome)))),
    ].filter((nome) => /^PC\d{4,7}$/.test(nome));
    const porNome = new Map<string, PedidoMontado>();
    for (const pedido of montarPedidos(
      await queryIn(
        SQL_ITENS.replace('__FILTRO__', `UPPER(REPLACE(REPLACE(REPLACE(TRIM(pc.nome), ' ', ''), '-', ''), '.', '')) IN (__LISTA__)`).replace(
          'AND ipc.status IN (2, 3, 4)',
          'AND ipc.status <> 6',
        ),
        '__LISTA__',
        nomesMencionados,
      ),
    )) {
      const chave = chaveNome(pedido.nome);
      const atual = porNome.get(chave);
      const dataNova = pedido.dataEmissao ?? '';
      const dataAtual = atual?.dataEmissao ?? '';
      if (!atual || dataNova > dataAtual || (dataNova === dataAtual && pedido.idPedido > atual.idPedido)) {
        porNome.set(chave, pedido);
      }
    }

    const linhas: LinhaSugestaoVinculo[] = [];
    for (const nota of notas) {
      const candidatos = new Map<number, PedidoMontado>();
      for (const pedido of nota.cnpj ? (pedidosPorCnpj.get(nota.cnpj) ?? []) : []) candidatos.set(pedido.idPedido, pedido);
      for (const item of nota.itens) {
        const chave = String(item.codigo ?? '').trim().toUpperCase();
        if (chave.length < 3) continue;
        for (const pedido of pedidosPorCodigo.get(chave) ?? []) candidatos.set(pedido.idPedido, pedido);
      }
      const busca =
        nota.itens.length === 0
          ? []
          : sugerirVinculos(
              { dataEmissao: nota.dataEmissao, itens: nota.itens },
              [...candidatos.values()].map((pedido) => ({
                ...pedido,
                mesmoFornecedor: nota.cnpj != null && pedido.cnpj === nota.cnpj,
              }))
            );
      const citados: SugestaoVinculo[] = [];
      const idsCitados = new Set<number>();
      for (const mencionado of nota.mencionados) {
        const pedido = porNome.get(chaveNome(mencionado.nome));
        if (!pedido || idsCitados.has(pedido.idPedido)) continue;
        idsCitados.add(pedido.idPedido);
        citados.push(
          sugestaoDePedidoMencionado(
            { dataEmissao: nota.dataEmissao, itens: nota.itens },
            { ...pedido, mesmoFornecedor: nota.cnpj != null && pedido.cnpj === nota.cnpj },
          ),
        );
      }
      const sugestoes = [...citados, ...busca.filter((item) => !idsCitados.has(item.idPedido))];
      linhas.push({
        idDestinada: nota.idDestinada,
        numero: nota.numero,
        serie: nota.serie,
        nomeFornecedor: nota.nomeFornecedor,
        cnpj: nota.cnpj,
        dataEmissao: nota.dataEmissao,
        valor: nota.valor,
        itens: nota.itens,
        sugestoes,
      });
    }
    linhas.sort(
      (a, b) =>
        (b.dataEmissao ?? '').localeCompare(a.dataEmissao ?? '') ||
        a.numero.localeCompare(b.numero, 'pt-BR')
    );

    return {
      data: {
        dataInicio: params.dataInicio,
        dataFim: params.dataFim,
        notasDestinadas,
        notasSemDocumento,
        notasComSugestao: linhas.filter((linha) => linha.sugestoes.length > 0).length,
        linhas,
      },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[gestaoEntradasSugestaoVinculo]', msg);
    return { erro: 'Falha ao sugerir os pedidos das notas destinadas.' };
  }
}

export type { ItemComparado, SinalBusca, StatusPedidoSugestao, SugestaoVinculo };
