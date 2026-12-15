/**
 * Consulta em lote dos chamados em andamento no Otimiza, pela palavra do documento.
 * A chave fica no backend. No máximo 100 palavras por chamada.
 */

import { numeroSolicitacaoOtimizaValido } from './doubleCheckInOtimiza.js';

const URL_PADRAO =
  'https://eifsophpuwmhebzfznxc.supabase.co/functions/v1/lookup-request-by-keyword';
const LOTE = 50;

function configLookup(): { url: string; anonKey: string; apiKey: string } {
  return {
    url: process.env.OTIMIZA_LOOKUP_URL?.trim() || URL_PADRAO,
    anonKey: process.env.OTIMIZA_SUPABASE_ANON_KEY?.trim() ?? '',
    apiKey: process.env.OTIMIZA_API_KEY?.trim() ?? '',
  };
}

function numerosAbertos(results: unknown): number[] {
  if (!Array.isArray(results)) return [];
  const numeros = new Set<number>();
  for (const item of results) {
    if (!item || typeof item !== 'object') continue;
    const bruto = item as Record<string, unknown>;
    if (bruto.isOpen === false) continue;
    const numero = numeroSolicitacaoOtimizaValido(bruto.number);
    if (numero != null) numeros.add(numero);
  }
  return [...numeros].sort((a, b) => a - b);
}

export type ChamadoOtimizaKeyword = {
  numero: number;
  status: 'in_progress' | 'completed' | 'cancelled' | null;
  responsavel: string | null;
  processo: string | null;
  etapa: string | null;
  /** Dias além do prazo da etapa atual. Negativo ou zero ainda está no prazo. */
  atrasoDias: number | null;
};

const STATUS_CHAMADO = new Set(['in_progress', 'completed', 'cancelled']);

function textoOuNull(valor: unknown): string | null {
  if (typeof valor !== 'string') return null;
  const texto = valor.trim();
  return texto || null;
}

function diasOuNull(valor: unknown): number | null {
  if (typeof valor === 'number' && Number.isFinite(valor)) return Math.trunc(valor);
  if (typeof valor === 'string' && /^-?\d+$/.test(valor.trim())) return Number(valor.trim());
  return null;
}

function chamadoDaResposta(bruto: unknown): ChamadoOtimizaKeyword | null {
  if (!bruto || typeof bruto !== 'object') return null;
  const row = bruto as Record<string, unknown>;
  const numero = numeroSolicitacaoOtimizaValido(row.number);
  if (numero == null) return null;
  const statusBruto = textoOuNull(row.status);
  const status =
    statusBruto && STATUS_CHAMADO.has(statusBruto)
      ? (statusBruto as ChamadoOtimizaKeyword['status'])
      : null;
  return {
    numero,
    status,
    responsavel: textoOuNull(row.currentResponsible),
    processo: textoOuNull(row.processName),
    etapa: textoOuNull(row.currentStage),
    atrasoDias: diasOuNull(row.overdueDays),
  };
}

/** Mapa palavra (maiúsculas) → números de chamado em andamento. */
export function interpretarLoteLookupOtimiza(body: unknown): Map<string, number[]> {
  const mapa = new Map<string, number[]>();
  const raw = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  const items = Array.isArray(raw.items) ? raw.items : [];
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const bruto = item as Record<string, unknown>;
    const palavra = typeof bruto.keyword === 'string' ? bruto.keyword.trim() : '';
    if (!palavra) continue;
    const chave = palavra.toUpperCase();
    const atuais = mapa.get(chave) ?? [];
    const juntos = new Set<number>([...atuais, ...numerosAbertos(bruto.results)]);
    mapa.set(chave, [...juntos].sort((a, b) => a - b));
  }
  return mapa;
}

