import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getApuracaoMetas, type ApuracaoMetaSetor } from './painelProducaoApuracaoService.js';
import { consultarFaturamento } from '../../data/painelFaturamentoRepository.js';

const CANVA_API_BASE = 'https://api.canva.com/rest/v1';
const CANVA_OAUTH_AUTHORIZE_URL = 'https://www.canva.com/api/oauth/authorize';
const DEFAULT_DESIGN_ID = 'DAHDAMnRzq0';
const CANVA_SCOPES = 'design:content:read design:content:write design:meta:read';

const TOKEN_FILE_PATH = path.resolve(process.cwd(), 'var', 'canva-oauth-token.json');

type CanvaStoredToken = {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  scope?: string;
  updated_at: string;
};

type PendingOAuthState = {
  codeVerifier: string;
  redirectUri: string;
  createdAt: number;
};

const pendingStates = new Map<string, PendingOAuthState>();
const STATE_TTL_MS = 10 * 60 * 1000;

function limparStatesExpirados(): void {
  const agora = Date.now();
  for (const [key, value] of pendingStates.entries()) {
    if (agora - value.createdAt > STATE_TTL_MS) {
      pendingStates.delete(key);
    }
  }
}

export function getCanvaConfig() {
  const clientId = (process.env.CANVA_CLIENT_ID || '').trim();
  const clientSecret = (process.env.CANVA_CLIENT_SECRET || '').trim();
  const designId = (process.env.CANVA_DESIGN_ID || DEFAULT_DESIGN_ID).trim() || DEFAULT_DESIGN_ID;
  const redirectUri = (
    process.env.CANVA_REDIRECT_URI ||
    'http://127.0.0.1:4000/api/painel-producao/canva/callback'
  ).trim();
  const frontendReturnUrl = (
    process.env.CANVA_FRONTEND_RETURN_URL ||
    'http://localhost:5180/pedidos/painel-metas/metas'
  ).trim();

  return {
    clientId,
    clientSecret,
    designId,
    redirectUri,
    frontendReturnUrl,
    configured: Boolean(clientId && clientSecret),
  };
}

