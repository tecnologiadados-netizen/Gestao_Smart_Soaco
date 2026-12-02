/**
 * Campo apontado no chamado de divergência.
 * O formulário não tem coluna de campo: o texto da observação nomeia o que divergiu.
 * O Double Check, quando gravou o número naquele campo, entra na mesma conta.
 */

export const CAMPOS_DIVERGENCIA = [
  'valor_unitario',
  'qtde',
  'ipi',
  'condicao_pagamento',
  'cnpj',
  'sem_vinculo_pedido',
  'pedido_nao_liberado',
] as const;

export type CampoDivergenciaOtimiza = (typeof CAMPOS_DIVERGENCIA)[number];

const CAMPOS = new Set<string>(CAMPOS_DIVERGENCIA);
const CAMPOS_DOUBLE_CHECK = new Set<string>([
  'valor_unitario',
  'qtde',
  'ipi',
  'condicao_pagamento',
  'sem_vinculo_pedido',
]);

const ORDEM = new Map(CAMPOS_DIVERGENCIA.map((campo, indice) => [campo, indice]));

export type TrilhaParaCampos = {
  tipo: string | null;
  caminho: string[];
  observacao: string | null;
  tratativa: string | null;
  resolvida: string | null;
  campos: string[];
  divergencia: boolean;
};

