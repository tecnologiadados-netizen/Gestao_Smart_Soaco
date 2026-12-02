/**
 * NCG — títulos em aberto da DFC (Nomus + Shop9) → classificação, aging e faixas.
 *
 * ORIGEM DOS DADOS
 * ----------------
 * Nomus: `carregarLinhasNomusFinanceiro()` (cache 90 s do `dfcNomusRepository`; SQL `dfcNomusFinanceiro.sql`).
 *   - Só entram linhas do bloco de agendamentos (tipoRef 'A') com discriminador 'R' (receber) ou 'P' (pagar).
 *     'NCC', 'LR' e 'LP' (lançamentos órfãos sem agendamento) não são títulos em aberto.
 *   - O SQL repete a linha do agendamento uma vez por baixa parcial (`lancamentofinanceiro`) e já divide
 *     `saldoBaixar / count(af.id)`. Para não perder título parcialmente pago, agrupamos por (empresa, af.id)
 *     e SOMAMOS `saldoBaixar` (soma = saldo real do agendamento). Em aberto = saldo agregado > 0.
 *   - Pedido de compra (idPedidoCompra) já fica de fora no SQL (compromisso, não conta a pagar).
 *   - Limitação herdada da DFC: só vencimentos ≥ 2024-12-01 e empresas Nomus raw 1–4 são carregados.
 * Shop9: `carregarLinhasShop9Financeiro()` (Financeiro_Contas; cache 90 s).
 *   - Em aberto = sem data de baixa; valor = `valorTotalCalculado` (o `saldoBaixar` do SQL só vem preenchido
 *     para vencimento futuro). Linhas "Conta Pai" (cabeçalho agregador) são ignoradas, como na DFC.
 * Empresa: `resolverIdEmpresaDfc` (nome da empresa / centro de custo / filial) → id lógico DFC 1..4.
 *   Nomus raw 3 = "R N Marques" → 4; raw 5 = "Só Refrigeração" → 3 (por nome).
 * Plano de contas: `resolverIdContaFinanceiroDfc` (Nomus) / `resolverIdContaFinanceiroShop9` (Shop9) → id da
 *   árvore `estruturaDfcArvore.json`. Grupos de contas vêm da própria árvore (descendentes dos nós sintéticos).
 *
 * REGRAS DE CLASSIFICAÇÃO (alinhadas à DFC)
 *   - Receber (ACO): só conta 1.1.1 (id 2) com o mesmo filtro de projeção da DFC; a vencer no horizonte.
 *       geraAdiantamento = 1 → adiantamento de cliente no PCO.
 *   - Contas a pagar (PCO): todo P aberto (vencidos + a vencer), como os KPIs da DFC; REPROGR conta como vencido.
 *       Empréstimo nunca na NCG. Imposto vencido/parcelamento só em passivo errático se o parâmetro estiver ligado.
 *   - Horizonte: [hoje, hoje + horizonteDias].
 */
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import {
  carregarLinhasNomusFinanceiro,
  linhaPassaFiltroReceitaVendasProdutoProj,
} from './dfcNomusRepository.js';
import { carregarLinhasShop9Financeiro } from './dfcShop9Repository.js';
import { labelEmpresaDfc, resolverIdEmpresaDfc } from './dfcShop9Empresa.js';
import { formatSqlDateYmd } from './dfcDateUtils.js';
import {
  DFC_ID_RECEITA_VENDAS_PRODUTO,
  resolverIdContaFinanceiroDfc,
  resolverIdContaFinanceiroShop9,
} from './dfcShop9PlanoContasMap.js';
import {
  DFC_REPROGRAMADO_TOKEN_NOMUS,
  DFC_REPROGRAMADO_TOKEN_SHOP9,
} from './dfcReprogramadoMarcador.js';
import {
  NCG_CATEGORIAS_PAGAR,
  NCG_CONTAS_EMPRESTIMO,
  NCG_CONTAS_IMPOSTO_DIVIDA,
  NCG_FAIXAS,
  NCG_FALLBACK_CONTAS_FORNECEDORES,
  NCG_FALLBACK_CONTAS_IMPOSTOS,
  NCG_FALLBACK_CONTAS_RECEBER_EXCLUIDAS,
  NCG_GRUPOS_IMPOSTOS,
  NCG_GRUPOS_RECEBER_EXCLUIDOS,
  NCG_GRUPO_FORNECEDORES,
  NCG_PMP_MIN_TITULOS,
  NCG_REGEX_NOME_IMPOSTO,
  NCG_REGEX_PARCELAMENTO_IMPOSTO,
  type NcgCategoriaPagarChave,
  type NcgFaixaChave,
  type NcgFaixaDef,
  type NcgParams,
} from './ncgConstantes.js';

/* ------------------------------------------------------------------ */
/* Tipos                                                               */
/* ------------------------------------------------------------------ */

export type NcgTituloOrigem = 'nomus' | 'shop9';