function lerTokenSalvo(): CanvaStoredToken | null {
  try {
    if (!fs.existsSync(TOKEN_FILE_PATH)) return null;
    const raw = fs.readFileSync(TOKEN_FILE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as CanvaStoredToken;
    if (!parsed?.access_token || !parsed?.refresh_token) return null;
    return parsed;
  } catch {
    return null;
  }
}

function salvarToken(token: CanvaStoredToken): void {
  fs.mkdirSync(path.dirname(TOKEN_FILE_PATH), { recursive: true });
  fs.writeFileSync(TOKEN_FILE_PATH, JSON.stringify(token, null, 2), { encoding: 'utf8', mode: 0o600 });
}

export function removerTokenCanva(): void {
  try {
    if (fs.existsSync(TOKEN_FILE_PATH)) {
      fs.unlinkSync(TOKEN_FILE_PATH);
    }
  } catch {
    // ignora erro de remoção
  }
}

export function getCanvaStatus() {
  const cfg = getCanvaConfig();
  const token = lerTokenSalvo();
  return {
    configured: cfg.configured,
    connected: Boolean(cfg.configured && token?.access_token),
    designId: cfg.designId,
    designUrl: `https://www.canva.com/design/${cfg.designId}/edit`,
    redirectUri: cfg.redirectUri,
    updatedAt: token?.updated_at ?? null,
  };
}

export function gerarUrlAutorizacaoCanva(): string {
  const cfg = getCanvaConfig();
  if (!cfg.configured) {
    throw new Error('Integração com Canva não configurada (defina CANVA_CLIENT_ID e CANVA_CLIENT_SECRET no backend/.env).');
  }

  limparStatesExpirados();

  const codeVerifier = crypto.randomBytes(64).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  const state = crypto.randomBytes(32).toString('base64url');

  pendingStates.set(state, {
    codeVerifier,
    redirectUri: cfg.redirectUri,
    createdAt: Date.now(),
  });

  const params = new URLSearchParams({
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    scope: CANVA_SCOPES,
    response_type: 'code',
    client_id: cfg.clientId,
    state,
    redirect_uri: cfg.redirectUri,
  });

  return `${CANVA_OAUTH_AUTHORIZE_URL}?${params.toString()}`;
}

function buildBasicAuthHeader(clientId: string, clientSecret: string): string {
  return `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`;
}

async function solicitarTokenCanva(bodyParams: Record<string, string>): Promise<CanvaStoredToken> {
  const cfg = getCanvaConfig();
  if (!cfg.configured) {
    throw new Error('CANVA_CLIENT_ID e CANVA_CLIENT_SECRET não configurados.');
  }

  const resp = await fetch(`${CANVA_API_BASE}/oauth/token`, {
    method: 'POST',
    headers: {
      Authorization: buildBasicAuthHeader(cfg.clientId, cfg.clientSecret),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams(bodyParams).toString(),
  });

  const json = (await resp.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    error?: string;
    error_description?: string;
  };

  if (!resp.ok || !json.access_token || !json.refresh_token) {
    throw new Error(json.error_description || json.error || `Falha ao autenticar no Canva (HTTP ${resp.status}).`);
  }

  const expiresInSec = Number(json.expires_in) || 3600;
  const stored: CanvaStoredToken = {
    access_token: json.access_token,
    refresh_token: json.refresh_token,
    expires_at: Date.now() + expiresInSec * 1000,
    scope: json.scope,
    updated_at: new Date().toISOString(),
  };

  salvarToken(stored);
  return stored;
}

export async function concluirOAuthCanva(code: string, state: string): Promise<void> {
  limparStatesExpirados();
  const pending = pendingStates.get(state);
  if (!pending) {
    throw new Error('Sessão de autorização do Canva inválida ou expirada. Tente conectar novamente.');
  }
  pendingStates.delete(state);

  await solicitarTokenCanva({
    grant_type: 'authorization_code',
    code,
    code_verifier: pending.codeVerifier,
    redirect_uri: pending.redirectUri,
  });
}

async function obterAccessTokenValido(): Promise<string> {
  const stored = lerTokenSalvo();
  if (!stored) {
    throw new Error('Conta Canva não conectada. Clique em "Atualizar Canva" para autorizar a conexão.');
  }

  // Renova se faltar menos de 60 segundos para expirar
  if (Date.now() >= stored.expires_at - 60_000) {
    const refreshed = await solicitarTokenCanva({
      grant_type: 'refresh_token',
      refresh_token: stored.refresh_token,
    });
    return refreshed.access_token;
  }

  return stored.access_token;
}

function normalizarChave(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function formatarNumeroBr(valor: number | null | undefined, maxDecimals = 2): string {
  if (valor == null || !Number.isFinite(valor)) return '—';
  return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: maxDecimals }).format(valor);
}

function formatarMoedaBr(valor: number | null | undefined): string {
  if (valor == null || !Number.isFinite(valor)) return '—';
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(valor);
}

const MESES_PT = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

function formatarMesPorExtenso(mes: string): string {
  const [ano, mesNum] = mes.split('-').map(Number);
  if (!ano || !mesNum) return mes;
  return `${MESES_PT[mesNum - 1] || mesNum}/${ano}`;
}

function obterProximoMes(mes: string): string {
  const [ano, mesNum] = mes.split('-').map(Number);
  if (!ano || !mesNum) return mes;
  if (mesNum === 12) return `${ano + 1}-01`;
  return `${ano}-${String(mesNum + 1).padStart(2, '0')}`;
}

function obterIntervaloMes(mes: string): { ini: string; fim: string } {
  const [ano, mesNum] = mes.split('-').map(Number);
  const ultimoDia = new Date(ano, mesNum, 0).getDate();
  return {
    ini: `${ano}-${String(mesNum).padStart(2, '0')}-01`,
    fim: `${ano}-${String(mesNum).padStart(2, '0')}-${String(ultimoDia).padStart(2, '0')}`,
  };
}

function formatarCategoriaMeta(nivel: string | null | undefined): string {
  const norm = normalizarChave(nivel || '');
  if (norm === 'aco') return 'META AÇO';
  if (norm === 'prata') return 'META PRATA';
  if (norm === 'bronze') return 'META BRONZE';
  return 'N/A';
}

function primeiroNome(nomeCompleto: string | null | undefined): string {
  const limpo = (nomeCompleto || '').trim();
  if (!limpo) return '-';
  const partes = limpo.split(/\s+/);
  if (partes.length >= 2 && partes[0].toUpperCase() === 'PEDRO' && partes[1].toUpperCase() === 'PAULO') {
    return 'PEDRO PAULO';
  }
  return partes[0].toUpperCase();
}

export type AtualizarApresentacaoCanvaParams = {
  mes: string;
  metaFaturamentoMes?: number;
  metaFaturamentoProximoMes?: number;
};

function montarDicionarioDados(
  mes: string,
  proximoMes: string,
  rowsMes: ApuracaoMetaSetor[],
  rowsProximoMes: ApuracaoMetaSetor[],
  faturamentoLiquido: number,
  metaFaturamentoMes: number,
  metaFaturamentoProximoMes: number,
): Map<string, string> {
  const mapa = new Map<string, string>();
  const [ano, mesNum] = mes.split('-').map(Number);
  const [proxAno, proxMesNum] = proximoMes.split('-').map(Number);

  const nomeMes = MESES_PT[(mesNum || 1) - 1] || mes;
  const nomeProxMes = MESES_PT[(proxMesNum || 1) - 1] || proximoMes;
  const mesExtenso = formatarMesPorExtenso(mes);
  const agoraBr = new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date());

  // Slides 1, 2, 3, 4, 5, 6, 7 — Referências de mês
  mapa.set('mes', mesExtenso);
  mapa.set('mes_ano', mes);
  mapa.set('mes_label', mesExtenso);
  mapa.set('periodo', mesExtenso);
  mapa.set('mes_capa', `${nomeMes.toUpperCase()}/ ${ano}`);
  mapa.set('mes_nome', nomeMes.toUpperCase());
  mapa.set('mes_extenso', `${nomeMes.toLowerCase()} de ${ano}`);
  mapa.set('proximo_mes_nome', nomeProxMes.toUpperCase());
  mapa.set('proximo_mes_titulo', `${nomeProxMes.toUpperCase()} - ${proxAno}`);
  mapa.set('atualizado_em', agoraBr);
  mapa.set('data_atualizacao', agoraBr);

  // Slide 2 e Slide 4 — Faturamento (Faturamento Líquido)
  const pctFat = metaFaturamentoMes > 0 ? Math.round((faturamentoLiquido / metaFaturamentoMes) * 100) : 0;
  const catFat =
    pctFat >= 100 ? 'META AÇO' : pctFat >= 90 ? 'META PRATA' : pctFat >= 80 ? 'META BRONZE' : 'N/A';

  mapa.set('faturamento_meta', formatarMoedaBr(metaFaturamentoMes));
  mapa.set('faturamento_resultado', formatarMoedaBr(faturamentoLiquido));
  mapa.set('faturamento_percentual', `${pctFat}%`);
  mapa.set('faturamento_categoria', catFat);
  mapa.set('faturamento_proximo_meta', formatarMoedaBr(metaFaturamentoProximoMes));

  // Slides 3 e 6 — Metas Alcançadas (ordenado do maior % Alcançado para o menor)
  const montagemMes = rowsMes
    .filter((r) => r.area === 'montagem')
    .sort((a, b) => (b.percentual_meta_quantitativa || 0) - (a.percentual_meta_quantitativa || 0));

  montagemMes.forEach((row, idx) => {
    const pos = idx + 1;
    const pctInt = `${Math.round(row.percentual_meta_quantitativa || 0)} %`;
    const categoria = formatarCategoriaMeta(row.meta_atingida);
    mapa.set(`rank_${pos}_setor`, row.setor);
    mapa.set(`rank_${pos}_meta`, formatarNumeroBr(row.meta_quantitativa, 0));
    mapa.set(`rank_${pos}_resultado`, formatarNumeroBr(row.producao_realizada, 0));
    mapa.set(`rank_${pos}_percentual`, pctInt);
    mapa.set(`rank_${pos}_categoria`, categoria);
  });

  // Slide 7 — Metas para o mês seguinte
  const montagemProx = rowsProximoMes.filter((r) => r.area === 'montagem');
  montagemProx.forEach((row, idx) => {
    const pos = idx + 1;
    const slug = normalizarChave(row.setor);
    const nivelBronze = row.niveis.find((n) => normalizarChave(n.nivel) === 'bronze');
    const nivelPrata = row.niveis.find((n) => normalizarChave(n.nivel) === 'prata');
    const nivelAco = row.niveis.find((n) => normalizarChave(n.nivel) === 'aco');

    const pessoa = primeiroNome(row.responsaveis?.[0]?.nome);
    const bronze = nivelBronze?.meta != null ? formatarNumeroBr(nivelBronze.meta, 0) : '-';
    const prata = nivelPrata?.meta != null ? formatarNumeroBr(nivelPrata.meta, 0) : '-';
    const aco = nivelAco?.meta != null ? formatarNumeroBr(nivelAco.meta, 0) : '-';

    // Por posição (prox_1_*)
    mapa.set(`prox_${pos}_pessoa`, pessoa);
    mapa.set(`prox_${pos}_setor`, row.setor.toUpperCase());
    mapa.set(`prox_${pos}_bronze`, bronze);
    mapa.set(`prox_${pos}_prata`, prata);
    mapa.set(`prox_${pos}_aco`, aco);

    // Por nome do setor (prox_balcoes_*)
    mapa.set(`prox_${slug}_pessoa`, pessoa);
    mapa.set(`prox_${slug}_bronze`, bronze);
    mapa.set(`prox_${slug}_prata`, prata);
    mapa.set(`prox_${slug}_aco`, aco);
  });

  // Campos gerais por slug do setor no mês escolhido (compatibilidade)
  let totalRealizado = 0;
  let setoresComMetaAtingida = 0;
  let totalValorPagar = 0;

  for (const row of rowsMes) {
    const slug = normalizarChave(row.setor);
    const nivelBronze = row.niveis.find((n) => normalizarChave(n.nivel) === 'bronze');
    const nivelPrata = row.niveis.find((n) => normalizarChave(n.nivel) === 'prata');
    const nivelAco = row.niveis.find((n) => normalizarChave(n.nivel) === 'aco');

    totalRealizado += Number(row.producao_realizada) || 0;
    totalValorPagar += Number(row.valor_a_pagar) || 0;
    if (row.meta_atingida && row.meta_atingida !== 'Não atingiu' && row.meta_atingida !== 'Sem meta') {
      setoresComMetaAtingida += 1;
    }

    const realizadoFmt = formatarNumeroBr(row.producao_realizada);
    const realizadoComUn = row.unidade ? `${realizadoFmt} ${row.unidade}` : realizadoFmt;
    const pctFmt = `${Math.round(row.percentual_meta_quantitativa || 0)} %`;

    mapa.set(`${slug}_realizado`, realizadoFmt);
    mapa.set(`${slug}_alcancado`, realizadoFmt);
    mapa.set(`${slug}_resultado`, realizadoFmt);
    mapa.set(`${slug}_producao`, realizadoFmt);
    mapa.set(`${slug}_realizado_unidade`, realizadoComUn);
    mapa.set(`${slug}_alcancado_unidade`, realizadoComUn);
    mapa.set(`${slug}_percentual`, pctFmt);
    mapa.set(`${slug}_pct`, pctFmt);
    mapa.set(`${slug}_meta`, formatarNumeroBr(row.meta_quantitativa, 0));
    mapa.set(`${slug}_meta_bronze`, formatarNumeroBr(nivelBronze?.meta, 0));
    mapa.set(`${slug}_meta_prata`, formatarNumeroBr(nivelPrata?.meta, 0));
    mapa.set(`${slug}_meta_aco`, formatarNumeroBr(nivelAco?.meta, 0));
    mapa.set(`${slug}_nivel`, formatarCategoriaMeta(row.meta_atingida));
    mapa.set(`${slug}_categoria`, formatarCategoriaMeta(row.meta_atingida));
    mapa.set(`${slug}_meta_atingida`, row.meta_atingida || '—');
    mapa.set(`${slug}_valor_pagar`, formatarMoedaBr(row.valor_a_pagar));
    mapa.set(`${slug}_valor_nivel`, formatarMoedaBr(row.valor_nivel));
    mapa.set(`${slug}_pedidos`, formatarNumeroBr(row.pedidos_encerrados, 0));
    mapa.set(`${slug}_penalizacao`, `${formatarNumeroBr(row.percentual_penalizacao_qualitativa, 1)}%`);
    if (row.responsaveis && row.responsaveis.length > 0) {
      mapa.set(`${slug}_responsavel`, row.responsaveis.map((r) => r.nome).join(', '));
    }
  }

  mapa.set('total_realizado', formatarNumeroBr(totalRealizado));
  mapa.set('total_setores', String(rowsMes.length));
  mapa.set('total_setores_meta_atingida', String(setoresComMetaAtingida));
  mapa.set('total_valor_pagar', formatarMoedaBr(totalValorPagar));

  return mapa;
}