export function semAcentoDivergencia(texto: string): string {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/** Campos nomeados na observação de abertura do chamado. A tratativa posterior não entra. */
export function camposDaObservacao(texto: string | null | undefined): CampoDivergenciaOtimiza[] {
  if (!texto?.trim()) return [];
  const n = semAcentoDivergencia(texto);
  const campos: CampoDivergenciaOtimiza[] = [];
  const valorUnitario = /valor\s*uni/.test(n);
  const valorDoIpi = /valor\s*(do\s*)?ipi/.test(n);
  const ajustarValor = /ajustar\s+valor/.test(n);
  if (valorUnitario || (ajustarValor && !valorDoIpi)) campos.push('valor_unitario');
  if (/\bipi\b/.test(n)) campos.push('ipi');
  if (/quantidad|\bqtde\b|\bqtd\b/.test(n)) campos.push('qtde');
  if (/condicao de pagamento|\bparcel/.test(n)) campos.push('condicao_pagamento');
  if (/\bcnpj\b/.test(n)) campos.push('cnpj');
  if (
    /sem vinculo/.test(n) ||
    /falta criar o pedido/.test(n) ||
    /pedido (sera|a ser|ainda vai ser) criado/.test(n) ||
    /nao consigo realizar o vinculo/.test(n)
  ) {
    campos.push('sem_vinculo_pedido');
  }
  if (
    /\b(pedido|pc)\b.{0,30}(aguardando|pendente).{0,20}(liber|aprov)/.test(n) ||
    /\b(pedido|pc)\b.{0,20}(nao.{0,12}(liberad|aprovad)|bloquead)/.test(n) ||
    /status.{0,20}aguardando.{0,12}liber/.test(n) ||
    /(favor|precisa|necessario).{0,15}liberar.{0,15}(o )?(pedido|pc)\b/.test(n) ||
    /solicitar.{0,15}liberacao.{0,15}(do )?(pedido|pc)\b/.test(n)
  ) {
    campos.push('pedido_nao_liberado');
  }
  return ordenarCampos(campos);
}

/** Etapa atual do lookup (mesmo sem contexto completo) já indica análise de divergência. */
export function etapaIndicaDivergencia(etapa: string | null | undefined): boolean {
  const nome = semAcentoDivergencia(etapa ?? '');
  if (nome.includes('analise') && nome.includes('diverg')) return true;
  if (nome.includes('analise') && nome.includes('resolu')) return true;
  return false;
}

export function chamadoEhDivergencia(trilha: { tipo: string | null; caminho: string[] } | null | undefined): boolean {
  if (!trilha) return false;
  if (semAcentoDivergencia(trilha.tipo ?? '').includes('diverg')) return true;
  return trilha.caminho.some((etapa) => etapaIndicaDivergencia(etapa));
}

/** Quando o contexto do Otimiza falha, a etapa do lookup ainda identifica o chamado de divergência. */
export function trilhaFallbackDaEtapa(etapa: string | null | undefined): TrilhaParaCampos | null {
  if (!etapaIndicaDivergencia(etapa)) return null;
  const nome = String(etapa).trim();
  return {
    tipo: 'Análise de divergência',
    caminho: nome ? [nome] : [],
    observacao: null,
    tratativa: null,
    resolvida: null,
    campos: [],
    divergencia: true,
  };
}

/**
 * Fallback a partir do requestType do list-requests (ex.: "Divergência de PC x NF"),
 * inclusive quando a etapa atual já é "Solicitação finalizada".
 */
export function trilhaFallbackDoTipo(
  requestType: string | null | undefined,
  etapa: string | null | undefined
): TrilhaParaCampos | null {
  const tipo = String(requestType ?? '').trim();
  if (!semAcentoDivergencia(tipo).includes('diverg')) {
    return trilhaFallbackDaEtapa(etapa);
  }
  const nomeEtapa = String(etapa ?? '').trim();
  return {
    tipo: tipo || 'Divergência de PC x NF',
    caminho: nomeEtapa ? [nomeEtapa] : [],
    observacao: null,
    tratativa: null,
    resolvida: null,
    campos: [],
    divergencia: true,
  };
}

/** Garante campos a partir da observação mesmo se a trilha veio sem parse. */
export function enriquecerCamposDaObservacao(trilha: TrilhaParaCampos | null): TrilhaParaCampos | null {
  if (!trilha) return null;
  if (trilha.campos.length > 0 || !trilha.observacao) return trilha;
  const campos = camposDaObservacao(trilha.observacao);
  if (campos.length === 0) return trilha;
  return { ...trilha, campos, divergencia: trilha.divergencia || chamadoEhDivergencia(trilha) };
}

function ordenarCampos(campos: string[]): CampoDivergenciaOtimiza[] {
  const unicos = [...new Set(campos.filter((campo) => CAMPOS.has(campo)))] as CampoDivergenciaOtimiza[];
  return unicos.sort((a, b) => (ORDEM.get(a) ?? 99) - (ORDEM.get(b) ?? 99));
}

/**
 * Mantém apenas campos comprovadamente reais. CNPJ, falta de vínculo e pedido não liberado são
 * reais por definição; valor, quantidade, IPI e pagamento só entram quando a primeira leitura
 * do Double Check os classificou como reais.
 */
export function completarCamposDivergencia(
  trilha: TrilhaParaCampos | null,
  camposReaisGravados: string[]
): TrilhaParaCampos | null {
  const gravados = ordenarCampos(camposReaisGravados.filter((campo) => CAMPOS_DOUBLE_CHECK.has(campo)));
  if (!trilha && gravados.length === 0) return null;
  const base: TrilhaParaCampos = trilha ?? {
    tipo: null,
    caminho: [],
    observacao: null,
    tratativa: null,
    resolvida: null,
    campos: [],
    divergencia: true,
  };
  const divergencia = chamadoEhDivergencia(base) || gravados.length > 0;
  if (!divergencia) return { ...base, campos: [], divergencia: false };
  const pedidoNaoLiberado = base.campos.includes('pedido_nao_liberado');
  const intrinsicamenteReais = base.campos.filter(
    (campo) =>
      campo === 'cnpj' ||
      (campo === 'sem_vinculo_pedido' && !pedidoNaoLiberado) ||
      campo === 'pedido_nao_liberado'
  );
  return {
    ...base,
    campos: ordenarCampos([
      ...intrinsicamenteReais,
      ...gravados.filter((campo) => campo !== 'sem_vinculo_pedido' || !pedidoNaoLiberado),
    ]),
    divergencia: true,
  };
}