export type NcgTituloAberto = {
  origem: NcgTituloOrigem;
  /** af.id (Nomus) ou Financeiro_Contas.Ordem (Shop9). */
  idTitulo: number;
  tipo: 'R' | 'P';
  /** Id lógico DFC (1 Só Aço, 2 Só Móveis, 3 Só Refrigeração, 4 RN Marques). */
  idEmpresaDfc: number;
  empresa: string;
  idContaDfc: number | null;
  planoContas: string | null;
  pessoa: string | null;
  descricao: string | null;
  vencimento: string;
  competencia: string | null;
  saldo: number;
  /** true quando parcelapagamento.geraAdiantamento = 1. */
  geraAdiantamento: boolean;
  /** Valor cru Nomus (null / 0 / 1) — necessário para o filtro DFC 1.1.1. */
  geraAdiantamentoRaw: number | null;
  idPedido: number | null;
  idDocumentoSaida: number | null;
};

export type NcgCategoriaTitulo =
  | 'receber'
  | 'adiantamento_cliente'
  | 'receber_outros'
  | 'fornecedor'
  | 'imposto'
  | 'trabalhista'
  | 'emprestimo'
  | 'pagar_outros';

export type NcgDestinoTitulo = 'aco' | 'pco' | 'passivo_erratico' | 'servico_divida' | 'informativo';

export type NcgSubtipoImposto = 'corrente' | 'vencido' | 'parcelamento';

export type NcgTituloClassificado = NcgTituloAberto & {
  categoria: NcgCategoriaTitulo;
  /** Bucket parametrizável de contas a pagar (só relevante para tipo P). */
  categoriaFinanceira: NcgCategoriaPagarChave | null;
  destino: NcgDestinoTitulo;
  /** Dias até o vencimento (negativo = atrasado). */
  diasParaVencer: number;
  diasAtraso: number;
  vencido: boolean;
  foraHorizonte: boolean;
  faixa: NcgFaixaChave | null;
  /** % de recuperação aplicado (só receber vencido). */
  pctAplicado: number | null;
  /** Valor que entra no cálculo (0 quando fica fora). */
  valorConsiderado: number;
  subtipoImposto: NcgSubtipoImposto | null;
};

export type NcgFaixaResumo = {
  chave: NcgFaixaChave;
  label: string;
  vencido: boolean;
  pctRecuperacao: number | null;
  titulos: number;
  bruto: number;
  considerado: number;
  /** false quando a faixa existe mas está desligada por parâmetro (ex.: vencidos desligados). */
  incluida: boolean;
  drill: string;
};

/* ------------------------------------------------------------------ */
/* Utilidades                                                          */
/* ------------------------------------------------------------------ */

function arred2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function hojeYmdLocalNcg(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function ymdParaDia(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number);
  return Math.floor(Date.UTC(y!, (m ?? 1) - 1, d ?? 1) / 86_400_000);
}

export function diasEntreYmd(deYmd: string, ateYmd: string): number {
  return ymdParaDia(ateYmd) - ymdParaDia(deYmd);
}

export function somarDiasYmd(ymd: string, dias: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1) + dias * 86_400_000);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

/* ------------------------------------------------------------------ */
/* Grupos de contas (árvore DFC)                                       */
/* ------------------------------------------------------------------ */

type ArvoreNode = { id?: number | null; nome?: string; tipo?: string; children?: ArvoreNode[] };

type GruposContas = {
  fornecedores: Set<number>;
  impostos: Set<number>;
  receberExcluidos: Set<number>;
  /** Contas analíticas por chave de categoria financeira a pagar. */
  porCategoriaPagar: Map<NcgCategoriaPagarChave, Set<number>>;
  /** idConta → chave (primeiro match; `outras` só via fallback). */
  contaParaCategoriaPagar: Map<number, NcgCategoriaPagarChave>;
  arvoreCarregada: boolean;
};

let gruposCache: GruposContas | null = null;

function carregarArvoreDfc(): ArvoreNode[] {
  const rel = 'frontend/src/pages/financeiro/dfc/estruturaDfcArvore.json';
  const candidatos = [
    join(process.cwd(), rel),
    join(process.cwd(), '..', rel),
    join(process.cwd(), 'dist', '..', rel),
  ];
  for (const p of candidatos) {
    if (!existsSync(p)) continue;
    try {
      const raw = JSON.parse(readFileSync(p, 'utf-8')) as ArvoreNode[] | { roots?: ArvoreNode[] };
      return Array.isArray(raw) ? raw : Array.isArray(raw.roots) ? raw.roots : [];
    } catch (e) {
      console.error('[ncgTitulosRepository] árvore DFC inválida:', e instanceof Error ? e.message : e);
    }
  }
  return [];
}