type CanvaDatasetResponse = {
  dataset?: Record<string, { type: 'text' | 'image' | 'video' | 'chart' | 'sheet' }>;
  error?: { code?: string; message?: string };
};

type CanvaAutofillJobResponse = {
  job?: {
    id: string;
    status: 'in_progress' | 'success' | 'failed';
    result?: {
      type?: string;
      design?: {
        id?: string;
        title?: string;
        url?: string;
        urls?: { edit_url?: string; view_url?: string };
      };
    };
    error?: { code?: string; message?: string };
  };
};

export type AtualizarApresentacaoCanvaResult = {
  mes: string;
  designId: string;
  editUrl: string;
  camposAtualizados: string[];
  camposNaoMapeados: string[];
  totalCamposDataset: number;
  resumoFaturamento: {
    liquido: number;
    meta: number;
    percentual: number;
  };
};

export async function atualizarApresentacaoCanva(
  params: AtualizarApresentacaoCanvaParams,
): Promise<AtualizarApresentacaoCanvaResult> {
  const { mes, metaFaturamentoMes = 1500000, metaFaturamentoProximoMes = 1500000 } = params;
  const cfg = getCanvaConfig();
  const token = await obterAccessTokenValido();

  // 1. Consulta os campos de dados (Data fields) marcados no design do Canva
  const dsResp = await fetch(`${CANVA_API_BASE}/designs/${encodeURIComponent(cfg.designId)}/dataset`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const dsJson = (await dsResp.json().catch(() => ({}))) as CanvaDatasetResponse;
  if (!dsResp.ok) {
    throw new Error(
      dsJson?.error?.message ||
        `Não foi possível ler os campos do design ${cfg.designId} no Canva (HTTP ${dsResp.status}).`,
    );
  }

  const dataset = dsJson.dataset || {};
  const nomesDataset = Object.keys(dataset);
  if (nomesDataset.length === 0) {
    throw new Error(
      `O design ${cfg.designId} ainda não possui campos de dados (Data fields) marcados no Canva. No editor do Canva, abra Apps → Bulk Create → Labels e nomeie os campos de texto (ex.: mes_capa, faturamento_resultado, rank_1_setor).`,
    );
  }

  // 2. Busca os dados consolidados do mês, do faturamento líquido e do mês seguinte em paralelo
  const proximoMes = obterProximoMes(mes);
  const { ini, fim } = obterIntervaloMes(mes);
  const [apuracaoMes, apuracaoProximoMes, faturamento] = await Promise.all([
    getApuracaoMetas(mes),
    getApuracaoMetas(proximoMes).catch(() => [] as ApuracaoMetaSetor[]),
    consultarFaturamento(ini, fim).catch(() => null),
  ]);

  const faturamentoLiquido = faturamento?.totais?.liquido ?? 0;
  const dicionario = montarDicionarioDados(
    mes,
    proximoMes,
    apuracaoMes,
    apuracaoProximoMes,
    faturamentoLiquido,
    metaFaturamentoMes,
    metaFaturamentoProximoMes,
  );

  const dataPayload: Record<string, { type: 'text'; text: string }> = {};
  const camposAtualizados: string[] = [];
  const camposNaoMapeados: string[] = [];

  for (const fieldName of nomesDataset) {
    const def = dataset[fieldName];
    if (def?.type !== 'text') {
      camposNaoMapeados.push(`${fieldName} (${def?.type || 'desconhecido'})`);
      continue;
    }

    const chaveNorm = normalizarChave(fieldName);
    const valor = dicionario.get(chaveNorm);
    if (valor !== undefined) {
      dataPayload[fieldName] = { type: 'text', text: valor };
      camposAtualizados.push(fieldName);
    } else {
      camposNaoMapeados.push(fieldName);
    }
  }

  if (camposAtualizados.length === 0) {
    throw new Error(
      `Nenhum campo do slide correspondeu aos nomes esperados. Campos encontrados no Canva: ${nomesDataset.join(', ')}.`,
    );
  }

  // 3. Dispara o job de autofill atualizando o próprio design
  const jobResp = await fetch(`${CANVA_API_BASE}/autofills`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      type: 'update_design',
      design_id: cfg.designId,
      data: dataPayload,
    }),
  });

  const jobJson = (await jobResp.json().catch(() => ({}))) as CanvaAutofillJobResponse & {
    message?: string;
  };
  if (!jobResp.ok || !jobJson.job?.id) {
    throw new Error(
      jobJson?.job?.error?.message ||
        jobJson?.message ||
        `Falha ao iniciar atualização no Canva (HTTP ${jobResp.status}).`,
    );
  }

  // 4. Polling até concluir
  const jobId = jobJson.job.id;
  let status = jobJson.job.status;
  let finalJob = jobJson.job;

  for (let tentativa = 0; tentativa < 25 && status === 'in_progress'; tentativa += 1) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const pollResp = await fetch(`${CANVA_API_BASE}/autofills/${encodeURIComponent(jobId)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const pollJson = (await pollResp.json().catch(() => ({}))) as CanvaAutofillJobResponse;
    if (pollResp.ok && pollJson.job) {
      finalJob = pollJson.job;
      status = pollJson.job.status;
    }
  }

  if (status === 'failed') {
    throw new Error(finalJob.error?.message || 'O Canva retornou falha ao atualizar a apresentação.');
  }

  const editUrl =
    finalJob.result?.design?.urls?.edit_url ||
    finalJob.result?.design?.url ||
    `https://www.canva.com/design/${cfg.designId}/edit`;

  return {
    mes,
    designId: cfg.designId,
    editUrl,
    camposAtualizados,
    camposNaoMapeados,
    totalCamposDataset: nomesDataset.length,
    resumoFaturamento: {
      liquido: faturamentoLiquido,
      meta: metaFaturamentoMes,
      percentual: metaFaturamentoMes > 0 ? Math.round((faturamentoLiquido / metaFaturamentoMes) * 100) : 0,
    },
  };
}
