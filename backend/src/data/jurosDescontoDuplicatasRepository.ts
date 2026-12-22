/**
 * Lançamentos do borderô de desconto de duplicatas que já tiveram retorno.
 * A grade lê o Nomus; a gravação altera somente lancamentofinanceiro.multaJuros.
 */

import type { ResultSetHeader } from 'mysql2';
import { formatNomusErroConexao, isNomusEnabled, queryNomus } from '../config/nomusDb.js';
import { invalidateCachePrefix } from './crmFinanceiro/cache.js';

export type JurosDescontoDuplicataLinha = {
  codigoLancamento: number;
  codigoConta: number | null;
  idBordero: number;
  numeroBordero: number | null;
  nomeBordero: string | null;
  cliente: string | null;
  descricao: string | null;
  dataLancamento: string | null;
  dataRetorno: string | null;
  valor: number;
  multaJuros: number | null;
};

const SQL_ELEGIVEL = `
  lf.idBorderoDescontoDuplicata IS NOT NULL
  AND EXISTS (
    SELECT 1
    FROM movimentoretornodescontoduplicata m
    WHERE m.idAgendamentoRecebimento = lf.idAgendamentoRecebimento
      AND m.idArquivoRetornoDescontoDuplicata IS NOT NULL
  )
`;

const SQL_SELECT_LINHA = `
  SELECT
    lf.id AS codigoLancamento,
    lf.idAgendamentoRecebimento AS codigoConta,
    lf.idBorderoDescontoDuplicata AS idBordero,
    b.numero AS numeroBordero,
    b.nome AS nomeBordero,
    COALESCE(NULLIF(TRIM(pes.nome), ''), NULLIF(TRIM(pes.nomeRazaoSocial), '')) AS cliente,
    COALESCE(NULLIF(TRIM(lf.descricao), ''), af.descricaoLancamento) AS descricao,
    DATE_FORMAT(lf.dataLancamento, '%Y-%m-%d') AS dataLancamento,
    DATE_FORMAT(ret.dataRetorno, '%Y-%m-%d') AS dataRetorno,
    lf.valor AS valor,
    lf.multaJuros AS multaJuros
  FROM lancamentofinanceiro lf
  INNER JOIN (
    SELECT
      idAgendamentoRecebimento,
      MAX(COALESCE(dataPagamento, dataCredito, dataCriacao)) AS dataRetorno
    FROM movimentoretornodescontoduplicata
    WHERE idArquivoRetornoDescontoDuplicata IS NOT NULL
      AND idAgendamentoRecebimento IS NOT NULL
    GROUP BY idAgendamentoRecebimento
  ) ret ON ret.idAgendamentoRecebimento = lf.idAgendamentoRecebimento
  LEFT JOIN borderodescontoduplicata b ON b.id = lf.idBorderoDescontoDuplicata
  LEFT JOIN agendamentofinanceiro af ON af.id = lf.idAgendamentoRecebimento
  LEFT JOIN pessoa pes ON pes.id = COALESCE(lf.idPessoa, af.idPessoa)
  WHERE ${SQL_ELEGIVEL}
`;

const SQL_LISTAR = `${SQL_SELECT_LINHA}
  ORDER BY ret.dataRetorno DESC, lf.id DESC
`;

const SQL_POR_ID = `${SQL_SELECT_LINHA}
  AND lf.id = ?
  LIMIT 1
`;

const SQL_UPDATE_MULTA_JUROS = `
  UPDATE lancamentofinanceiro
  SET multaJuros = ?
  WHERE id = ?
    AND idBorderoDescontoDuplicata IS NOT NULL
`;

function numOrNull(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function texto(v: unknown): string | null {
  if (v == null) return null;
  const t = String(v).trim();
  return t ? t : null;
}

function mapLinha(row: Record<string, unknown>): JurosDescontoDuplicataLinha {
  return {
    codigoLancamento: num(row.codigoLancamento),
    codigoConta: numOrNull(row.codigoConta),
    idBordero: num(row.idBordero),
    numeroBordero: numOrNull(row.numeroBordero),
    nomeBordero: texto(row.nomeBordero),
    cliente: texto(row.cliente),
    descricao: texto(row.descricao),
    dataLancamento: texto(row.dataLancamento),
    dataRetorno: texto(row.dataRetorno),
    valor: num(row.valor),
    multaJuros: numOrNull(row.multaJuros),
  };
}

export function parseMultaJurosEntrada(raw: unknown): { ok: true; valor: number | null } | { ok: false; erro: string } {
  if (raw === null || raw === undefined) {
    return { ok: true, valor: null };
  }
  if (typeof raw === 'string' && raw.trim() === '') {
    return { ok: true, valor: null };
  }
  const n = typeof raw === 'number' ? raw : Number(String(raw).trim().replace(',', '.'));
  if (!Number.isFinite(n)) {
    return { ok: false, erro: 'Informe um número maior ou igual a zero, ou deixe o campo vazio.' };
  }
  if (n < 0) {
    return { ok: false, erro: 'O valor de multa e juros não pode ser negativo.' };
  }
  return { ok: true, valor: Math.round(n * 100) / 100 };
}

export async function listarJurosDescontoDuplicatas(): Promise<{
  linhas: JurosDescontoDuplicataLinha[];
  erro?: string;
}> {
  if (!isNomusEnabled()) {
    return { linhas: [], erro: 'Nomus não configurado (NOMUS_DB_URL).' };
  }
  try {
    const [rows] = await queryNomus<Record<string, unknown>[]>(SQL_LISTAR);
    return { linhas: (rows ?? []).map(mapLinha) };
  } catch (err) {
    return { linhas: [], erro: formatNomusErroConexao(err) };
  }
}

export async function obterJurosDescontoDuplicata(id: number): Promise<JurosDescontoDuplicataLinha | null> {
  const [rows] = await queryNomus<Record<string, unknown>[]>(SQL_POR_ID, [id]);
  const row = rows?.[0];
  return row ? mapLinha(row) : null;
}

export async function atualizarMultaJurosDescontoDuplicata(
  id: number,
  multaJuros: number | null,
): Promise<{ ok: true; linha: JurosDescontoDuplicataLinha } | { ok: false; status: number; erro: string }> {
  if (!isNomusEnabled()) {
    return { ok: false, status: 503, erro: 'Nomus não configurado (NOMUS_DB_URL).' };
  }
  try {
    const atual = await obterJurosDescontoDuplicata(id);
    if (!atual) {
      return {
        ok: false,
        status: 404,
        erro: 'Lançamento não encontrado ou ainda sem retorno do borderô.',
      };
    }
    const [result] = await queryNomus<ResultSetHeader>(SQL_UPDATE_MULTA_JUROS, [multaJuros, id]);
    const affected = result?.affectedRows ?? 0;
    if (affected === 0) {
      const ainda = await obterJurosDescontoDuplicata(id);
      if (!ainda) {
        return {
          ok: false,
          status: 404,
          erro: 'Lançamento não encontrado ou ainda sem retorno do borderô.',
        };
      }
    }
    const linha = await obterJurosDescontoDuplicata(id);
    if (!linha) {
      return { ok: false, status: 500, erro: 'Juros gravados, mas a linha não pôde ser relida.' };
    }
    invalidateCachePrefix('dashboard:detalhe:');
    return { ok: true, linha };
  } catch (err) {
    return { ok: false, status: 503, erro: formatNomusErroConexao(err) };
  }
}