/** Ids analíticos (tipo A) sob os nós sintéticos informados. */
function idsAnaliticosSob(roots: ArvoreNode[], idsGrupo: readonly number[]): Set<number> {
  const out = new Set<number>();
  const alvo = new Set(idsGrupo);
  function coletar(nodes: ArvoreNode[]): void {
    for (const n of nodes) {
      const id = Number(n.id);
      if (n.tipo === 'A' && Number.isFinite(id) && id > 0) out.add(Math.trunc(id));
      if (n.children?.length) coletar(n.children);
    }
  }
  function achar(nodes: ArvoreNode[]): void {
    for (const n of nodes) {
      const id = Number(n.id);
      if (Number.isFinite(id) && alvo.has(Math.trunc(id))) {
        coletar([n]);
      } else if (n.children?.length) {
        achar(n.children);
      }
    }
  }
  achar(roots);
  return out;
}

function obterGruposContas(): GruposContas {
  if (gruposCache) return gruposCache;
  const arvore = carregarArvoreDfc();
  const fornecedores = idsAnaliticosSob(arvore, [NCG_GRUPO_FORNECEDORES]);
  const impostos = idsAnaliticosSob(arvore, NCG_GRUPOS_IMPOSTOS);
  const receberExcluidos = idsAnaliticosSob(arvore, NCG_GRUPOS_RECEBER_EXCLUIDOS);
  for (const id of NCG_FALLBACK_CONTAS_FORNECEDORES) fornecedores.add(id);
  for (const id of NCG_FALLBACK_CONTAS_IMPOSTOS) impostos.add(id);
  for (const id of NCG_FALLBACK_CONTAS_RECEBER_EXCLUIDAS) receberExcluidos.add(id);

  const porCategoriaPagar = new Map<NcgCategoriaPagarChave, Set<number>>();
  const contaParaCategoriaPagar = new Map<number, NcgCategoriaPagarChave>();
  for (const cat of NCG_CATEGORIAS_PAGAR) {
    if (cat.chave === 'outras') {
      porCategoriaPagar.set(cat.chave, new Set());
      continue;
    }
    const ids = idsAnaliticosSob(arvore, cat.idsNos);
    // Nos analíticos diretos (dívidas 12.x) também entram.
    for (const id of cat.idsNos) {
      if (Number.isFinite(id) && id > 0) ids.add(id);
    }
    porCategoriaPagar.set(cat.chave, ids);
    for (const id of ids) {
      if (!contaParaCategoriaPagar.has(id)) contaParaCategoriaPagar.set(id, cat.chave);
    }
  }

  gruposCache = {
    fornecedores,
    impostos,
    receberExcluidos,
    porCategoriaPagar,
    contaParaCategoriaPagar,
    arvoreCarregada: arvore.length > 0,
  };
  return gruposCache;
}

/** Resolve o bucket parametrizável de um título a pagar (empréstimo → null). */
export function resolverCategoriaFinanceiraPagar(
  t: Pick<NcgTituloAberto, 'tipo' | 'idContaDfc' | 'planoContas'>
): NcgCategoriaPagarChave | null {
  if (t.tipo !== 'P') return null;
  const idConta = t.idContaDfc;
  if (idConta != null && (NCG_CONTAS_EMPRESTIMO as readonly number[]).includes(idConta)) {
    return null;
  }
  const grupos = obterGruposContas();
  if (idConta != null && grupos.contaParaCategoriaPagar.has(idConta)) {
    return grupos.contaParaCategoriaPagar.get(idConta)!;
  }
  // Imposto reconhecido só pelo nome → bucket de impostos sobre vendas (mais genérico).
  if (NCG_REGEX_NOME_IMPOSTO.test(t.planoContas ?? '')) return 'impostos_vendas';
  return 'outras';
}

function categoriaPagarPermitida(
  chave: NcgCategoriaPagarChave | null,
  params: NcgParams
): boolean {
  if (chave == null) return false;
  return params.categoriasPagarIncluidas.includes(chave);
}

export function arvoreDfcDisponivelNcg(): boolean {
  return obterGruposContas().arvoreCarregada;
}

/* ------------------------------------------------------------------ */
/* Carga dos títulos em aberto                                         */
/* ------------------------------------------------------------------ */

function descricaoNomus(r: { descricaoLancamento: string | null; comentarios: string | null }): string | null {
  const d = r.descricaoLancamento?.trim();
  if (d) return d;
  return r.comentarios?.trim() || null;
}

/**
 * Títulos em aberto (receber + pagar) das empresas lógicas DFC informadas.
 * `avisos` traz falhas parciais de fonte (Nomus ou Shop9 fora do ar etc.).
 */
