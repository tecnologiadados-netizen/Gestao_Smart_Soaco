/**
 * Contexto do chamado no Otimiza: etapas percorridas e o formulário de cada uma.
 * O lote aceita no máximo 20 números. A API corta a consulta em 10 segundos.
 */

import { numeroSolicitacaoOtimizaValido } from './doubleCheckInOtimiza.js';
import { chamadoEhDivergencia, camposDaObservacao } from './otimizaCamposDivergencia.js';

const URL_PADRAO =
  'https://eifsophpuwmhebzfznxc.supabase.co/functions/v1/get-request-context';
const LOTE = 20;

export type TrilhaChamadoOtimiza = {
  tipo: string | null;
  caminho: string[];
  observacao: string | null;
  tratativa: string | null;
  resolvida: string | null;
  /** Campos nomeados na observação de abertura. Vazio no reconhecimento. */
  campos: string[];
  divergencia: boolean;
};

export type ContextoChamadoOtimiza = {
  numero: number;
  encontrado: boolean;
  aplicativo: string | null;
  status: 'in_progress' | 'completed' | 'cancelled' | null;
  etapaAtual: string | null;
  iniciadoEm: string | null;
  finalizadoEm: string | null;
  solicitante: string | null;
  etapas: EtapaContextoOtimiza[];
};

export type EtapaContextoOtimiza = {
  ordem: number;
  nome: string;
  status: string | null;
  responsavel: string | null;
  iniciadaEm: string | null;
  concluidaEm: string | null;
  campos: Array<{ rotulo: string; valor: string }>;
  linhas: Array<Record<string, string>>;
};

const STATUS = new Set(['in_progress', 'completed', 'cancelled']);

function configContexto(): { url: string; anonKey: string; apiKey: string } {
  return {
    url: process.env.OTIMIZA_CONTEXT_URL?.trim() || URL_PADRAO,
    anonKey: process.env.OTIMIZA_SUPABASE_ANON_KEY?.trim() ?? '',
    apiKey: process.env.OTIMIZA_API_KEY?.trim() ?? '',
  };
}

function texto(valor: unknown): string | null {
  if (typeof valor !== 'string') return null;
  const limpo = valor.trim();
  return limpo || null;
}

function normalizarCodigo(valor: string): string {
  return valor.trim().toUpperCase().replace(/\s+/g, '');
}

function etapasDoItem(bruto: unknown): EtapaContextoOtimiza[] {
  if (!Array.isArray(bruto)) return [];
  const etapas: EtapaContextoOtimiza[] = [];
  for (const item of bruto) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const nome = texto(row.label);
    if (!nome) continue;
    const form = row.form && typeof row.form === 'object' ? (row.form as Record<string, unknown>) : {};
    const campos: EtapaContextoOtimiza['campos'] = [];
    for (const campo of Array.isArray(form.fields) ? form.fields : []) {
      if (!campo || typeof campo !== 'object') continue;
      const par = campo as Record<string, unknown>;
      const rotulo = texto(par.label);
      const valor = texto(par.value);
      if (!rotulo || !valor) continue;
      campos.push({ rotulo, valor });
    }
    const linhas: Array<Record<string, string>> = [];
    for (const tabela of Array.isArray(form.tables) ? form.tables : []) {
      if (!tabela || typeof tabela !== 'object') continue;
      const rows = (tabela as Record<string, unknown>).rows;
      for (const linha of Array.isArray(rows) ? rows : []) {
        if (!linha || typeof linha !== 'object') continue;
        const values = (linha as Record<string, unknown>).values;
        if (!values || typeof values !== 'object') continue;
        const registro: Record<string, string> = {};
        for (const [chave, valor] of Object.entries(values as Record<string, unknown>)) {
          const textoValor = texto(valor);
          if (textoValor) registro[chave] = textoValor;
        }
        if (Object.keys(registro).length > 0) linhas.push(registro);
      }
    }
    etapas.push({
      ordem: typeof row.order === 'number' ? row.order : etapas.length + 1,
      nome,
      status: texto(row.status),
      responsavel: texto(row.responsible),
      iniciadaEm: texto(row.startedAt),
      concluidaEm: texto(row.completedAt),
      campos,
      linhas,
    });
  }
  return etapas.sort((a, b) => a.ordem - b.ordem);
}

export function interpretarContextoOtimiza(body: unknown): ContextoChamadoOtimiza[] {
  const raw = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  const items = Array.isArray(raw.items) ? raw.items : [];
  const saida: ContextoChamadoOtimiza[] = [];
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const numero = numeroSolicitacaoOtimizaValido(row.number);
    if (numero == null) continue;
    const statusBruto = texto(row.status);
    saida.push({
      numero,
      encontrado: row.found === true,
      aplicativo: texto(row.app),
      status: statusBruto && STATUS.has(statusBruto) ? (statusBruto as ContextoChamadoOtimiza['status']) : null,
      etapaAtual: texto(row.currentStage),
      iniciadoEm: texto(row.startedAt),
      finalizadoEm: texto(row.finishedAt),
      solicitante: texto(row.requester),
      etapas: etapasDoItem(row.stages),
    });
  }
  return saida;
}

function valorDoRegistro(registro: Record<string, string>, rotulos: string[]): string | null {
  const desejados = new Set(rotulos.map((rotulo) => rotulo.toLocaleLowerCase('pt-BR')));
  for (const [chave, valor] of Object.entries(registro)) {
    if (desejados.has(chave.trim().toLocaleLowerCase('pt-BR'))) return valor;
  }
  return null;
}

