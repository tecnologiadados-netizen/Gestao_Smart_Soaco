/**
 * Consultas Nomus do almoxarifado de kits (setor 45 — ALMOXARIFADO KITS - GESTÃO SMART). Somente leitura.
 */
import type { RowDataPacket } from 'mysql2';
import { getNomusPool, isNomusEnabled, nomusQueryWithRetry } from '../config/nomusDb.js';
import { termoParaPadraoLikeSql } from '../utils/textoLivreBusca.js';
import {
  EMPRESA_SO_ACO,
  SETOR_ALMOX_KITS,
  TIPO_ENTRADA_INVENTARIO,
  TIPO_SAIDA_INVENTARIO,
  numeroNomus,
} from './almoxKitsSaldo.js';

export type AlmoxKitNomusSaldo = {
  idProduto: number;
  codigo: string;
  descricao: string;
  tipoProduto: string;
  saldo: number;
};

export type AlmoxKitCadastro = {
  idProduto: number;
  codigo: string;
  descricao: string;
  tipoProduto: string;
};

export type AlmoxKitFichaItem = {
  idProduto: number;
  codigo: string;
  descricao: string;
  tipoProduto: string;
  unidadeMedida: string;
  qtdePorKit: number;
};

export type AlmoxKitRequisicaoItem = {
  id: number;
  idRequisicao: number;
  codigo: string;
  descricao: string;
  quantidade: number;
  quantidadeAtendida: number | null;
  status: number;
  statusLabel: string;
  setorSaida: string;
  setorEntrada: string;
  dataHoraCriacao: string;
  observacoes: string;
};

export type AlmoxKitMovimentoNomus = {
  id: number;
  data: string;
  codigo: string;
  descricao: string;
  quantidade: number;
  tipoNome: string;
  sentido: 'entrada' | 'saida';
  setorOrigem: string;
  setorDestino: string;
};

export type AlmoxKitSetorEstoque = {
  id: number;
  codigo: string;
  nome: string;
};

function poolOuNulo() {
  const pool = getNomusPool();
  if (!pool || !isNomusEnabled()) return null;
  return pool;
}

function formatDateTime(value: unknown): string {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString();
  return String(value ?? '').trim();
}

function labelStatusRequisicao(status: number): string {
  if (status === 1) return 'Pendente';
  if (status === 3) return 'Atendida';
  if (status === 4) return 'Cancelada';
  return `Status ${status}`;
}

const SQL_SALDO_SETOR = `
WITH ultimo AS (
  SELECT
    sep.idProduto,
    sep.saldoSetorFinal,
    ROW_NUMBER() OVER (
      PARTITION BY sep.idProduto
      ORDER BY sep.dataMovimentacao DESC, sep.id DESC
    ) AS rn
  FROM saldoestoque_produto sep
  WHERE sep.idSetorEstoque = ${SETOR_ALMOX_KITS}
    AND sep.idEmpresa = ${EMPRESA_SO_ACO}
)
SELECT
  p.id AS idProduto,
  TRIM(p.nome) AS codigo,
  TRIM(p.descricao) AS descricao,
  COALESCE(tp.nome, '') AS tipoProduto,
  u.saldoSetorFinal AS saldo
FROM ultimo u
INNER JOIN produto p ON p.id = u.idProduto
LEFT JOIN tipoproduto tp ON tp.id = p.idTipoProduto
WHERE u.rn = 1
ORDER BY p.nome
`;

/** Família 79 no cadastro Nomus é a classificação, não o id interno. O id 79 é outra família. */
const SQL_FAMILIA_KITS = `(TRIM(fp.classificacao) = '79' OR TRIM(fp.classificacao) LIKE '79.%')`;

const SQL_KITS = `
SELECT
  p.id AS idProduto,
  TRIM(p.nome) AS codigo,
  TRIM(p.descricao) AS descricao,
  COALESCE(tp.nome, '') AS tipoProduto
FROM produto p
INNER JOIN familiaproduto fp ON fp.id = p.idFamiliaProduto
LEFT JOIN tipoproduto tp ON tp.id = p.idTipoProduto
WHERE p.ativo = 1
  AND ${SQL_FAMILIA_KITS}
ORDER BY p.nome
`;

const SQL_IDS_FAMILIA_KITS = `
SELECT p.id AS idProduto
FROM produto p
INNER JOIN familiaproduto fp ON fp.id = p.idFamiliaProduto
WHERE ${SQL_FAMILIA_KITS}
`;