export async function carregarTitulosAbertosNcg(idsEmpresaDfc: number[]): Promise<{
  titulos: NcgTituloAberto[];
  avisos: string[];
}> {
  const alvo = new Set(idsEmpresaDfc);
  const avisos: string[] = [];
  const titulos: NcgTituloAberto[] = [];

  const [nomus, shop9] = await Promise.all([carregarLinhasNomusFinanceiro(), carregarLinhasShop9Financeiro()]);

  // ---- Nomus: agrega por agendamento (soma saldo das linhas repetidas por baixa parcial)
  if (nomus.erro && nomus.rows.length === 0) {
    avisos.push(`Nomus (DFC): ${nomus.erro}`);
  } else {
    if (nomus.erro) avisos.push(`Nomus (DFC) parcial: ${nomus.erro}`);
    const porAg = new Map<string, NcgTituloAberto>();
    for (const r of nomus.rows) {
      if (r.tipoRef !== 'A') continue;
      const tipoConta = r.tipoConta.trim().toUpperCase();
      if (tipoConta !== 'R' && tipoConta !== 'P') continue;
      const idEmpresaDfc = resolverIdEmpresaDfc(r) ?? r.idEmpresa;
      if (!alvo.has(idEmpresaDfc)) continue;
      const venc = formatSqlDateYmd(r.dataVencimento);
      if (!venc) continue;
      const key = `${r.idEmpresa}:${r.codigoConta}`;
      const atual = porAg.get(key);
      if (atual) {
        atual.saldo += r.saldoBaixar;
        continue;
      }
      porAg.set(key, {
        origem: 'nomus',
        idTitulo: r.codigoConta,
        tipo: tipoConta,
        idEmpresaDfc,
        empresa: r.empresa?.trim() || labelEmpresaDfc(idEmpresaDfc),
        idContaDfc: resolverIdContaFinanceiroDfc(r.idPlanoContas, r.planoContas),
        planoContas: r.planoContas?.trim() || null,
        pessoa: r.nomeRazaoSocial?.trim() || r.clienteFornecedor?.trim() || null,
        descricao: descricaoNomus(r),
        vencimento: venc,
        competencia: formatSqlDateYmd(r.dataCompetencia),
        saldo: r.saldoBaixar,
        geraAdiantamento: r.geraAdiantamento === 1,
        geraAdiantamentoRaw: r.geraAdiantamento,
        idPedido: r.idPedido,
        idDocumentoSaida: r.idDocumentoSaida,
      });
    }
    for (const t of porAg.values()) {
      if (t.saldo > 0.004) titulos.push({ ...t, saldo: arred2(t.saldo) });
    }
  }

  // ---- Shop9: sem baixa, valorTotalCalculado
  if (shop9.erro && shop9.rows.length === 0) {
    avisos.push(`Shop9 (DFC): ${shop9.erro}`);
  } else {
    for (const r of shop9.rows) {
      if (/conta\s*pai/i.test(String(r.descricaoLancamento ?? ''))) continue;
      if (formatSqlDateYmd(r.dataBaixa) != null) continue;
      const tipoConta = r.tipoConta.trim().toUpperCase();
      if (tipoConta !== 'R' && tipoConta !== 'P') continue;
      const idEmpresaDfc = resolverIdEmpresaDfc(r);
      if (idEmpresaDfc == null || !alvo.has(idEmpresaDfc)) continue;
      const venc = formatSqlDateYmd(r.dataVencimento);
      if (!venc) continue;
      const saldo = r.valorTotalCalculado;
      if (!(saldo > 0.004)) continue;
      titulos.push({
        origem: 'shop9',
        idTitulo: r.ordemFinanceira,
        tipo: tipoConta,
        idEmpresaDfc,
        empresa: r.empresa?.trim() || labelEmpresaDfc(idEmpresaDfc),
        idContaDfc: resolverIdContaFinanceiroShop9(r.tipoConta, r.idPlanoContas, r.planoContas),
        planoContas: r.planoContas?.trim() || null,
        pessoa: r.nomeRazaoSocial?.trim() || r.clienteFornecedor?.trim() || null,
        descricao: r.descricaoLancamento?.trim() || null,
        vencimento: venc,
        competencia: null,
        saldo: arred2(saldo),
        geraAdiantamento: false,
        geraAdiantamentoRaw: null,
        idPedido: null,
        idDocumentoSaida: null,
      });
    }
  }

  if (!arvoreDfcDisponivelNcg()) {
    avisos.push(
      'Árvore da DFC (estruturaDfcArvore.json) não encontrada: classificação de contas usa a lista estática de fallback.'
    );
  }
  return { titulos, avisos };
}

/* ------------------------------------------------------------------ */
/* Classificação + aging                                               */
/* ------------------------------------------------------------------ */

function tituloMarcadoReprogramado(t: NcgTituloAberto): boolean {
  const txt = String(t.descricao ?? '').toUpperCase();
  if (t.origem === 'shop9') return txt.includes(DFC_REPROGRAMADO_TOKEN_SHOP9);
  return txt.includes(DFC_REPROGRAMADO_TOKEN_NOMUS);
}