/** Mapa palavra (maiúsculas) → chamados, inclusive concluídos e cancelados. */
export function interpretarLoteLookupOtimizaDetalhe(body: unknown): Map<string, ChamadoOtimizaKeyword[]> {
  const mapa = new Map<string, ChamadoOtimizaKeyword[]>();
  const raw = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  const items = Array.isArray(raw.items) ? raw.items : [];
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const bruto = item as Record<string, unknown>;
    const palavra = typeof bruto.keyword === 'string' ? bruto.keyword.trim() : '';
    if (!palavra) continue;
    const chave = palavra.toUpperCase();
    const atuais = mapa.get(chave) ?? [];
    const porNumero = new Map<number, ChamadoOtimizaKeyword>(atuais.map((chamado) => [chamado.numero, chamado]));
    for (const chamado of (Array.isArray(bruto.results) ? bruto.results : []).map(chamadoDaResposta)) {
      if (!chamado) continue;
      const existente = porNumero.get(chamado.numero);
      if (!existente || (existente.status !== 'in_progress' && chamado.status === 'in_progress')) {
        porNumero.set(chamado.numero, chamado);
      }
    }
    mapa.set(
      chave,
      [...porNumero.values()].sort((a, b) => a.numero - b.numero)
    );
  }
  return mapa;
}

async function postLookup(
  url: string,
  anonKey: string,
  apiKey: string,
  keywords: string[],
  onlyOpen: boolean
): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        apikey: anonKey,
        'X-Api-Key': apiKey,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ keywords, onlyOpen }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (err) {
    console.error('[otimiza] falha de rede no lote', {
      qtde: keywords.length,
      motivo: err instanceof Error ? err.name : 'erro',
    });
    throw new Error('Não foi possível consultar os chamados no Otimiza.');
  }
  if (res.status === 429) {
    const retry = res.headers.get('retry-after');
    const segundos = retry && /^\d+$/.test(retry) ? Number(retry) : null;
    console.error('[otimiza] lote limitado', { status: 429, qtde: keywords.length, retryAfter: segundos });
    throw new Error(
      segundos != null
        ? `O Otimiza limitou as consultas. Aguarde ${segundos} segundos e tente de novo.`
        : 'O Otimiza limitou as consultas. Aguarde um momento e tente de novo.'
    );
  }
  if (res.status === 503) {
    console.error('[otimiza] lote excedeu o tempo', { qtde: keywords.length });
    throw new Error('OTIMIZA_TIMEOUT');
  }
  if (res.status === 401 || res.status === 403) {
    console.error('[otimiza] lote recusado', { status: res.status });
    throw new Error('A consulta ao Otimiza foi recusada.');
  }
  if (!res.ok) {
    console.error('[otimiza] lote falhou', { status: res.status, qtde: keywords.length });
    throw new Error('Não foi possível consultar os chamados no Otimiza.');
  }
  try {
    return await res.json();
  } catch {
    throw new Error('Não foi possível consultar os chamados no Otimiza.');
  }
}

/**
 * NF só com dígitos entra a partir de 3 (348, 448).
 * 1 ou 2 dígitos misturariam outros chamados. Texto com letra, como DE1, continua fora.
 */
export function palavraConsultavelNoOtimiza(bruto: string | null | undefined): boolean {
  const texto = String(bruto ?? '').trim();
  if (!texto || texto.length > 80) return false;
  if (/^\d+$/.test(texto)) return texto.length >= 3;
  return texto.length >= 4;
}

function palavrasUnicas(keywords: string[]): string[] {
  const unicos: string[] = [];
  const vistos = new Set<string>();
  for (const bruto of keywords) {
    const texto = bruto.trim();
    if (!palavraConsultavelNoOtimiza(texto)) continue;
    const chave = texto.toUpperCase();
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    unicos.push(texto);
  }
  return unicos;
}