export async function listarSaldosSetorKits(): Promise<{
  data: AlmoxKitNomusSaldo[];
  erro?: string;
}> {
  const pool = poolOuNulo();
  if (!pool) return { data: [], erro: 'NOMUS_DB_URL não configurado' };
  try {
    const [rows] = await nomusQueryWithRetry<RowDataPacket[]>(pool, SQL_SALDO_SETOR);
    return {
      data: (rows as Record<string, unknown>[]).map((r) => ({
        idProduto: Number(r.idProduto),
        codigo: String(r.codigo ?? '').trim(),
        descricao: String(r.descricao ?? '').trim(),
        tipoProduto: String(r.tipoProduto ?? '').trim(),
        saldo: numeroNomus(r.saldo),
      })),
    };
  } catch (err) {
    return { data: [], erro: err instanceof Error ? err.message : String(err) };
  }
}

export async function listarKitsNomus(): Promise<{ data: AlmoxKitCadastro[]; erro?: string }> {
  const pool = poolOuNulo();
  if (!pool) return { data: [], erro: 'NOMUS_DB_URL não configurado' };
  try {
    const [rows] = await nomusQueryWithRetry<RowDataPacket[]>(pool, SQL_KITS);
    return {
      data: (rows as Record<string, unknown>[]).map((r) => ({
        idProduto: Number(r.idProduto),
        codigo: String(r.codigo ?? '').trim(),
        descricao: String(r.descricao ?? '').trim(),
        tipoProduto: String(r.tipoProduto ?? '').trim(),
      })),
    };
  } catch (err) {
    return { data: [], erro: err instanceof Error ? err.message : String(err) };
  }
}

/** Produtos da família 79, inclusive inativos, para não tratar o kit como componente. */
export async function listarIdsFamiliaKitsNomus(): Promise<{ data: number[]; erro?: string }> {
  const pool = poolOuNulo();
  if (!pool) return { data: [], erro: 'NOMUS_DB_URL não configurado' };
  try {
    const [rows] = await nomusQueryWithRetry<RowDataPacket[]>(pool, SQL_IDS_FAMILIA_KITS);
    return {
      data: (rows as Record<string, unknown>[])
        .map((r) => Number(r.idProduto))
        .filter((id) => Number.isInteger(id) && id > 0),
    };
  } catch (err) {
    return { data: [], erro: err instanceof Error ? err.message : String(err) };
  }
}

export async function obterKitNomus(idProduto: number): Promise<AlmoxKitCadastro | null> {
  const pool = poolOuNulo();
  if (!pool) return null;
  const [rows] = await nomusQueryWithRetry<RowDataPacket[]>(
    pool,
    `
    SELECT
      p.id AS idProduto,
      TRIM(p.nome) AS codigo,
      TRIM(p.descricao) AS descricao,
      COALESCE(tp.nome, '') AS tipoProduto
    FROM produto p
    LEFT JOIN tipoproduto tp ON tp.id = p.idTipoProduto
    WHERE p.id = ?
    LIMIT 1
    `,
    [idProduto],
  );
  const r = (rows as Record<string, unknown>[])[0];
  if (!r) return null;
  return {
    idProduto: Number(r.idProduto),
    codigo: String(r.codigo ?? '').trim(),
    descricao: String(r.descricao ?? '').trim(),
    tipoProduto: String(r.tipoProduto ?? '').trim(),
  };
}

