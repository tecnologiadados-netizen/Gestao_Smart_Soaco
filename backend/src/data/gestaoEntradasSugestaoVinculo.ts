/**
 * Notas destinadas sem documento e os pedidos que a descrição, o CNPJ
 * ou o código no fornecedor aproximam da nota.
 */

import { getNomusPool, isNomusEnabled, nomusQueryWithRetry } from '../config/nomusDb.js';
import { formatSqlDateYmd } from './dfcDateUtils.js';
import {
  RECEBIMENTO_ID_EMPRESA_SO_ACO,
  RECEBIMENTO_IDS_TIPO_PRE_ENTRADA_SQL,
  SQL_PRE_ENTRADA_SEM_DOCUMENTO_EFETIVADO,
} from './recebimentoNomusRepository.js';
import { extrairPedidosMencionadosXml, type PedidoMencionadoXml } from './pedidosMencionadosXml.js';
import {
  extrairNotaParaBusca,
  relacaoNomeFornecedor,
  statusItemPedidoSugestao,
  sugestaoDePedidoMencionado,
  juntarSugestoes,
  pedidoAtendidoPorVinculoCompleto,
  pedidoFinalizado,
  sugerirVinculos,
  type ItemNotaBusca,
  type ItemComparado,
  type ItemPedidoBusca,
  type PedidoBusca,
  type SinalBusca,
  type StatusPedidoSugestao,
  type SugestaoVinculo,
  type VinculoFornecedor,
} from './sugestaoVinculoPedido.js';

/**
 * Nomus grava a manifestação da NF destinada assim:
 * 1 Confirmação, 2 Conhecimento, 3 Desconhecimento, 4 Operação não realizada.
 * Conhecimento é a ciência da operação. Nesta rotina, a nota com esse código
 * não pede documento de entrada.
 */
export const MANIFESTACAO_CONHECIMENTO = 2;

export function conhecimentoDeclarado(manifestacao: number | null | undefined): boolean {
  return manifestacao === MANIFESTACAO_CONHECIMENTO;
}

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
  conhecimentoDeclarado: boolean;
};

export type GradeSugestaoVinculo = {
  dataInicio: string;
  dataFim: string;
  notasDestinadas: number;
  notasSemDocumento: number;
  notasComSugestao: number;
  notasConhecimentoDeclarado: number;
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
  n.xml AS xml,
  n.manifestacao AS manifestacao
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
  tt.vNF AS valorPedido,
  COALESCE(NULLIF(TRIM(u.nome), ''), NULLIF(TRIM(f.nome), ''), NULLIF(TRIM(pes.nome), '')) AS comprador,
  ipc.id AS idItem,
  ipc.status AS status,
  ipc.liberado AS liberado,
  ipc.qtde AS qtde,
  IFNULL(ipc.qtdeAtendida, 0) AS qtdeAtendida,
  ipc.precoUnitario AS precoUnitario,
  COALESCE(ipc.valorTotalComDesconto, ipc.valorTotal, 0) AS valorTotal,
  NULLIF(TRIM(prod.descricao), '') AS descricao,
  NULLIF(TRIM(COALESCE(NULLIF(TRIM(um.abreviatura), ''), um.nome)), '') AS unidade,
  NULLIF(TRIM(cpe.codigo), '') AS codigoFornecedor
FROM itempedidocompra ipc
INNER JOIN pedidocompra pc ON pc.id = ipc.idPedidoCompra
LEFT JOIN totaltributacao tt ON tt.id = pc.idTotalTributacao
INNER JOIN produto prod ON prod.id = ipc.idProduto
LEFT JOIN unidademedida um ON um.id = ipc.idUnidadeMedida
LEFT JOIN pessoa forn ON forn.id = pc.idFornecedor
LEFT JOIN usuario u ON u.id = pc.idComprador
LEFT JOIN funcionario f ON f.id = u.idFuncionario
LEFT JOIN pessoa pes ON pes.id = pc.idComprador
LEFT JOIN codigoprodutoexterno cpe
  ON cpe.idProduto = ipc.idProduto AND cpe.idPessoa = pc.idFornecedor
WHERE __FILTRO__
  AND ipc.status IN (2, 3, 4)
`.trim();

const SQL_VINCULOS = `
SELECT
  rel.idItemPedidoCompra AS idItem,
  SUM(ide.qtde) AS qtdeVinculada
FROM itemdocumentoestoque_itempedidocompra rel
INNER JOIN itemdocumentoestoque ide ON ide.id = rel.idItemDocumentoEstoque
INNER JOIN documentoestoque de ON de.id = ide.idDocumentoEstoque
WHERE rel.idItemPedidoCompra IN (__LISTA__)
  AND (
    de.idTipoMovimentacao IN (11, 111, 112, 113, 114, 115, 116)
    OR (
      de.idTipoMovimentacao IN (${RECEBIMENTO_IDS_TIPO_PRE_ENTRADA_SQL})
      AND ${SQL_PRE_ENTRADA_SEM_DOCUMENTO_EFETIVADO}
    )
  )
GROUP BY rel.idItemPedidoCompra
`.trim();

const SQL_CABECALHOS = `
SELECT
  pc.id AS idPedido,
  NULLIF(TRIM(forn.nome), '') AS nomeFornecedor,
  tt.vNF AS valorPedido
FROM pedidocompra pc
INNER JOIN pessoa forn ON forn.id = pc.idFornecedor
LEFT JOIN totaltributacao tt ON tt.id = pc.idTotalTributacao
WHERE pc.dataEmissao >= DATE_SUB(?, INTERVAL 24 MONTH)
  AND EXISTS (
    SELECT 1
    FROM itempedidocompra ipc
    WHERE ipc.idPedidoCompra = pc.id
      AND ipc.status IN (2, 3, 4)
  )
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
  conhecimentoDeclarado: boolean;
};