function passaFiltroReceber111(t: NcgTituloAberto): boolean {
  if (t.idContaDfc !== DFC_ID_RECEITA_VENDAS_PRODUTO) return false;
  // Shop9: a DFC não aplica o filtro de NF/adiantamento — basta a conta 2.
  if (t.origem === 'shop9') return true;
  return linhaPassaFiltroReceitaVendasProdutoProj({
    idDocumentoSaida: t.idDocumentoSaida,
    geraAdiantamento: t.geraAdiantamentoRaw,
    idPedido: t.idPedido,
  });
}

function categoriaDoTitulo(t: NcgTituloAberto): NcgCategoriaTitulo {
  const grupos = obterGruposContas();
  const idConta = t.idContaDfc;
  const nomePlano = t.planoContas ?? '';

  if (t.tipo === 'R') {
    if (t.geraAdiantamento) return 'adiantamento_cliente';
    if (passaFiltroReceber111(t)) return 'receber';
    return 'receber_outros';
  }

  // Pagar — empréstimo e imposto mantêm categoria própria (passivo errático / serviço da dívida).
  // Demais P (fornecedor, trabalhista, outros) caem em "fornecedor" = Contas a pagar da DFC.
  if (idConta != null && (NCG_CONTAS_EMPRESTIMO as readonly number[]).includes(idConta)) return 'emprestimo';
  if (
    (idConta != null &&
      ((NCG_CONTAS_IMPOSTO_DIVIDA as readonly number[]).includes(idConta) || grupos.impostos.has(idConta))) ||
    NCG_REGEX_NOME_IMPOSTO.test(nomePlano)
  ) {
    return 'imposto';
  }
  return 'fornecedor';
}

function faixaDoTitulo(diasParaVencer: number): NcgFaixaDef | null {
  if (diasParaVencer >= 0) {
    return (
      NCG_FAIXAS.find((f) => !f.vencido && diasParaVencer >= f.diasMin && (f.diasMax == null || diasParaVencer <= f.diasMax)) ??
      null
    );
  }
  const atraso = -diasParaVencer;
  return (
    NCG_FAIXAS.find((f) => f.vencido && atraso >= f.diasMin && (f.diasMax == null || atraso <= f.diasMax)) ?? null
  );
}

export function classificarTituloNcg(
  t: NcgTituloAberto,
  hojeYmd: string,
  params: NcgParams
): NcgTituloClassificado {
  const categoria = categoriaDoTitulo(t);
  const categoriaFinanceira = resolverCategoriaFinanceiraPagar(t);
  const diasParaVencer = diasEntreYmd(hojeYmd, t.vencimento);
  const reprogramado = tituloMarcadoReprogramado(t);
  // DFC: título REPROGR na janela a vencer conta como vencido.
  const vencidoNatural = diasParaVencer < 0;
  const noHorizonteNatural = !vencidoNatural && diasParaVencer <= params.horizonteDias;
  const vencido =
    vencidoNatural || (reprogramado && !vencidoNatural && diasParaVencer <= params.horizonteDias);
  const diasAtraso = vencidoNatural ? -diasParaVencer : vencido ? 0 : 0;
  const foraHorizonte = !vencido && diasParaVencer > params.horizonteDias;
  const faixaDef = faixaDoTitulo(vencido && !vencidoNatural ? -1 : diasParaVencer);

  let destino: NcgDestinoTitulo = 'informativo';
  let valorConsiderado = 0;
  let pctAplicado: number | null = null;
  let subtipoImposto: NcgSubtipoImposto | null = null;

  const noHorizonte = !vencido && !foraHorizonte;
  const entraPagarDfc = noHorizonte || (vencido && params.incluirVencidosPagar);
  const pagarCatOk = categoriaPagarPermitida(categoriaFinanceira, params);

  switch (categoria) {
    case 'receber': {
      // DFC 1.1.1 projetado: só a vencer (≥ hoje) no horizonte — sem vencidos.
      if (noHorizonteNatural && !vencido) {
        destino = 'aco';
        valorConsiderado = t.saldo;
      }
      break;
    }
    case 'adiantamento_cliente': {
      if (!foraHorizonte) {
        destino = 'pco';
        valorConsiderado = t.saldo;
      }
      break;
    }
    case 'fornecedor': {
      if (entraPagarDfc && pagarCatOk) {
        destino = 'pco';
        valorConsiderado = t.saldo;
      }
      break;
    }
    case 'imposto': {
      const parcelamento = NCG_REGEX_PARCELAMENTO_IMPOSTO.test(
        `${t.descricao ?? ''} ${t.planoContas ?? ''}`
      );
      if (vencido) {
        subtipoImposto = 'vencido';
        if (pagarCatOk && params.incluirImpostosVencidosAtraso) {
          destino = 'passivo_erratico';
          valorConsiderado = t.saldo;
        } else if (pagarCatOk && entraPagarDfc) {
          destino = 'pco';
          valorConsiderado = t.saldo;
        }
      } else if (parcelamento) {
        subtipoImposto = 'parcelamento';
        if (pagarCatOk && noHorizonte && params.incluirParcelamentosImpostosHorizonte) {
          destino = 'passivo_erratico';
          valorConsiderado = t.saldo;
        } else if (pagarCatOk && entraPagarDfc) {
          destino = 'pco';
          valorConsiderado = t.saldo;
        }
      } else {
        subtipoImposto = 'corrente';
        if (pagarCatOk && entraPagarDfc) {
          destino = 'pco';
          valorConsiderado = t.saldo;
        }
      }
      break;
    }
    case 'emprestimo': {
      if (noHorizonte && params.incluirParcelasEmprestimosHorizonte) {
        destino = 'servico_divida';
        valorConsiderado = t.saldo;
      }
      break;
    }
    default:
      break;
  }

  return {
    ...t,
    categoria,
    categoriaFinanceira,
    destino,
    diasParaVencer,
    diasAtraso,
    vencido,
    foraHorizonte,
    faixa: faixaDef?.chave ?? null,
    pctAplicado,
    valorConsiderado,
    subtipoImposto,
  };
}