export async function listarFichaKit(idProduto: number): Promise<{
  data: AlmoxKitFichaItem[];
  listaNome: string;
  erro?: string;
}> {
  const pool = poolOuNulo();
  if (!pool) return { data: [], listaNome: '', erro: 'NOMUS_DB_URL não configurado' };
  try {
    const [listas] = await nomusQueryWithRetry<RowDataPacket[]>(
      pool,
      `
      SELECT lm.id, lm.nome, lm.descricao, lm.padrao
      FROM listamateriais lm
      WHERE lm.idProduto = ?
        AND COALESCE(lm.ativo, 1) = 1
      ORDER BY
        CASE WHEN lm.descricao LIKE 'Lista%Produ__o' THEN 0 ELSE 1 END,
        CASE WHEN lm.padrao = 1 THEN 0 ELSE 1 END,
        lm.id DESC
      `,
      [idProduto],
    );
    const lista = (listas as Record<string, unknown>[])[0];
    if (!lista) return { data: [], listaNome: '' };
    const idLista = Number(lista.id);
    const listaNome = String(lista.descricao || lista.nome || '').trim();
    const [rows] = await nomusQueryWithRetry<RowDataPacket[]>(
      pool,
      `
      SELECT
        comp.id AS idProduto,
        TRIM(comp.nome) AS codigo,
        TRIM(comp.descricao) AS descricao,
        COALESCE(tp.nome, '') AS tipoProduto,
        COALESCE(NULLIF(TRIM(um.abreviatura), ''), NULLIF(TRIM(um.nome), ''), '') AS unidadeMedida,
        pq.qtdeNecessaria
      FROM produtoqtde pq
      INNER JOIN produto comp ON comp.id = pq.idProdutoComponente
      LEFT JOIN tipoproduto tp ON tp.id = comp.idTipoProduto
      LEFT JOIN unidademedida um ON um.id = comp.idUnidadeMedida
      WHERE pq.idListaMateriais = ?
      ORDER BY pq.posicao, comp.nome
      `,
      [idLista],
    );
    return {
      listaNome,
      data: (rows as Record<string, unknown>[]).map((r) => ({
        idProduto: Number(r.idProduto),
        codigo: String(r.codigo ?? '').trim(),
        descricao: String(r.descricao ?? '').trim(),
        tipoProduto: String(r.tipoProduto ?? '').trim(),
        unidadeMedida: String(r.unidadeMedida ?? '').trim(),
        qtdePorKit: numeroNomus(r.qtdeNecessaria),
      })),
    };
  } catch (err) {
    return { data: [], listaNome: '', erro: err instanceof Error ? err.message : String(err) };
  }
}

export async function listarRequisicoesSetorKits(params?: {
  q?: string;
  limit?: number;
  dias?: number;
}): Promise<{ data: AlmoxKitRequisicaoItem[]; erro?: string }> {
  const pool = poolOuNulo();
  if (!pool) return { data: [], erro: 'NOMUS_DB_URL não configurado' };
  const limit = Math.min(Math.max(params?.limit ?? 80, 1), 400);
  const q = params?.q?.trim() ?? '';
  const args: unknown[] = [];
  let filtro = '';
  if (q) {
    filtro = ' AND (p.nome LIKE ? OR p.descricao LIKE ? OR CAST(ire.idRequisicao AS CHAR) LIKE ?)';
    const like = termoParaPadraoLikeSql(q);
    args.push(like, like, like);
  }
  if (params?.dias && params.dias > 0) {
    filtro += ' AND ire.dataHoraCriacao >= DATE_SUB(NOW(), INTERVAL ? DAY)';
    args.push(Math.min(Math.floor(params.dias), 365));
  }
  args.push(limit);
  try {
    const [rows] = await nomusQueryWithRetry<RowDataPacket[]>(
      pool,
      `
      SELECT
        ire.id,
        ire.idRequisicao,
        TRIM(p.nome) AS codigo,
        TRIM(p.descricao) AS descricao,
        ire.quantidade,
        ire.quantidadeAtendida,
        ire.status,
        COALESCE(ss.nome, '') AS setorSaida,
        COALESCE(se.nome, '') AS setorEntrada,
        ire.dataHoraCriacao,
        COALESCE(ire.observacoes, req.observacoes, '') AS observacoes
      FROM itemrequisicaoestoque ire
      INNER JOIN requisicaoestoque req ON req.id = ire.idRequisicao
      LEFT JOIN produto p ON p.id = ire.idProduto
      LEFT JOIN setorestoque ss ON ss.id = ire.idSetorSaida
      LEFT JOIN setorestoque se ON se.id = ire.idSetorEntrada
      WHERE ire.idSetorEntrada = ${SETOR_ALMOX_KITS}
      ${filtro}
      ORDER BY ire.id DESC
      LIMIT ?
      `,
      args,
    );
    return {
      data: (rows as Record<string, unknown>[]).map((r) => ({
        id: Number(r.id),
        idRequisicao: Number(r.idRequisicao),
        codigo: String(r.codigo ?? '').trim(),
        descricao: String(r.descricao ?? '').trim(),
        quantidade: numeroNomus(r.quantidade),
        quantidadeAtendida: r.quantidadeAtendida == null ? null : numeroNomus(r.quantidadeAtendida),
        status: Number(r.status ?? 0),
        statusLabel: labelStatusRequisicao(Number(r.status ?? 0)),
        setorSaida: String(r.setorSaida ?? '').trim(),
        setorEntrada: String(r.setorEntrada ?? '').trim(),
        dataHoraCriacao: formatDateTime(r.dataHoraCriacao),
        observacoes: String(r.observacoes ?? '').trim(),
      })),
    };
  } catch (err) {
    return { data: [], erro: err instanceof Error ? err.message : String(err) };
  }
}