type PedidoMontado = PedidoBusca & { cnpj: string | null };

function toInt(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
}

function toIntOrNull(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : null;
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

function totaisProximos(a: number | null, b: number | null, fracao: number): boolean {
  if (a == null || b == null || !Number.isFinite(a) || !Number.isFinite(b)) return false;
  const base = Math.max(Math.abs(a), Math.abs(b));
  if (base <= 0.05) return true;
  return Math.abs(a - b) / base <= fracao;
}

function vinculoDoFornecedor(
  nota: { cnpj: string | null; nomeFornecedor: string | null; valor: number | null },
  pedido: { cnpj: string | null; nomeFornecedor: string | null; valorTotal?: number | null },
): VinculoFornecedor | null {
  if (nota.cnpj && pedido.cnpj && nota.cnpj === pedido.cnpj) return 'cnpj';
  const relacao = relacaoNomeFornecedor(nota.nomeFornecedor, pedido.nomeFornecedor);
  if (relacao === 'igual' || relacao === 'contem') return 'nome';
  if (relacao === 'token' && totaisProximos(nota.valor, pedido.valorTotal ?? null, 0.02)) return 'nome_total';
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
  if (atual.valorTotal == null && pedido.valorTotal != null) atual.valorTotal = pedido.valorTotal;
}

function montarPedidos(rows: Record<string, unknown>[]): PedidoMontado[] {
  const porPedido = new Map<number, PedidoMontado>();
  const porItem = new Map<number, ItemPedidoBusca>();
  for (const row of rows) {
    const idPedido = toInt(row.idPedido);
    const idItem = toInt(row.idItem);
    const status = statusItemPedidoSugestao(toInt(row.status), toInt(row.liberado) === 1);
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
        valorTotal: toValor(row.valorPedido),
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
        qtdeAtendida: toNum(row.qtdeAtendida),
        valorUnitario: toNum(row.precoUnitario),
        valorTotal: toNum(row.valorTotal),
        unidade: strOrNull(row.unidade),
      };
      porItem.set(idItem, item);
      pedido.itens.push(item);
    }
    const codigo = strOrNull(row.codigoFornecedor);
    if (codigo && !item.codigosFornecedor.includes(codigo)) item.codigosFornecedor.push(codigo);
  }
  return [...porPedido.values()];
}

