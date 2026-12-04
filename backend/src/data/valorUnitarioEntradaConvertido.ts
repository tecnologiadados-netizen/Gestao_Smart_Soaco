/**
 * Normaliza valor unitário de entrada Nomus quando a quantidade já foi
 * convertida (ex.: TN→KG) e o preço ainda está na unidade da NF.
 * Espelha fragments/valorUnitarioEntradaConvertido.sql e a lógica do Double Check.
 */
import { readFileSync, existsSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

const PLACEHOLDER = '{{VALOR_UNITARIO_ENTRADA}}';

const UM_TON = new Set(['t', 'ton', 'tonelada', 'toneladas']);
const UM_KG = new Set([
  'kg',
  'kgs',
  'quilo',
  'quilos',
  'quilograma',
  'quilogramas',
  'kilograma',
  'kilogramas',
]);

let sqlExprCache: string | null = null;

function resolveFragmentPath(): string {
  const candidates = [
    join(__dirname, 'sql', 'fragments', 'valorUnitarioEntradaConvertido.sql'),
    join(process.cwd(), 'src', 'data', 'sql', 'fragments', 'valorUnitarioEntradaConvertido.sql'),
    join(process.cwd(), 'dist', 'data', 'sql', 'fragments', 'valorUnitarioEntradaConvertido.sql'),
  ];
  for (const p of candidates) {
    if (existsSync(p)) return p;
  }
  throw new Error('Fragmento valorUnitarioEntradaConvertido.sql não encontrado.');
}

/** Expressão SQL CASE (sem comentários de cabeçalho). */
export function sqlValorUnitarioEntradaConvertido(): string {
  if (sqlExprCache) return sqlExprCache;
  const raw = readFileSync(resolveFragmentPath(), 'utf8');
  sqlExprCache = raw.replace(/^\/\*[\s\S]*?\*\//, '').trim();
  return sqlExprCache;
}

/** Injeta a expressão no placeholder {{VALOR_UNITARIO_ENTRADA}}. */
export function injetarValorUnitarioEntrada(sql: string): string {
  if (!sql.includes(PLACEHOLDER)) return sql;
  return sql.replace(new RegExp(PLACEHOLDER.replace(/[{}]/g, '\\$&'), 'g'), sqlValorUnitarioEntradaConvertido());
}

function normalizarUm(nome: string | null | undefined): string {
  return String(nome ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[.\s]+/g, ' ')
    .trim();
}

export function fatorConversaoEntrada(params: {
  qtde: number;
  qtdeInformada: number | null | undefined;
  qtdeConversaoPrincipal: number | null | undefined;
  qtdeConversaoSecundaria: number | null | undefined;
}): number | null {
  const principal = Number(params.qtdeConversaoPrincipal);
  const secundaria = Number(params.qtdeConversaoSecundaria);
  if (principal > 0 && secundaria > 0) {
    const fator = principal / secundaria;
    if (Number.isFinite(fator) && fator > 0) return fator;
  }
  const qtde = Number(params.qtde);
  const informada = Number(params.qtdeInformada);
  if (informada > 0 && qtde > 0) {
    const fator = qtde / informada;
    if (Number.isFinite(fator) && fator > 0) return fator;
  }
  return null;
}

/**
 * Mesma regra do fragmento SQL: converte VU quando fator > 1.01 e o total
 * bate melhor com qtdeInformada; senão fallback TN→KG por rótulo de UM.
 */
export function normalizarValorUnitarioEntrada(params: {
  valorUnitario: number;
  qtde: number;
  qtdeInformada?: number | null;
  qtdeConversaoPrincipal?: number | null;
  qtdeConversaoSecundaria?: number | null;
  valorTotal?: number | null;
  umItem?: string | null;
  umProduto?: string | null;
  isGrampo?: boolean;
}): number {
  if (params.isGrampo) return 0.01;
  const vu = Number(params.valorUnitario);
  if (!Number.isFinite(vu)) return 0;

  const fator = fatorConversaoEntrada(params);
  const qtdeInformada = Number(params.qtdeInformada);
  const qtde = Number(params.qtde);
  const valorTotal = params.valorTotal == null ? 0 : Number(params.valorTotal);

  if (
    fator != null &&
    fator > 1.01 &&
    qtdeInformada > 0 &&
    Number.isFinite(valorTotal) &&
    Math.abs(vu * qtdeInformada - valorTotal) <= Math.abs(vu * qtde - valorTotal)
  ) {
    return vu / fator;
  }

  const umi = normalizarUm(params.umItem);
  const ump = normalizarUm(params.umProduto);
  if (UM_TON.has(umi) && UM_KG.has(ump)) {
    return vu / 1000;
  }

  return vu;
}