function registroCombina(
  registro: Record<string, string>,
  nota: { numero: string; numeroDocumento: string | null }
): boolean {
  const alvos = [nota.numero, nota.numeroDocumento]
    .map((valor) => (valor ? normalizarCodigo(valor) : ''))
    .filter((valor) => valor.length > 0);
  if (alvos.length === 0) return false;
  return Object.values(registro).some((valor) => alvos.includes(normalizarCodigo(valor)));
}

/** Etapas do chamado e o texto da divergência que descreve esta nota. */
export function trilhaDoChamadoParaNota(
  contexto: ContextoChamadoOtimiza | null | undefined,
  nota: { numero: string; numeroDocumento: string | null }
): TrilhaChamadoOtimiza | null {
  if (!contexto?.encontrado) return null;
  const caminho = contexto.etapas.map((etapa) => etapa.nome);
  const ultima = caminho[caminho.length - 1] ?? '';
  if (
    contexto.etapaAtual &&
    contexto.status === 'in_progress' &&
    ultima.localeCompare(contexto.etapaAtual, 'pt-BR', { sensitivity: 'accent' }) !== 0
  ) {
    caminho.push(contexto.etapaAtual);
  }

  const registros = contexto.etapas.flatMap((etapa) => etapa.linhas);
  const combinados = registros.filter((registro) => registroCombina(registro, nota));
  const escolhidos = combinados.length > 0 ? combinados : registros.length === 1 ? registros : [];

  const tipo =
    contexto.etapas
      .flatMap((etapa) => etapa.campos)
      .find((campo) => campo.rotulo.localeCompare('Tipo de solicitação', 'pt-BR', { sensitivity: 'accent' }) === 0)
      ?.valor ?? null;
  const observacao =
    escolhidos
      .map((registro) => valorDoRegistro(registro, ['Observação da divergência', 'Observação', 'OBS']))
      .find((valor) => valor && !/^diverg[eê]ncias resolvidas$/i.test(valor)) ?? null;
  const acao = registros.map((registro) => valorDoRegistro(registro, ['Ação'])).find(Boolean) ?? null;
  const resolvida =
    registros.map((registro) => valorDoRegistro(registro, ['Divergência resolvida ?'])).find(Boolean) ?? null;
  const ajustes = [
    ...new Set(
      registros
        .map((registro) => valorDoRegistro(registro, ['OBS']))
        .filter((valor): valor is string => Boolean(valor && valor !== observacao))
    ),
  ];
  const tratativa = [acao, ...ajustes, resolvida].filter(Boolean).join(' · ') || null;
  const campos = camposDaObservacao(observacao);
  const divergencia = chamadoEhDivergencia({ tipo, caminho });

  if (caminho.length === 0 && !tipo && !observacao && !tratativa) return null;
  return { tipo, caminho, observacao, tratativa, resolvida, campos, divergencia };
}

async function esperar(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function postContexto(
  url: string,
  anonKey: string,
  apiKey: string,
  numeros: number[],
  tentativa429 = true
): Promise<ContextoChamadoOtimiza[]> {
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
      body: JSON.stringify({ numbers: numeros }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    console.error('[otimiza] contexto sem rede', {
      qtde: numeros.length,
      motivo: err instanceof Error ? err.name : 'erro',
    });
    throw new Error('Não foi possível consultar o contexto no Otimiza.');
  }
  if (res.status === 429 && tentativa429) {
    const retry = res.headers.get('retry-after');
    const segundos = retry && /^\d+$/.test(retry) ? Math.min(Number(retry), 30) : 5;
    await esperar(segundos * 1000);
    return postContexto(url, anonKey, apiKey, numeros, false);
  }
  if (res.status === 503 && numeros.length > 1) {
    const meio = Math.ceil(numeros.length / 2);
    const [esquerda, direita] = await Promise.all([
      postContexto(url, anonKey, apiKey, numeros.slice(0, meio)),
      postContexto(url, anonKey, apiKey, numeros.slice(meio)),
    ]);
    return [...esquerda, ...direita];
  }
  if (res.status === 401 || res.status === 403) {
    console.error('[otimiza] contexto recusado', { status: res.status });
    throw new Error('A consulta ao Otimiza foi recusada.');
  }
  if (!res.ok) {
    console.error('[otimiza] contexto falhou', { status: res.status, qtde: numeros.length });
    throw new Error('Não foi possível consultar o contexto no Otimiza.');
  }
  try {
    return interpretarContextoOtimiza(await res.json());
  } catch (err) {
    if (err instanceof Error && /Otimiza/.test(err.message)) throw err;
    throw new Error('Não foi possível consultar o contexto no Otimiza.');
  }
}

const CONCORRENCIA_LOTES = 3;

/** Contexto de cada número. Número ausente na resposta não entra no mapa. */
export async function consultarContextoOtimiza(numeros: number[]): Promise<Map<number, ContextoChamadoOtimiza>> {
  const { url, anonKey, apiKey } = configContexto();
  if (!anonKey || !apiKey) {
    throw new Error('A consulta ao Otimiza não está configurada.');
  }
  const unicos = [...new Set(numeros.filter((numero) => Number.isInteger(numero) && numero > 0))];
  const mapa = new Map<number, ContextoChamadoOtimiza>();
  const lotes: number[][] = [];
  for (let i = 0; i < unicos.length; i += LOTE) lotes.push(unicos.slice(i, i + LOTE));
  if (lotes.length === 0) return mapa;

  const saida: ContextoChamadoOtimiza[][] = new Array(lotes.length);
  let cursor = 0;
  async function worker(): Promise<void> {
    while (true) {
      const idx = cursor++;
      if (idx >= lotes.length) return;
      saida[idx] = await postContexto(url, anonKey, apiKey, lotes[idx]!);
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCORRENCIA_LOTES, lotes.length) }, () => worker()));
  for (const parte of saida) {
    for (const contexto of parte) mapa.set(contexto.numero, contexto);
  }
  return mapa;
}
