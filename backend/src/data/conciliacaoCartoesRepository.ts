/**
 * Conciliação de cartões — títulos a receber Shop9 em aberto (crédito e débito).
 * Universo alinhado à DFC projetada: mesmos títulos validados de Financeiro_Contas.
 */

import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import sql from 'mssql';
import { getShop9Pool, isShop9Enabled } from '../config/shop9Db.js';
import { formatSqlDateYmd } from './dfcDateUtils.js';
import { labelEmpresaDfc, resolverIdEmpresaDfc } from './dfcShop9Empresa.js';
import type { TituloCartaoShop9 } from './conciliacaoCartoesCruzamento.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SQL = readFileSync(join(__dirname, 'sql', 'conciliacaoCartoesShop9.sql'), 'utf-8');

function txt(v: unknown): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  return s ? s : null;
}

function nsuDoTitulo(r: Record<string, unknown>): string {
  const texto = txt(r.nsuTexto);
  if (texto) return texto;
  const host = txt(r.nsuHost);
  if (host) return host;
  if (r.nsuNumero != null && Number(r.nsuNumero) !== 0) return String(r.nsuNumero);
  return '';
}

function autorizacaoDoTitulo(r: Record<string, unknown>): string {
  const texto = txt(r.autorizacaoTexto);
  if (texto) return texto;
  if (r.autorizacaoNumero != null && Number(r.autorizacaoNumero) !== 0) {
    return String(r.autorizacaoNumero);
  }
  return '';
}

export type FiltroVendaCartao = {
  dataDe?: string | null;
  dataAte?: string | null;
};

function ymdOuNulo(v: string | null | undefined): string | null {
  const s = String(v ?? '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

export async function listarTitulosCartaoShop9Abertos(
  filtro: FiltroVendaCartao = {},
): Promise<{
  titulos: TituloCartaoShop9[];
  erro?: string;
}> {
  if (!isShop9Enabled()) {
    return { titulos: [], erro: 'Shop9: SHOP9_DB_* não configurado' };
  }
  const pool = await getShop9Pool();
  if (!pool) return { titulos: [], erro: 'Shop9: falha ao conectar' };

  try {
    const req = pool.request();
    req.input('dataDe', sql.Date, ymdOuNulo(filtro.dataDe));
    req.input('dataAte', sql.Date, ymdOuNulo(filtro.dataAte));
    const result = await req.query(SQL);
    const list = Array.isArray(result.recordset) ? result.recordset : [];
    const titulos: TituloCartaoShop9[] = [];
    for (const raw of list) {
      const r = raw as Record<string, unknown>;
      const tipo = String(r.tipoCartao ?? '')
        .trim()
        .toUpperCase();
      if (tipo !== 'C' && tipo !== 'D') continue;
      const idEmpresa = resolverIdEmpresaDfc({
        empresa: txt(r.empresa),
        centrocusto: txt(r.centrocusto),
        nomeFilial: txt(r.nomeFilial),
        ordemFilial: r.ordemFilial != null ? Number(r.ordemFilial) : null,
      });
      titulos.push({
        ordemFinanceira: Number(r.ordemFinanceira) || 0,
        ordemFilial: r.ordemFilial != null ? Number(r.ordemFilial) : null,
        ordemCaixa: r.ordemCaixa != null ? Number(r.ordemCaixa) : null,
        ordemPai: r.ordemPai != null && Number(r.ordemPai) > 0 ? Number(r.ordemPai) : null,
        ordemContaBancaria:
          r.ordemContaBancaria != null && Number(r.ordemContaBancaria) > 0
            ? Number(r.ordemContaBancaria)
            : null,
        idEmpresa,
        empresa: idEmpresa != null ? labelEmpresaDfc(idEmpresa) : txt(r.empresa) ?? '—',
        tipoCartao: tipo,
        descricao: txt(r.descricao),
        nota: txt(r.nota),
        parcelaNumero: r.parcelaNumero != null ? Number(r.parcelaNumero) : null,
        parcelaDescricao: txt(r.parcelaDescricao),
        dataEmissao: formatSqlDateYmd(r.dataEmissao),
        dataVencimento: formatSqlDateYmd(r.dataVencimento),
        valor: Number(r.valor) || 0,
        valorTaxa: Number(r.valorTaxa) || 0,
        cartaoNumero: txt(r.cartaoNumero),
        nsu: nsuDoTitulo(r),
        autorizacao: autorizacaoDoTitulo(r),
        administradora: txt(r.administradora),
        cliente: txt(r.cliente),
      });
    }
    titulos.sort((a, b) => {
      const va = a.dataVencimento ?? '';
      const vb = b.dataVencimento ?? '';
      if (va !== vb) return va.localeCompare(vb);
      return a.ordemFinanceira - b.ordemFinanceira;
    });
    return { titulos };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[conciliacaoCartoesRepository]', msg);
    return { titulos: [], erro: msg };
  }
}