async function aplicarVinculos(pedidos: PedidoMontado[]): Promise<void> {
  const ids = [...new Set(pedidos.flatMap((pedido) => pedido.itens.map((item) => item.idItem)))];
  if (ids.length === 0) return;
  const rows = await queryIn(SQL_VINCULOS, '__LISTA__', ids);
  const porItem = new Map<number, number>();
  for (const row of rows) {
    const idItem = toInt(row.idItem);
    if (idItem > 0) porItem.set(idItem, toNum(row.qtdeVinculada));
  }
  for (const pedido of pedidos) {
    for (const item of pedido.itens) {
      const vinculada = porItem.get(item.idItem) ?? 0;
      item.qtdeVinculada = vinculada;
      item.qtdeAtendida = Math.max(item.qtdeAtendida ?? 0, vinculada);
    }
  }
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
        conhecimentoDeclarado: conhecimentoDeclarado(toIntOrNull(row.manifestacao)),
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

    const [cabecalhos] = await nomusQueryWithRetry<Record<string, unknown>[]>(pool, SQL_CABECALHOS, [
      params.dataInicio,
    ]);
    const idsPorNota = new Map<number, Set<number>>();
    const idsNome = new Set<number>();
    for (const nota of notas) {
      const ids = new Set<number>();
      for (const row of Array.isArray(cabecalhos) ? cabecalhos : []) {
        const idPedido = toInt(row.idPedido);
        if (idPedido <= 0) continue;
        const relacao = relacaoNomeFornecedor(nota.nomeFornecedor, strOrNull(row.nomeFornecedor));
        const serve =
          relacao === 'igual' ||
          relacao === 'contem' ||
          (relacao === 'token' && totaisProximos(nota.valor, toValor(row.valorPedido), 0.02));
        if (!serve) continue;
        ids.add(idPedido);
        idsNome.add(idPedido);
      }
      idsPorNota.set(nota.idDestinada, ids);
    }
    const faltantes = [...idsNome].filter((id) => !pedidos.has(id));
    for (const pedido of montarPedidos(
      await queryIn(SQL_ITENS.replace('__FILTRO__', 'pc.id IN (__LISTA__)'), '__LISTA__', faltantes),
    )) {
      fundirPedido(pedidos, pedido);
    }

    await aplicarVinculos([...pedidos.values()]);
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
    const pedidosMencionados = montarPedidos(
      await queryIn(
        SQL_ITENS.replace(
          '__FILTRO__',
          `UPPER(REPLACE(REPLACE(REPLACE(TRIM(pc.nome), ' ', ''), '-', ''), '.', '')) IN (__LISTA__)`,
        ),
        '__LISTA__',
        nomesMencionados,
      ),
    );
    await aplicarVinculos(pedidosMencionados);
    for (const pedido of pedidosMencionados) {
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
      if (nota.conhecimentoDeclarado) {
        linhas.push({
          idDestinada: nota.idDestinada,
          numero: nota.numero,
          serie: nota.serie,
          nomeFornecedor: nota.nomeFornecedor,
          cnpj: nota.cnpj,
          dataEmissao: nota.dataEmissao,
          valor: nota.valor,
          itens: nota.itens,
          sugestoes: [],
          conhecimentoDeclarado: true,
        });
        continue;
      }
      const candidatos = new Map<number, PedidoMontado>();
      for (const pedido of nota.cnpj ? (pedidosPorCnpj.get(nota.cnpj) ?? []) : []) candidatos.set(pedido.idPedido, pedido);
      for (const item of nota.itens) {
        const chave = String(item.codigo ?? '').trim().toUpperCase();
        if (chave.length < 3) continue;
        for (const pedido of pedidosPorCodigo.get(chave) ?? []) candidatos.set(pedido.idPedido, pedido);
      }
      for (const idPedido of idsPorNota.get(nota.idDestinada) ?? []) {
        const pedido = pedidos.get(idPedido);
        if (pedido) candidatos.set(pedido.idPedido, pedido);
      }
      const notaBusca = { dataEmissao: nota.dataEmissao, valor: nota.valor, itens: nota.itens };
      const busca =
        nota.itens.length === 0
          ? []
          : sugerirVinculos(
              notaBusca,
              [...candidatos.values()].map((pedido) => {
                const vinculo = vinculoDoFornecedor(nota, pedido);
                return { ...pedido, mesmoFornecedor: vinculo != null, vinculoFornecedor: vinculo ?? undefined };
              }),
            );
      const citados: SugestaoVinculo[] = [];
      const idsCitados = new Set<number>();
      for (const mencionado of nota.mencionados) {
        const pedido = porNome.get(chaveNome(mencionado.nome));
        if (!pedido || idsCitados.has(pedido.idPedido)) continue;
        if (pedidoFinalizado(pedido) || pedidoAtendidoPorVinculoCompleto(pedido)) continue;
        idsCitados.add(pedido.idPedido);
        const vinculo = vinculoDoFornecedor(nota, pedido);
        citados.push(
          sugestaoDePedidoMencionado(notaBusca, {
            ...pedido,
            mesmoFornecedor: vinculo != null,
            vinculoFornecedor: vinculo ?? undefined,
          }),
        );
      }
      const sugestoes = juntarSugestoes(citados, busca);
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
        conhecimentoDeclarado: false,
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
        notasComSugestao: linhas.filter((linha) => !linha.conhecimentoDeclarado && linha.sugestoes.length > 0).length,
        notasConhecimentoDeclarado: linhas.filter((linha) => linha.conhecimentoDeclarado).length,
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