async function postLookupComCorte(
  url: string,
  anonKey: string,
  apiKey: string,
  keywords: string[],
  onlyOpen: boolean
): Promise<unknown> {
  try {
    return await postLookup(url, anonKey, apiKey, keywords, onlyOpen);
  } catch (err) {
    if (!(err instanceof Error) || err.message !== 'OTIMIZA_TIMEOUT' || keywords.length < 2) throw err;
    const meio = Math.ceil(keywords.length / 2);
    const [esquerda, direita] = await Promise.all([
      postLookupComCorte(url, anonKey, apiKey, keywords.slice(0, meio), onlyOpen),
      postLookupComCorte(url, anonKey, apiKey, keywords.slice(meio), onlyOpen),
    ]);
    const itensEsquerda =
      esquerda && typeof esquerda === 'object' && Array.isArray((esquerda as { items?: unknown }).items)
        ? (esquerda as { items: unknown[] }).items
        : [];
    const itensDireita =
      direita && typeof direita === 'object' && Array.isArray((direita as { items?: unknown }).items)
        ? (direita as { items: unknown[] }).items
        : [];
    return { items: [...itensEsquerda, ...itensDireita] };
  }
}

async function consultarLote(url: string, anonKey: string, apiKey: string, keywords: string[]): Promise<Map<string, number[]>> {
  const body = await postLookupComCorte(url, anonKey, apiKey, keywords, true);
  const mapa = interpretarLoteLookupOtimiza(body);
  for (const palavra of keywords) {
    const chave = palavra.toUpperCase();
    if (!mapa.has(chave)) mapa.set(chave, []);
  }
  return mapa;
}

/** Lookup em paralelo moderado; contexto completo fica em série para evitar 429. */
const CONCORRENCIA_LOTES = 2;

async function mapLotesEmParalelo<T>(
  unicos: string[],
  fn: (parte: string[]) => Promise<T>
): Promise<T[]> {
  const lotes: string[][] = [];
  for (let i = 0; i < unicos.length; i += LOTE) lotes.push(unicos.slice(i, i + LOTE));
  if (lotes.length === 0) return [];
  const saida: T[] = new Array(lotes.length);
  let cursor = 0;
  async function worker(): Promise<void> {
    while (true) {
      const idx = cursor++;
      if (idx >= lotes.length) return;
      saida[idx] = await fn(lotes[idx]!);
    }
  }
  const n = Math.min(CONCORRENCIA_LOTES, lotes.length);
  await Promise.all(Array.from({ length: n }, () => worker()));
  return saida;
}

/** Uma entrada por palavra. Palavra ausente na resposta fica com lista vazia. */
export async function consultarChamadosAbertosOtimiza(keywords: string[]): Promise<Map<string, number[]>> {
  const { url, anonKey, apiKey } = configLookup();
  if (!anonKey || !apiKey) {
    throw new Error('A consulta ao Otimiza não está configurada.');
  }
  const unicos = palavrasUnicas(keywords);
  const mapa = new Map<string, number[]>();
  const parciais = await mapLotesEmParalelo(unicos, (parte) => consultarLote(url, anonKey, apiKey, parte));
  for (const parcial of parciais) {
    for (const [chave, numeros] of parcial) mapa.set(chave, numeros);
  }
  return mapa;
}

/** Chamados da palavra, abertos ou encerrados. A palavra ausente fica com lista vazia. */
export async function consultarChamadosPorPalavra(
  keywords: string[]
): Promise<Map<string, ChamadoOtimizaKeyword[]>> {
  const { url, anonKey, apiKey } = configLookup();
  if (!anonKey || !apiKey) {
    throw new Error('A consulta ao Otimiza não está configurada.');
  }
  const unicos = palavrasUnicas(keywords);
  const mapa = new Map<string, ChamadoOtimizaKeyword[]>();
  const parciais = await mapLotesEmParalelo(unicos, async (parte) => {
    const body = await postLookupComCorte(url, anonKey, apiKey, parte, false);
    const parcial = interpretarLoteLookupOtimizaDetalhe(body);
    for (const palavra of parte) {
      const chave = palavra.toUpperCase();
      if (!parcial.has(chave)) parcial.set(chave, []);
    }
    return parcial;
  });
  for (const parcial of parciais) {
    for (const [chave, chamados] of parcial) mapa.set(chave, chamados);
  }
  return mapa;
}