/** Atributo Nomus "Setor de produção", o mesmo usado nos pedidos. */
const ATRIBUTO_SETOR_PRODUCAO = 679;

/** Opções ativas do atributo Setor de produção. */
export async function listarSetoresProducaoNomus(): Promise<{
  data: AlmoxKitSetorEstoque[];
  erro?: string;
}> {
  const pool = poolOuNulo();
  if (!pool) return { data: [], erro: 'NOMUS_DB_URL não configurado' };
  try {
    const [rows] = await nomusQueryWithRetry<RowDataPacket[]>(
      pool,
      `
      SELECT
        id,
        TRIM(opcao) AS nome
      FROM atributolistaopcao
      WHERE idAtributo = ${ATRIBUTO_SETOR_PRODUCAO}
        AND COALESCE(ativo, 1) = 1
        AND TRIM(opcao) <> ''
      ORDER BY opcao
      `,
    );
    return {
      data: (rows as Record<string, unknown>[]).map((r) => ({
        id: Number(r.id),
        codigo: '',
        nome: String(r.nome ?? '').trim(),
      })),
    };
  } catch (err) {
    return { data: [], erro: err instanceof Error ? err.message : String(err) };
  }
}

export async function obterSetorProducaoNomus(idSetor: number): Promise<AlmoxKitSetorEstoque | null> {
  const pool = poolOuNulo();
  if (!pool) return null;
  const [rows] = await nomusQueryWithRetry<RowDataPacket[]>(
    pool,
    `
    SELECT
      id,
      TRIM(opcao) AS nome,
      COALESCE(ativo, 1) AS ativo
    FROM atributolistaopcao
    WHERE id = ?
      AND idAtributo = ${ATRIBUTO_SETOR_PRODUCAO}
    LIMIT 1
    `,
    [idSetor],
  );
  const r = (rows as Record<string, unknown>[])[0];
  if (!r || Number(r.ativo) !== 1) return null;
  const nome = String(r.nome ?? '').trim();
  if (!nome) return null;
  return { id: Number(r.id), codigo: '', nome };
}

export async function listarMovimentosProdutoSetorKits(
  idProduto: number,
  limit = 80,
): Promise<{ data: AlmoxKitMovimentoNomus[]; erro?: string }> {
  const pool = poolOuNulo();
  if (!pool) return { data: [], erro: 'NOMUS_DB_URL não configurado' };
  try {
    const [rows] = await nomusQueryWithRetry<RowDataPacket[]>(
      pool,
      `
      SELECT
        mp.id,
        mp.data,
        mp.qtde,
        TRIM(p.nome) AS codigo,
        TRIM(p.descricao) AS descricao,
        COALESCE(tm.nome, '') AS tipoNome,
        mp.idSetorEstoqueEntrada,
        mp.idSetorEstoqueSaida,
        COALESCE(ss.nome, '') AS setorOrigem,
        COALESCE(se.nome, '') AS setorDestino
      FROM movimentacaoproducao mp
      LEFT JOIN produto p ON p.id = mp.idProduto
      LEFT JOIN tipomovimentacao tm ON tm.id = mp.idTipoMovimentacao
      LEFT JOIN setorestoque ss ON ss.id = mp.idSetorEstoqueSaida
      LEFT JOIN setorestoque se ON se.id = mp.idSetorEstoqueEntrada
      WHERE mp.idProduto = ?
        AND (mp.idSetorEstoqueEntrada = ${SETOR_ALMOX_KITS} OR mp.idSetorEstoqueSaida = ${SETOR_ALMOX_KITS})
      ORDER BY mp.data DESC, mp.id DESC
      LIMIT ?
      `,
      [idProduto, Math.min(Math.max(limit, 1), 200)],
    );
    return {
      data: (rows as Record<string, unknown>[]).map((r) => {
        const entrada = Number(r.idSetorEstoqueEntrada) === SETOR_ALMOX_KITS;
        return {
          id: Number(r.id),
          data: formatDateTime(r.data),
          codigo: String(r.codigo ?? '').trim(),
          descricao: String(r.descricao ?? '').trim(),
          quantidade: numeroNomus(r.qtde),
          tipoNome: String(r.tipoNome ?? '').trim(),
          sentido: entrada ? 'entrada' : 'saida',
          setorOrigem: String(r.setorOrigem ?? '').trim(),
          setorDestino: String(r.setorDestino ?? '').trim(),
        };
      }),
    };
  } catch (err) {
    return { data: [], erro: err instanceof Error ? err.message : String(err) };
  }
}