export function classificarTitulosNcg(
  titulos: NcgTituloAberto[],
  hojeYmd: string,
  params: NcgParams
): NcgTituloClassificado[] {
  return titulos.map((t) => classificarTituloNcg(t, hojeYmd, params));
}

/* ------------------------------------------------------------------ */
/* Drill — mesma fonte para grade e modal (integridade grade == modal) */
/* ------------------------------------------------------------------ */

/** Chaves de drill suportadas pelos títulos (estoque e projetada são tratados no serviço). */
export const NCG_DRILL = {
  acoReceber: 'aco:receber',
  /** Contas a pagar (vencidos + a vencer) — mesmo universo dos KPIs da DFC, sem empréstimos. */
  pcoContasAPagar: 'pco:contas_a_pagar',
  /** Alias legado (mesmo predicado). */
  pcoFornecedores: 'pco:contas_a_pagar',
  pcoAdiantamentosClientes: 'pco:adiantamentos_clientes',
  passivoImpostosVencidos: 'passivo_erratico:impostos_vencidos',
  passivoParcelamentos: 'passivo_erratico:parcelamentos',
  servicoDividaEmprestimos: 'servico_divida:emprestimos',
  infoEmprestimos: 'informativo:emprestimos',
  infoImpostosVencidosFora: 'informativo:impostos_vencidos_fora',
  infoParcelamentosFora: 'informativo:parcelamentos_fora',
  infoPagarOutros: 'informativo:pagar_outros',
  infoReceberOutros: 'informativo:receber_outros',
  infoVencidosReceberFora: 'informativo:vencidos_receber_fora',
  infoVencidosPagarFora: 'informativo:vencidos_pagar_fora',
  infoForaHorizonteReceber: 'informativo:fora_horizonte_receber',
  infoForaHorizontePagar: 'informativo:fora_horizonte_pagar',
} as const;

export function drillFaixaReceber(chave: NcgFaixaChave): string {
  return `receber:${chave}`;
}

export function drillFaixaPagar(chave: NcgFaixaChave): string {
  return `pagar:${chave}`;
}

/** Categorias que compõem "Contas a pagar" (PCO) / faixas a pagar. */
const CATEGORIAS_PAGAR_NCG: NcgCategoriaTitulo[] = ['fornecedor', 'imposto'];

function ehContasAPagarPco(t: NcgTituloClassificado): boolean {
  return t.destino === 'pco' && (t.categoria === 'fornecedor' || t.categoria === 'imposto');
}

