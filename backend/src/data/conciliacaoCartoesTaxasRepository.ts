/**
 * Taxas de cartão da conciliação (tabela promocional Cielo por produto e bandeira).
 * Persistidas em backend/var/conciliacao-cartoes-taxas.json — fora do Git.
 * Sem arquivo, ou com o cadastro antigo de taxa única, vale a tabela promocional.
 */

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import {
  BANDEIRAS_TAXA,
  PRODUTOS_TAXA,
  tabelaTaxasPromocional,
  type BandeiraTaxa,
  type ProdutoTaxa,
  type TabelaTaxasCartao,
} from './conciliacaoCartoesTaxasPadrao.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const VAR_DIR = join(__dirname, '..', '..', 'var');
const TAXAS_FILE = join(VAR_DIR, 'conciliacao-cartoes-taxas.json');

export type TaxasCartao = {
  vigencia: 'promocional';
  tabela: TabelaTaxasCartao;
  atualizadoEm: string | null;
};

function ensureVarDir(): void {
  if (!existsSync(VAR_DIR)) mkdirSync(VAR_DIR, { recursive: true });
}

/** Aceita 4,5 ou 4.5. Vazio vira null (célula sem taxa, como Amex débito). */
export function parseTaxaPct(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).trim().replace(',', '.'));
  if (!Number.isFinite(n)) return null;
  if (n < 0 || n > 100) return null;
  return Math.round(n * 1000) / 1000;
}

function taxasPadrao(atualizadoEm: string | null = null): TaxasCartao {
  return { vigencia: 'promocional', tabela: tabelaTaxasPromocional(), atualizadoEm };
}

function normalizarTabela(raw: unknown, estrito: boolean): TabelaTaxasCartao | null {
  if (raw == null || typeof raw !== 'object') return null;
  const src = raw as Record<string, unknown>;
  const tabela = tabelaTaxasPromocional();
  let alguma = false;
  for (const produto of PRODUTOS_TAXA) {
    const linhaRaw = src[produto];
    if (linhaRaw == null || typeof linhaRaw !== 'object') continue;
    const linha = linhaRaw as Record<string, unknown>;
    for (const bandeira of BANDEIRAS_TAXA) {
      if (!(bandeira in linha)) continue;
      const bruto = linha[bandeira];
      if (bruto !== '' && bruto != null && parseTaxaPct(bruto) == null) {
        if (estrito) {
          throw new Error(`Taxa inválida em ${produto} / ${bandeira}. Informe um percentual entre 0 e 100.`);
        }
        continue;
      }
      tabela[produto][bandeira] = parseTaxaPct(bruto);
      alguma = true;
    }
  }
  return alguma ? tabela : null;
}

function lerArquivo(): TaxasCartao {
  ensureVarDir();
  if (!existsSync(TAXAS_FILE)) return taxasPadrao();
  try {
    const raw = JSON.parse(readFileSync(TAXAS_FILE, 'utf-8')) as Record<string, unknown>;
    const tabela = normalizarTabela(raw.tabela, false);
    if (!tabela) return taxasPadrao();
    return {
      vigencia: 'promocional',
      tabela,
      atualizadoEm: typeof raw.atualizadoEm === 'string' ? raw.atualizadoEm : null,
    };
  } catch (e) {
    console.error('[lerTaxasCartao]', e instanceof Error ? e.message : e);
    return taxasPadrao();
  }
}

export function lerTaxasCartao(): TaxasCartao {
  return lerArquivo();
}

export function salvarTaxasCartao(parcial: unknown): TaxasCartao {
  const body = parcial != null && typeof parcial === 'object' ? (parcial as Record<string, unknown>) : {};
  const tabela = normalizarTabela(body.tabela, true);
  if (!tabela) {
    throw new Error('Envie a tabela de taxas por produto e bandeira.');
  }
  const payload: TaxasCartao = {
    vigencia: 'promocional',
    tabela,
    atualizadoEm: new Date().toISOString(),
  };
  ensureVarDir();
  const tmp = `${TAXAS_FILE}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(payload, null, 2)}\n`, 'utf-8');
  renameSync(tmp, TAXAS_FILE);
  return payload;
}

export function taxaDaCelula(
  taxas: TaxasCartao,
  produto: ProdutoTaxa,
  bandeira: BandeiraTaxa,
): number | null {
  return taxas.tabela[produto]?.[bandeira] ?? null;
}