export type AlmoxKitInventarioNomus = {
  idMovimento: number;
  idProduto: number;
  data: Date;
  quantidadeInventariada: number;
};

/** Último inventário válido de cada produto no setor dos kits. */
export async function listarUltimosInventariosSetorKits(): Promise<{
  data: AlmoxKitInventarioNomus[];
  erro?: string;
}> {
  const pool = poolOuNulo();
  if (!pool) return { data: [], erro: 'NOMUS_DB_URL não configurado' };
  try {
    const [rows] = await nomusQueryWithRetry<RowDataPacket[]>(
      pool,
      `
      SELECT
        mp.id AS idMovimento,
        mp.idProduto,
        mp.data,
        ii.quantidadeInventariada
      FROM movimentacaoproducao mp
      INNER JOIN iteminventario ii ON ii.id = mp.idItemInventario
      WHERE mp.idTipoMovimentacao IN (${TIPO_ENTRADA_INVENTARIO}, ${TIPO_SAIDA_INVENTARIO})
        AND COALESCE(mp.devolvido, 0) = 0
        AND mp.idEmpresa = ${EMPRESA_SO_ACO}
        AND ii.idSetorEstoque = ${SETOR_ALMOX_KITS}
        AND (mp.idSetorEstoqueEntrada = ${SETOR_ALMOX_KITS} OR mp.idSetorEstoqueSaida = ${SETOR_ALMOX_KITS})
      ORDER BY mp.data ASC, mp.id ASC
      `,
    );
    const ultimo = new Map<number, AlmoxKitInventarioNomus>();
    for (const r of rows as Record<string, unknown>[]) {
      const idProduto = Number(r.idProduto);
      const data = r.data instanceof Date ? r.data : new Date(String(r.data ?? ''));
      if (!Number.isInteger(idProduto) || idProduto <= 0 || Number.isNaN(data.getTime())) continue;
      ultimo.set(idProduto, {
        idMovimento: Number(r.idMovimento),
        idProduto,
        data,
        quantidadeInventariada: numeroNomus(r.quantidadeInventariada),
      });
    }
    return { data: [...ultimo.values()] };
  } catch (err) {
    return { data: [], erro: err instanceof Error ? err.message : String(err) };
  }
}

/** Entradas do Nomus depois do inventário, sem contar a própria movimentação de inventário. */
export async function somarEntradasAposInventario(
  inventarios: AlmoxKitInventarioNomus[],
): Promise<{ data: Map<number, number>; erro?: string }> {
  const mapa = new Map<number, number>();
  if (inventarios.length === 0) return { data: mapa };
  const pool = poolOuNulo();
  if (!pool) return { data: mapa, erro: 'NOMUS_DB_URL não configurado' };
  try {
    const ids = inventarios.map((item) => item.idMovimento);
    const [rows] = await nomusQueryWithRetry<RowDataPacket[]>(
      pool,
      `
      SELECT inv.idProduto, COALESCE(SUM(mp.qtde), 0) AS qtde
      FROM movimentacaoproducao inv
      INNER JOIN movimentacaoproducao mp
        ON mp.idProduto = inv.idProduto
       AND mp.idEmpresa = ${EMPRESA_SO_ACO}
       AND mp.idSetorEstoqueEntrada = ${SETOR_ALMOX_KITS}
       AND COALESCE(mp.devolvido, 0) = 0
       AND mp.idTipoMovimentacao NOT IN (${TIPO_ENTRADA_INVENTARIO}, ${TIPO_SAIDA_INVENTARIO})
       AND (mp.data > inv.data OR (mp.data = inv.data AND mp.id > inv.id))
      WHERE inv.id IN (${ids.map(() => '?').join(',')})
      GROUP BY inv.idProduto
      `,
      ids,
    );
    for (const r of rows as Record<string, unknown>[]) {
      mapa.set(Number(r.idProduto), numeroNomus(r.qtde));
    }
    return { data: mapa };
  } catch (err) {
    return { data: mapa, erro: err instanceof Error ? err.message : String(err) };
  }
}