/** Predicado do drill (null = chave desconhecida). */
export function predicadoDrillTitulos(drill: string): ((t: NcgTituloClassificado) => boolean) | null {
  switch (drill) {
    case NCG_DRILL.acoReceber:
      return (t) => t.categoria === 'receber' && t.destino === 'aco';
    case NCG_DRILL.pcoContasAPagar:
      return (t) => ehContasAPagarPco(t);
    case NCG_DRILL.pcoAdiantamentosClientes:
      return (t) => t.categoria === 'adiantamento_cliente' && t.destino === 'pco';
    case NCG_DRILL.passivoImpostosVencidos:
      return (t) => t.categoria === 'imposto' && t.subtipoImposto === 'vencido' && t.destino === 'passivo_erratico';
    case NCG_DRILL.passivoParcelamentos:
      return (t) =>
        t.categoria === 'imposto' && t.subtipoImposto === 'parcelamento' && t.destino === 'passivo_erratico';
    case NCG_DRILL.servicoDividaEmprestimos:
      return (t) => t.categoria === 'emprestimo' && t.destino === 'servico_divida';
    case NCG_DRILL.infoEmprestimos:
      return (t) => t.categoria === 'emprestimo' && t.destino === 'informativo';
    case NCG_DRILL.infoImpostosVencidosFora:
      return (t) => t.categoria === 'imposto' && t.subtipoImposto === 'vencido' && t.destino === 'informativo';
    case NCG_DRILL.infoParcelamentosFora:
      return (t) => t.categoria === 'imposto' && t.subtipoImposto === 'parcelamento' && t.destino === 'informativo';
    case NCG_DRILL.infoPagarOutros:
      return (t) => t.categoria === 'pagar_outros';
    case NCG_DRILL.infoReceberOutros:
      return (t) => t.categoria === 'receber_outros';
    case NCG_DRILL.infoVencidosReceberFora:
      return (t) => t.categoria === 'receber' && t.vencido && t.destino === 'informativo';
    case NCG_DRILL.infoVencidosPagarFora:
      return (t) => CATEGORIAS_PAGAR_NCG.includes(t.categoria) && t.vencido && t.destino === 'informativo';
    case NCG_DRILL.infoForaHorizonteReceber:
      return (t) => t.categoria === 'receber' && t.foraHorizonte;
    case NCG_DRILL.infoForaHorizontePagar:
      return (t) => CATEGORIAS_PAGAR_NCG.includes(t.categoria) && t.foraHorizonte;
    default:
      break;
  }
  const mReceber = /^receber:(.+)$/.exec(drill);
  if (mReceber) {
    const chave = mReceber[1] as NcgFaixaChave;
    if (!NCG_FAIXAS.some((f) => f.chave === chave)) return null;
    return (t) => t.categoria === 'receber' && t.faixa === chave && !t.foraHorizonte;
  }
  const mPagar = /^pagar:(.+)$/.exec(drill);
  if (mPagar) {
    const chave = mPagar[1] as NcgFaixaChave;
    if (!NCG_FAIXAS.some((f) => f.chave === chave)) return null;
    return (t) => CATEGORIAS_PAGAR_NCG.includes(t.categoria) && t.faixa === chave && !t.foraHorizonte;
  }
  return null;
}

export function filtrarTitulosPorDrill(
  titulos: NcgTituloClassificado[],
  drill: string
): NcgTituloClassificado[] | null {
  const pred = predicadoDrillTitulos(drill);
  if (!pred) return null;
  return titulos.filter(pred);
}

/** Soma de `valorConsiderado` (itens que entram no cálculo) de um drill. */
export function somarConsideradoDrill(titulos: NcgTituloClassificado[], drill: string): number {
  const lista = filtrarTitulosPorDrill(titulos, drill) ?? [];
  return arred2(lista.reduce((s, t) => s + t.valorConsiderado, 0));
}

/** Soma do saldo bruto (informativos e faixas). */
export function somarBrutoDrill(titulos: NcgTituloClassificado[], drill: string): number {
  const lista = filtrarTitulosPorDrill(titulos, drill) ?? [];
  return arred2(lista.reduce((s, t) => s + t.saldo, 0));
}

/* ------------------------------------------------------------------ */
/* Faixas e prazos                                                     */
/* ------------------------------------------------------------------ */

export function montarFaixasNcg(
  titulos: NcgTituloClassificado[],
  tipo: 'receber' | 'pagar',
  params: NcgParams
): NcgFaixaResumo[] {
  const out: NcgFaixaResumo[] = [];
  for (const f of NCG_FAIXAS) {
    const drill = tipo === 'receber' ? drillFaixaReceber(f.chave) : drillFaixaPagar(f.chave);
    let lista = filtrarTitulosPorDrill(titulos, drill) ?? [];
    // Pagar: grade/modal usam só o que entra no PCO (respeita categorias financeiras ligadas).
    if (tipo === 'pagar') lista = lista.filter((t) => t.destino === 'pco');
    // Faixa "a vencer" além do horizonte não existe (fica em fora_horizonte); vencida segue a flag.
    const incluida = f.vencido
      ? tipo === 'receber'
        ? params.incluirVencidosReceber
        : params.incluirVencidosPagar
      : true;
    const consideradoReceber = lista.reduce((s, t) => s + t.valorConsiderado, 0);
    const consideradoPagar = lista.reduce((s, t) => s + t.valorConsiderado, 0);
    out.push({
      chave: f.chave,
      label: f.label,
      vencido: f.vencido,
      pctRecuperacao: tipo === 'receber' && f.chavePct ? params.pctRecuperacao[f.chavePct] : null,
      titulos: lista.length,
      bruto: arred2(lista.reduce((s, t) => s + t.saldo, 0)),
      considerado: arred2(tipo === 'receber' ? consideradoReceber : consideradoPagar),
      incluida,
      drill,
    });
  }
  return out;
}

export type NcgPrazoTitulos = {
  /** Média ponderada pelo saldo de (vencimento − competência), em dias. */
  dias: number | null;
  /** Títulos com competência usados na média. */
  titulosBase: number;
  somaPeso: number;
  somaPesoDias: number;
};

/**
 * Prazo médio dos títulos: Σ(saldo × (vencimento − competência)) / Σ saldo, só títulos Nomus com competência.
 * Não é o PMR/PMP clássico por demonstrativo (sem receita/compras no período); é o prazo médio
 * concedido/obtido nos títulos em aberto. `null` se não houver base.
 */
export function prazoMedioTitulos(
  titulos: NcgTituloClassificado[],
  filtro: (t: NcgTituloClassificado) => boolean
): NcgPrazoTitulos {
  let peso = 0;
  let pesoDias = 0;
  let n = 0;
  for (const t of titulos) {
    if (!filtro(t) || !t.competencia) continue;
    const dias = diasEntreYmd(t.competencia, t.vencimento);
    if (!Number.isFinite(dias) || dias < 0 || dias > 720) continue;
    peso += t.saldo;
    pesoDias += t.saldo * dias;
    n += 1;
  }
  return {
    dias: peso > 0 ? Math.round((pesoDias / peso) * 10) / 10 : null,
    titulosBase: n,
    somaPeso: peso,
    somaPesoDias: pesoDias,
  };
}

export function prazoFornecedoresConfiavel(p: NcgPrazoTitulos): boolean {
  return p.dias != null && p.titulosBase >= NCG_PMP_MIN_TITULOS;
}

/* ------------------------------------------------------------------ */
/* Linhas de detalhe (modal)                                           */
/* ------------------------------------------------------------------ */

export type NcgTituloDetalheLinha = {
  origem: NcgTituloOrigem;
  idTitulo: number;
  empresa: string;
  idEmpresaDfc: number;
  pessoa: string | null;
  descricao: string | null;
  planoContas: string | null;
  idContaDfc: number | null;
  categoriaFinanceira: NcgCategoriaPagarChave | null;
  vencimento: string;
  diasParaVencer: number;
  faixa: NcgFaixaChave | null;
  categoria: NcgCategoriaTitulo;
  destino: NcgDestinoTitulo;
  saldo: number;
  pctAplicado: number | null;
  valorConsiderado: number;
  idPedido: number | null;
};

export type NcgResumoCategoriaLinha = {
  /** Chave estável: idContaDfc ou label normalizado. */
  chave: string;
  label: string;
  idContaDfc: number | null;
  categoriaFinanceira: NcgCategoriaPagarChave | null;
  titulos: number;
  /** Soma do valor que entra no cálculo (valorConsiderado). */
  valor: number;
  /** Soma do saldo bruto das linhas. */
  bruto: number;
};

export function mapearDetalheTitulo(t: NcgTituloClassificado): NcgTituloDetalheLinha {
  return {
    origem: t.origem,
    idTitulo: t.idTitulo,
    empresa: t.empresa,
    idEmpresaDfc: t.idEmpresaDfc,
    pessoa: t.pessoa,
    descricao: t.descricao,
    planoContas: t.planoContas,
    idContaDfc: t.idContaDfc,
    categoriaFinanceira: t.categoriaFinanceira,
    vencimento: t.vencimento,
    diasParaVencer: t.diasParaVencer,
    faixa: t.faixa,
    categoria: t.categoria,
    destino: t.destino,
    saldo: t.saldo,
    pctAplicado: t.pctAplicado,
    valorConsiderado: t.valorConsiderado,
    idPedido: t.idPedido,
  };
}

/** Agrega títulos por plano de contas (categoria financeira analítica). Soma = total do drill. */
export function agregarResumoPorPlanoContas(
  titulos: NcgTituloClassificado[],
  usarConsiderado: boolean
): NcgResumoCategoriaLinha[] {
  const map = new Map<
    string,
    {
      label: string;
      idContaDfc: number | null;
      categoriaFinanceira: NcgCategoriaPagarChave | null;
      titulos: number;
      valor: number;
      bruto: number;
    }
  >();
  for (const t of titulos) {
    const label = t.planoContas?.trim() || '(sem plano de contas)';
    const chave = t.idContaDfc != null ? `id:${t.idContaDfc}` : `nome:${label.toLowerCase()}`;
    const atual = map.get(chave);
    const addValor = usarConsiderado ? t.valorConsiderado : t.saldo;
    if (atual) {
      atual.titulos += 1;
      atual.valor += addValor;
      atual.bruto += t.saldo;
    } else {
      map.set(chave, {
        label,
        idContaDfc: t.idContaDfc,
        categoriaFinanceira: t.categoriaFinanceira,
        titulos: 1,
        valor: addValor,
        bruto: t.saldo,
      });
    }
  }
  return [...map.entries()]
    .map(([chave, v]) => ({
      chave,
      label: v.label,
      idContaDfc: v.idContaDfc,
      categoriaFinanceira: v.categoriaFinanceira,
      titulos: v.titulos,
      valor: arred2(v.valor),
      bruto: arred2(v.bruto),
    }))
    .sort((a, b) => b.valor - a.valor || a.label.localeCompare(b.label, 'pt-BR'));
}