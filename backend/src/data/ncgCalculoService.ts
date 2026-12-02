/**
 * NCG (Necessidade de Capital de Giro) — orquestração do cálculo.
 *
 * FÓRMULAS (todas sobre dados reais; nada é estimado sem aviso)
 *   ACO  = Receber (a vencer no horizonte + vencidos × % recuperação) + Estoques + Adiantamentos a fornecedores
 *   PCO  = Fornecedores + A pagar projetado de MP (só aba projetada) + Impostos correntes
 *          + Obrigações trabalhistas (DFC 12.9, id 294) + Adiantamentos de clientes
 *   NCG  = ACO − PCO
 *   Necessidade total = NCG + Passivo errático + Serviço da dívida − Saldo de caixa
 *     - Passivo errático: impostos vencidos em atraso e parcelamentos de impostos no horizonte
 *       (entram só se o parâmetro correspondente estiver ligado).
 *     - Serviço da dívida: parcelas de empréstimos no horizonte (só se o parâmetro estiver ligado).
 *     - Empréstimos (contas 314/321/289/371) NUNCA entram na NCG.
 *   Saldo de caixa: `dfcSaldosBancarios` (saldo final de hoje; allowlist Caixa inicial/final da DFC).
 *
 * ADIANTAMENTOS A FORNECEDORES: não há marcação confiável (nem coluna equivalente a `geraAdiantamento`
 *   do lado do pagar nem conta analítica na árvore DFC) → valor 0 + aviso (não é inventado).
 * ADIANTAMENTOS DE CLIENTES: títulos a receber com `parcelapagamento.geraAdiantamento = 1` (Nomus) saem do
 *   Receber e entram no PCO (100%, vencidos ou a vencer até o fim do horizonte). Como a marcação só existe
 *   no Nomus, na prática afeta Só Aço / Só Móveis.
 *
 * INTEGRIDADE grade == modal (regra do projeto): cada linha da grade usa `somarConsideradoDrill` /
 *   `somarBrutoDrill` sobre os MESMOS títulos classificados que o detalhe (`filtrarTitulosPorDrill`);
 *   estoque soma os mesmos itens listados no detalhe.
 *
 * NCG PROJETADA (só Só Aço) — SIMPLIFICADA, documentada:
 *   - Necessidade de MP = empenho líquido (`consultarEmpenhoLiquidoPorIds`, mesma regra da Consulta de
 *     Estoque, sem "considerar requisições") dos produtos MP vinculados aos setores 2 e 19.
 *   - Compras a fazer (por produto) = max(0, necessidade − saldo nos setores 2+19 configurados),
 *     valorizadas pelo último custo da precificação.
 *   - A pagar projetado MP: as compras são pagas em hoje + prazo médio de fornecedores (PMP dos títulos
 *     em aberto se houver ≥ NCG_PMP_MIN_TITULOS títulos com competência; senão 30 dias). Só entra no PCO
 *     se esse prazo cai dentro do horizonte; caso contrário vale 0 (fora do horizonte).
 *   - Receber projetado: parcelas dos PDs confirmados (carteira, "Saldo a Receber" já líquido de
 *     adiantamento) com Data Proj Venc dentro do horizonte — `queryDfcProjecaoReceitasDetalhe` (Só Aço).
 *   - Simplificação: o estoque consumido pelos PDs NÃO é abatido do ACO projetado.
 */
import {
  consultarEmpenhoLiquidoPorIds,
} from './consultaEstoqueRepository.js';
import { queryDfcProjecaoReceitasDetalhe, type DfcProjecaoReceitaParcelaLinha } from './dfcProjecaoReceitasRepository.js';
import { agregarSaldosBancariosParaGrade } from './dfcSaldosBancariosAgregar.js';
import { queryDfcSaldosBancarios } from './dfcSaldosBancariosRepository.js';
import { resolverContasCaixaInicialFinal } from './dfcContasCaixaConstantes.js';
import { invalidarCacheNomus } from './dfcNomusRepository.js';
import { invalidarCacheShop9 } from './dfcShop9Repository.js';
import { queryDreCpvSoAco } from './dreCpvSoAcoRepository.js';
import { aplicarLimiteDetalhe } from './detalheLimite.js';
import {
  carregarNcgEstoque,
  invalidarCacheNcgEstoque,
  listarProdutosMpVinculadosSetores,
  obterDadosProdutosNomus,
  type NcgEstoqueItem,
  type NcgEstoqueResultado,
  type NcgEstoqueSetorResumo,
} from './ncgEstoqueRepository.js';
import {
  NCG_ABAS,
  NCG_CACHE_PROJETADA_MS,
  NCG_CACHE_SNAPSHOT_MS,
  NCG_LIMITE_DETALHE,
  NCG_PME_JANELA_DIAS,
  NCG_PRAZO_FORNECEDORES_PADRAO_DIAS,
  NCG_SETORES_MP_PROJETADA,
  NCG_UNIDADES_BASE,
  NCG_UNIDADES_DEF,
  NCG_VERSAO_CALCULO,
  ehNcgUnidade,
  type NcgAba,
  type NcgParams,
  type NcgUnidade,
  type NcgUnidadeBase,
} from './ncgConstantes.js';
import { obterNcgParamsUnidade } from './ncgParamsRepository.js';
import {
  NCG_DRILL,
  carregarTitulosAbertosNcg,
  classificarTitulosNcg,
  filtrarTitulosPorDrill,
  hojeYmdLocalNcg,
  mapearDetalheTitulo,
  montarFaixasNcg,
  prazoFornecedoresConfiavel,
  prazoMedioTitulos,
  somarBrutoDrill,
  somarConsideradoDrill,
  somarDiasYmd,
  type NcgFaixaResumo,
  type NcgPrazoTitulos,
  type NcgTituloClassificado,
  type NcgTituloDetalheLinha,
} from './ncgTitulosRepository.js';
import { obterValoresUnitariosUltimaEntrada } from '../services/precificacaoCustoUltimaEntradaService.js';

/* ------------------------------------------------------------------ */
/* Tipos públicos                                                      */
/* ------------------------------------------------------------------ */

/** Erro de parâmetro inválido (o controller responde 400). */
export class NcgErroParametro extends Error {}

export type NcgItemBreakdown = {
  chave: string;
  label: string;
  valor: number;
  /** Chave para `GET /ncg/detalhe?drill=` (null = sem detalhe). */
  drill: string | null;
  nota?: string | null;
};

export type NcgCard = {
  id: string;
  label: string;
  valor: number;
  /** Fórmula/origem resumida para tooltip. */
  nota?: string;
};

export type NcgInformativo = {
  chave: string;
  label: string;
  valor: number;
  titulos: number;
  drill: string;
  motivo: string;
};

export type NcgComprasMpItem = {
  idProduto: number;
  codigo: string | null;
  descricao: string | null;
  necessidade: number;
  estoque: number;
  comprar: number;
  valorUnitario: number | null;
  valor: number;
};

type NcgProjetadaDados = {
  prazoFornecedoresDias: number;
  prazoOrigem: 'titulos' | 'padrao';
  pagoNoHorizonte: boolean;
  receberPds: { total: number; parcelas: DfcProjecaoReceitaParcelaLinha[] };
  comprasMp: {
    itens: NcgComprasMpItem[];
    valorTotal: number;
    valorNoHorizonte: number;
    itensSemCusto: number;
    produtosAvaliados: number;
  };
};

type NcgSnapshotUnidade = {
  unidade: NcgUnidadeBase;
  aba: NcgAba;
  hoje: string;
  fimHorizonte: string;
  params: NcgParams;
  titulos: NcgTituloClassificado[];
  estoque: NcgEstoqueResultado;
  caixa: number;
  projetada: NcgProjetadaDados | null;
  prazoReceber: NcgPrazoTitulos;
  prazoFornecedores: NcgPrazoTitulos;
  cpvJanela: number | null;
  avisos: string[];
};

export type NcgPayload = {
  versaoCalculo: number;
  unidade: NcgUnidade;
  unidadeLabel: string;
  aba: NcgAba;
  geradoEm: string;
  hoje: string;
  horizonte: { inicio: string; fim: string; dias: number | null };
  params: NcgParams | null;
  paramsPorUnidade: Record<string, NcgParams>;
  cards: NcgCard[];
  aco: { total: number; itens: NcgItemBreakdown[] };
  pco: { total: number; itens: NcgItemBreakdown[] };
  ncg: number;
  passivoErratico: { total: number; itens: NcgItemBreakdown[] };
  servicoDivida: { total: number; itens: NcgItemBreakdown[] };
  saldoCaixa: number;
  necessidadeTotal: {
    ncg: number;
    passivoErratico: number;
    servicoDivida: number;
    saldoCaixa: number;
    total: number;
    formula: string;
  };
  estoquePorSetor: NcgEstoqueSetorResumo[];
  faixasReceber: NcgFaixaResumo[];
  faixasPagar: NcgFaixaResumo[];
  prazos: {
    pmrDias: number | null;
    pmeDias: number | null;
    pmpDias: number | null;
    cicloOperacionalDias: number | null;
    cicloFinanceiroDias: number | null;
    notas: string[];
  };
  fleuriet: {
    situacao: string | null;
    status: 'sem_dados';
    mensagem: string;
    ncg: number;
    ccl: number | null;
    tsf: number | null;
  };
  informativos: NcgInformativo[];
  projetada: {
    prazoFornecedoresDias: number | null;
    prazoOrigem: 'titulos' | 'padrao' | null;
    pagoNoHorizonte: boolean | null;
    comprasMpTotal: number;
    comprasMpNoHorizonte: number;
    receberPdsTotal: number;
    produtosAvaliados: number;
    itensSemCusto: number;
  } | null;
  avisos: string[];
  origemDocs: Record<string, string>;
};

export type NcgDetalheResposta = {
  unidade: NcgUnidade;
  aba: NcgAba;
  drill: string;
  titulo: string;
  tipo: 'titulos' | 'estoque' | 'projetada_receber' | 'projetada_compras';
  /** Soma dos valores que compõem o valor da grade para este drill. */
  total: number;
  /** Só em drills com parte fora do cálculo (ex.: compras de MP fora do horizonte): soma bruta das linhas. */
  totalBruto?: number;
  quantidadeTotal: number;
  linhas: unknown[];
  truncado: boolean;
  avisos: string[];
};

/* ------------------------------------------------------------------ */
/* Utilidades                                                          */
/* ------------------------------------------------------------------ */

function arred2(n: number): number {
  return Math.round(n * 100) / 100;
}

function dividir(a: number, b: number): number | null {
  return b !== 0 && Number.isFinite(b) ? a / b : null;
}

function arred1(n: number | null): number | null {
  return n == null || !Number.isFinite(n) ? null : Math.round(n * 10) / 10;
}

function unidadesDe(unidade: NcgUnidade): NcgUnidadeBase[] {
  return unidade === 'consolidado' ? [...NCG_UNIDADES_BASE] : [unidade];
}

function labelUnidade(unidade: NcgUnidade): string {
  return unidade === 'consolidado' ? 'Consolidado' : NCG_UNIDADES_DEF[unidade].label;
}

export function validarUnidadeNcg(v: unknown): NcgUnidade {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s) return 'so_aco';
  if (!ehNcgUnidade(s)) {
    throw new NcgErroParametro(
      `Unidade inválida. Use: ${['so_aco', 'so_moveis_rn', 'so_refrigeracao', 'consolidado'].join(', ')}.`
    );
  }
  return s;
}

export function validarAbaNcg(v: unknown): NcgAba {
  const s = typeof v === 'string' ? v.trim().toLowerCase() : '';
  if (!s) return 'atual';
  if (!(NCG_ABAS as readonly string[]).includes(s)) {
    throw new NcgErroParametro('Aba inválida. Use: atual ou projetada.');
  }
  return s as NcgAba;
}

/* ------------------------------------------------------------------ */
/* Saldo de caixa                                                      */
/* ------------------------------------------------------------------ */

/**
 * Saldo final de hoje das contas da allowlist do Caixa inicial/final da DFC, filtrando
 * `contabancaria.idEmpresa` RAW do Nomus da unidade. Shop9 (Refrigeração / RN) ainda não tem fonte de
 * saldo bancário na DFC (placeholders zerados) → 0 + aviso.
 */
async function carregarSaldoCaixa(
  unidade: NcgUnidadeBase,
  hoje: string
): Promise<{ saldo: number; avisos: string[] }> {
  const avisos: string[] = [];
  const def = NCG_UNIDADES_DEF[unidade];
  const { linhas, erro } = await queryDfcSaldosBancarios({ dataInicio: hoje, dataFim: hoje });
  if (erro && linhas.length === 0) {
    avisos.push(`Saldo de caixa (${def.label}) indisponível: ${erro}. Considerado R$ 0,00.`);
    return { saldo: 0, avisos };
  }
  const grade = agregarSaldosBancariosParaGrade(linhas, {
    dataInicio: hoje,
    dataFim: hoje,
    granularidade: 'dia',
    idEmpresas: def.idsEmpresaNomusCaixa,
    contasBancarias: resolverContasCaixaInicialFinal([]),
  });
  const saldo = arred2(grade.saldosFinais[hoje] ?? 0);
  if (unidade === 'so_refrigeracao' || unidade === 'so_moveis_rn') {
    avisos.push(
      `Saldo de caixa de ${unidade === 'so_refrigeracao' ? 'Só Refrigeração' : 'RN Marques'} (Shop9) não está disponível na DFC (contas placeholder zeradas); só entra o saldo Nomus da allowlist.`
    );
  }
  return { saldo, avisos };
}

/* ------------------------------------------------------------------ */
/* PME (Só Aço) — CPV da janela                                        */
/* ------------------------------------------------------------------ */

let cacheCpv: { at: number; ymd: string; valor: number | null; erro?: string } | null = null;

/** CPV (direto + indireto, líquido de MKP) do Só Aço nos últimos NCG_PME_JANELA_DIAS dias (DRE CPV). */
async function carregarCpvSoAcoJanela(hoje: string): Promise<{ valor: number | null; erro?: string }> {
  if (cacheCpv && cacheCpv.ymd === hoje && Date.now() - cacheCpv.at < NCG_CACHE_PROJETADA_MS) {
    return { valor: cacheCpv.valor, erro: cacheCpv.erro };
  }
  const dataInicio = somarDiasYmd(hoje, -NCG_PME_JANELA_DIAS);
  const r = await queryDreCpvSoAco({ dataInicio, dataFim: hoje });
  if (r.erro) {
    cacheCpv = { at: Date.now(), ymd: hoje, valor: null, erro: r.erro };
    return { valor: null, erro: r.erro };
  }
  const total = [...r.direto, ...r.indireto].reduce((s, l) => s + l.custoTotal, 0);
  const valor = total > 0 ? arred2(total) : null;
  cacheCpv = { at: Date.now(), ymd: hoje, valor };
  return { valor };
}

/* ------------------------------------------------------------------ */
/* NCG Projetada — necessidade de MP                                   */
/* ------------------------------------------------------------------ */

type EmpenhoMpCache = { at: number; empenho: Map<number, number>; produtos: number };
let cacheEmpenhoMp: EmpenhoMpCache | null = null;
let emVooEmpenhoMp: Promise<EmpenhoMpCache> | null = null;

/** Empenho líquido de MP (setores 2/19). Pesado (~minutos na 1ª vez): cache de 30 min + dedupe. */
async function carregarEmpenhoMpSoAco(force: boolean): Promise<EmpenhoMpCache> {
  if (!force && cacheEmpenhoMp && Date.now() - cacheEmpenhoMp.at < NCG_CACHE_PROJETADA_MS) return cacheEmpenhoMp;
  if (emVooEmpenhoMp) return emVooEmpenhoMp;
  emVooEmpenhoMp = (async () => {
    const ids = await listarProdutosMpVinculadosSetores(NCG_SETORES_MP_PROJETADA);
    const empenho = await consultarEmpenhoLiquidoPorIds(ids, false);
    const cache: EmpenhoMpCache = { at: Date.now(), empenho, produtos: ids.length };
    cacheEmpenhoMp = cache;
    return cache;
  })().finally(() => {
    emVooEmpenhoMp = null;
  });
  return emVooEmpenhoMp;
}

async function montarProjetada(
  params: NcgParams,
  hoje: string,
  fimHorizonte: string,
  estoque: NcgEstoqueResultado,
  prazoFornecedores: NcgPrazoTitulos,
  force: boolean,
  avisos: string[]
): Promise<NcgProjetadaDados> {
  // Prazo médio de fornecedores: PMP dos títulos em aberto quando confiável; senão 30 dias.
  const confiavel = prazoFornecedoresConfiavel(prazoFornecedores);
  const prazoFornecedoresDias = confiavel ? Math.round(prazoFornecedores.dias as number) : NCG_PRAZO_FORNECEDORES_PADRAO_DIAS;
  const prazoOrigem: 'titulos' | 'padrao' = confiavel ? 'titulos' : 'padrao';
  if (!confiavel) {
    avisos.push(
      `Prazo médio de fornecedores sem base suficiente de títulos com competência: assumido ${NCG_PRAZO_FORNECEDORES_PADRAO_DIAS} dias nas compras projetadas.`
    );
  }
  const pagoNoHorizonte = prazoFornecedoresDias <= params.horizonteDias;
  if (!pagoNoHorizonte) {
    avisos.push(
      `Prazo de pagamento de fornecedores (${prazoFornecedoresDias} d) excede o horizonte (${params.horizonteDias} d): compras de MP projetadas não entram no PCO.`
    );
  }

  // Receber projetado (PDs confirmados) — carteira financeira, Só Aço.
  const rec = await queryDfcProjecaoReceitasDetalhe({
    dataInicio: hoje,
    dataFim: fimHorizonte,
    granularidade: 'dia',
  });
  if (rec.erro) avisos.push(`Receber projetado (PDs confirmados) indisponível: ${rec.erro}`);
  const parcelas = rec.erro ? [] : rec.linhas;
  const totalReceber = arred2(parcelas.reduce((s, p) => s + p.valorParcela, 0));

  // Necessidade líquida de MP → compras a fazer
  const emp = await carregarEmpenhoMpSoAco(force);
  const saldoPorProduto = new Map<number, number>();
  for (const it of estoque.itens) {
    if (it.origem !== 'nomus' || !(NCG_SETORES_MP_PROJETADA as readonly number[]).includes(it.idSetor)) continue;
    saldoPorProduto.set(it.idProduto, (saldoPorProduto.get(it.idProduto) ?? 0) + it.qtde);
  }
  const candidatos: Array<{ idProduto: number; necessidade: number; estoque: number; comprar: number }> = [];
  for (const [idProduto, necessidade] of emp.empenho) {
    if (!(necessidade > 0)) continue;
    const saldo = saldoPorProduto.get(idProduto) ?? 0;
    const comprar = Math.max(0, necessidade - saldo);
    if (comprar > 0) candidatos.push({ idProduto, necessidade, estoque: saldo, comprar });
  }

  const idsComprar = candidatos.map((c) => c.idProduto);
  const [valores, dadosProduto] = await Promise.all([
    obterValoresUnitariosUltimaEntrada(idsComprar),
    obterDadosProdutosNomus(idsComprar),
  ]);

  const itens: NcgComprasMpItem[] = candidatos
    .map((c) => {
      const vu = valores.get(c.idProduto) ?? null;
      const dados = dadosProduto.get(c.idProduto);
      return {
        idProduto: c.idProduto,
        codigo: dados?.codigo ?? null,
        descricao: dados?.descricao ?? null,
        necessidade: arred2(c.necessidade),
        estoque: arred2(c.estoque),
        comprar: arred2(c.comprar),
        valorUnitario: vu != null && vu > 0 ? vu : null,
        valor: vu != null && vu > 0 ? arred2(c.comprar * vu) : 0,
      };
    })
    .sort((a, b) => b.valor - a.valor);

  const valorTotal = arred2(itens.reduce((s, i) => s + i.valor, 0));
  const itensSemCusto = itens.filter((i) => i.valorUnitario == null).length;
  if (itensSemCusto > 0) {
    avisos.push(
      `Compras projetadas de MP: ${itensSemCusto} produto(s) sem último custo na precificação entraram com valor R$ 0,00.`
    );
  }
  avisos.push(
    'NCG projetada simplificada: o estoque consumido pelos PDs não é abatido do ACO; compras de MP pagas em hoje + prazo médio de fornecedores.'
  );

  return {
    prazoFornecedoresDias,
    prazoOrigem,
    pagoNoHorizonte,
    receberPds: { total: totalReceber, parcelas },
    comprasMp: {
      itens,
      valorTotal,
      valorNoHorizonte: pagoNoHorizonte ? valorTotal : 0,
      itensSemCusto,
      produtosAvaliados: emp.produtos,
    },
  };
}

/* ------------------------------------------------------------------ */
/* Snapshot por unidade (cache curto p/ grade == modal)                */
/* ------------------------------------------------------------------ */

const cacheSnapshots = new Map<string, { at: number; snap: NcgSnapshotUnidade }>();
const emVooSnapshots = new Map<string, Promise<NcgSnapshotUnidade>>();

function chaveSnapshot(unidade: NcgUnidadeBase, aba: NcgAba, params: NcgParams, hoje: string): string {
  return `${NCG_VERSAO_CALCULO}|${unidade}|${aba}|${hoje}|${JSON.stringify(params)}`;
}

export function invalidarCacheNcg(): void {
  cacheSnapshots.clear();
  invalidarCacheNcgEstoque();
  cacheEmpenhoMp = null;
  cacheCpv = null;
  invalidarCacheNomus();
  invalidarCacheShop9();
}

async function calcularSnapshot(
  unidade: NcgUnidadeBase,
  aba: NcgAba,
  params: NcgParams,
  hoje: string,
  force: boolean
): Promise<NcgSnapshotUnidade> {
  const def = NCG_UNIDADES_DEF[unidade];
  const fimHorizonte = somarDiasYmd(hoje, params.horizonteDias);
  const avisos: string[] = [];

  const [titulosRes, estoque, caixa] = await Promise.all([
    carregarTitulosAbertosNcg(def.idsEmpresaDfc),
    carregarNcgEstoque(params.setoresEstoque, { force }),
    carregarSaldoCaixa(unidade, hoje),
  ]);
  avisos.push(...titulosRes.avisos, ...estoque.avisos, ...caixa.avisos);

  const titulos = classificarTitulosNcg(titulosRes.titulos, hoje, params);
  const prazoReceber = prazoMedioTitulos(titulos, (t) => t.categoria === 'receber');
  const prazoFornecedores = prazoMedioTitulos(titulos, (t) => t.categoria === 'fornecedor');

  if (params.setoresEstoque.nomus.length === 0 && params.setoresEstoque.shop9Filiais.length === 0) {
    avisos.push('Nenhum setor/filial de estoque selecionado: estoque considerado R$ 0,00.');
  }
  avisos.push(
    'Adiantamentos a fornecedores não são detectáveis na DFC (sem marcação nem conta analítica): considerados R$ 0,00.'
  );
  if (def.idsEmpresaDfc.includes(3) || def.idsEmpresaDfc.includes(4)) {
    avisos.push(
      `${def.label}: títulos Shop9 sem data de emissão/competência — PMR/PMP usam só títulos Nomus com competência.`
    );
  }

  let cpvJanela: number | null = null;
  if (unidade === 'so_aco') {
    const cpv = await carregarCpvSoAcoJanela(hoje);
    cpvJanela = cpv.valor;
    if (cpv.erro) avisos.push(`PME indisponível (CPV do DRE): ${cpv.erro}`);
  }

  let projetada: NcgProjetadaDados | null = null;
  if (aba === 'projetada') {
    projetada = await montarProjetada(params, hoje, fimHorizonte, estoque, prazoFornecedores, force, avisos);
  }

  return {
    unidade,
    aba,
    hoje,
    fimHorizonte,
    params,
    titulos,
    estoque,
    caixa: caixa.saldo,
    projetada,
    prazoReceber,
    prazoFornecedores,
    cpvJanela,
    avisos: [...new Set(avisos)],
  };
}

async function obterSnapshot(
  unidade: NcgUnidadeBase,
  aba: NcgAba,
  force: boolean
): Promise<NcgSnapshotUnidade> {
  const params = obterNcgParamsUnidade(unidade);
  const hoje = hojeYmdLocalNcg();
  const chave = chaveSnapshot(unidade, aba, params, hoje);
  if (!force) {
    const hit = cacheSnapshots.get(chave);
    if (hit && Date.now() - hit.at < NCG_CACHE_SNAPSHOT_MS) return hit.snap;
    const emVoo = emVooSnapshots.get(chave);
    if (emVoo) return emVoo;
  }
  const p = calcularSnapshot(unidade, aba, params, hoje, force)
    .then((snap) => {
      cacheSnapshots.set(chave, { at: Date.now(), snap });
      return snap;
    })
    .finally(() => {
      emVooSnapshots.delete(chave);
    });
  emVooSnapshots.set(chave, p);
  return p;
}

async function obterSnapshots(unidade: NcgUnidade, aba: NcgAba, force: boolean): Promise<NcgSnapshotUnidade[]> {
  const lista = unidadesDe(unidade);
  // Estoques Nomus/Shop9 são carregados uma vez (cache + dedupe); as unidades rodam em paralelo.
  return Promise.all(lista.map((u) => obterSnapshot(u, aba, force)));
}

function validarAbaParaUnidade(unidade: NcgUnidade, aba: NcgAba): void {
  if (aba === 'projetada' && unidade !== 'so_aco') {
    throw new NcgErroParametro('A aba "projetada" está disponível apenas para a unidade so_aco.');
  }
}

/* ------------------------------------------------------------------ */
/* Montagem do payload                                                 */
/* ------------------------------------------------------------------ */

function somarItens(listas: NcgItemBreakdown[][]): NcgItemBreakdown[] {
  const map = new Map<string, NcgItemBreakdown>();
  for (const lista of listas) {
    for (const it of lista) {
      const atual = map.get(it.chave);
      if (atual) atual.valor = arred2(atual.valor + it.valor);
      else map.set(it.chave, { ...it });
    }
  }
  return [...map.values()];
}

function somarFaixas(listas: NcgFaixaResumo[][]): NcgFaixaResumo[] {
  const map = new Map<string, NcgFaixaResumo>();
  for (const lista of listas) {
    for (const f of lista) {
      const atual = map.get(f.chave);
      if (!atual) {
        map.set(f.chave, { ...f });
        continue;
      }
      atual.titulos += f.titulos;
      atual.bruto = arred2(atual.bruto + f.bruto);
      atual.considerado = arred2(atual.considerado + f.considerado);
      atual.incluida = atual.incluida || f.incluida;
      if (atual.pctRecuperacao !== f.pctRecuperacao) atual.pctRecuperacao = null;
    }
  }
  return [...map.values()];
}

function itensDaSnapshot(snap: NcgSnapshotUnidade): {
  aco: NcgItemBreakdown[];
  pco: NcgItemBreakdown[];
  passivo: NcgItemBreakdown[];
  servico: NcgItemBreakdown[];
} {
  const t = snap.titulos;
  const aco: NcgItemBreakdown[] = [
    {
      chave: 'receber',
      label: 'Contas a receber (a vencer no horizonte + vencidos × % recuperação)',
      valor: somarConsideradoDrill(t, NCG_DRILL.acoReceber),
      drill: NCG_DRILL.acoReceber,
    },
    {
      chave: 'estoques',
      label: 'Estoques',
      valor: snap.estoque.total,
      drill: 'estoque:todos',
    },
    {
      chave: 'adiantamentos_fornecedores',
      label: 'Adiantamentos a fornecedores',
      valor: 0,
      drill: null,
      nota: 'Não detectável na DFC — considerado R$ 0,00.',
    },
  ];
  const pco: NcgItemBreakdown[] = [
    {
      chave: 'fornecedores',
      label: 'Fornecedores',
      valor: somarConsideradoDrill(t, NCG_DRILL.pcoFornecedores),
      drill: NCG_DRILL.pcoFornecedores,
    },
    {
      chave: 'impostos_correntes',
      label: 'Impostos correntes',
      valor: somarConsideradoDrill(t, NCG_DRILL.pcoImpostosCorrentes),
      drill: NCG_DRILL.pcoImpostosCorrentes,
    },
    {
      chave: 'obrigacoes_trabalhistas',
      label: 'Obrigações trabalhistas (DFC 12.9)',
      valor: somarConsideradoDrill(t, NCG_DRILL.pcoTrabalhistas),
      drill: NCG_DRILL.pcoTrabalhistas,
    },
    {
      chave: 'adiantamentos_clientes',
      label: 'Adiantamentos de clientes',
      valor: somarConsideradoDrill(t, NCG_DRILL.pcoAdiantamentosClientes),
      drill: NCG_DRILL.pcoAdiantamentosClientes,
    },
  ];
  if (snap.aba === 'projetada' && snap.projetada) {
    aco.splice(1, 0, {
      chave: 'receber_projetado_pds',
      label: 'Receber projetado — PDs confirmados no horizonte (líquido de adiantamento)',
      valor: snap.projetada.receberPds.total,
      drill: 'projetada:receber_pds',
    });
    pco.splice(1, 0, {
      chave: 'pagar_projetado_mp',
      label: 'A pagar projetado de MP (compras a fazer, só projetada)',
      valor: snap.projetada.comprasMp.valorNoHorizonte,
      drill: 'projetada:compras_mp',
      nota: snap.projetada.pagoNoHorizonte
        ? `Pago em ${snap.projetada.prazoFornecedoresDias} dias (${snap.projetada.prazoOrigem === 'titulos' ? 'PMP dos títulos' : 'padrão'}).`
        : 'Prazo de pagamento fora do horizonte — não entra.',
    });
  }
  const passivo: NcgItemBreakdown[] = [
    {
      chave: 'impostos_vencidos_atraso',
      label: 'Impostos vencidos em atraso',
      valor: somarConsideradoDrill(t, NCG_DRILL.passivoImpostosVencidos),
      drill: NCG_DRILL.passivoImpostosVencidos,
    },
    {
      chave: 'parcelamentos_impostos_horizonte',
      label: 'Parcelamentos de impostos no horizonte',
      valor: somarConsideradoDrill(t, NCG_DRILL.passivoParcelamentos),
      drill: NCG_DRILL.passivoParcelamentos,
    },
  ];
  const servico: NcgItemBreakdown[] = [
    {
      chave: 'parcelas_emprestimos_horizonte',
      label: 'Parcelas de empréstimos no horizonte',
      valor: somarConsideradoDrill(t, NCG_DRILL.servicoDividaEmprestimos),
      drill: NCG_DRILL.servicoDividaEmprestimos,
    },
  ];
  return { aco, pco, passivo, servico };
}

function informativosDaSnapshot(snap: NcgSnapshotUnidade): NcgInformativo[] {
  const defs: Array<{ chave: string; label: string; drill: string; motivo: string }> = [
    {
      chave: 'emprestimos_fora_ncg',
      label: 'Empréstimos em aberto fora da NCG',
      drill: NCG_DRILL.infoEmprestimos,
      motivo: 'Dívida bancária/empréstimos (contas 289, 371, 314, 321) nunca entram na NCG.',
    },
    {
      chave: 'impostos_vencidos_fora',
      label: 'Impostos vencidos fora do cálculo',
      drill: NCG_DRILL.infoImpostosVencidosFora,
      motivo: 'Parâmetro "incluir impostos vencidos em atraso" desligado.',
    },
    {
      chave: 'parcelamentos_impostos_fora',
      label: 'Parcelamentos de impostos fora do cálculo',
      drill: NCG_DRILL.infoParcelamentosFora,
      motivo: 'Parâmetro "incluir parcelamentos de impostos no horizonte" desligado (ou fora do horizonte).',
    },
    {
      chave: 'vencidos_receber_fora',
      label: 'Receber vencido fora do cálculo',
      drill: NCG_DRILL.infoVencidosReceberFora,
      motivo: 'Parâmetro "incluir vencidos a receber" desligado.',
    },
    {
      chave: 'vencidos_pagar_fora',
      label: 'Pagar vencido (fornecedores/trabalhista) fora do cálculo',
      drill: NCG_DRILL.infoVencidosPagarFora,
      motivo: 'Parâmetro "incluir vencidos a pagar" desligado.',
    },
    {
      chave: 'receber_fora_horizonte',
      label: 'Receber com vencimento após o horizonte',
      drill: NCG_DRILL.infoForaHorizonteReceber,
      motivo: 'Vencimento além do horizonte configurado.',
    },
    {
      chave: 'pagar_fora_horizonte',
      label: 'Pagar (fornecedores/impostos/trabalhista) após o horizonte',
      drill: NCG_DRILL.infoForaHorizontePagar,
      motivo: 'Vencimento além do horizonte configurado.',
    },
    {
      chave: 'pagar_outras_contas',
      label: 'Outras contas a pagar (despesas, financeiro, investimento)',
      drill: NCG_DRILL.infoPagarOutros,
      motivo: 'Fora da definição de PCO (fornecedores + impostos + trabalhistas + adiantamentos de clientes).',
    },
    {
      chave: 'receber_outras_contas',
      label: 'Outros recebimentos (financeiros, imobilizado, outras movimentações)',
      drill: NCG_DRILL.infoReceberOutros,
      motivo: 'Não são contas a receber de clientes.',
    },
  ];
  const out: NcgInformativo[] = [];
  for (const d of defs) {
    const lista = filtrarTitulosPorDrill(snap.titulos, d.drill) ?? [];
    if (lista.length === 0) continue;
    out.push({
      chave: d.chave,
      label: d.label,
      valor: somarBrutoDrill(snap.titulos, d.drill),
      titulos: lista.length,
      drill: d.drill,
      motivo: d.motivo,
    });
  }
  return out;
}

function somarInformativos(listas: NcgInformativo[][]): NcgInformativo[] {
  const map = new Map<string, NcgInformativo>();
  for (const lista of listas) {
    for (const i of lista) {
      const atual = map.get(i.chave);
      if (atual) {
        atual.valor = arred2(atual.valor + i.valor);
        atual.titulos += i.titulos;
      } else {
        map.set(i.chave, { ...i });
      }
    }
  }
  return [...map.values()];
}

const ORIGEM_DOCS: Record<string, string> = {
  receber_pagar:
    'Títulos em aberto da DFC (Nomus agendamentofinanceiro agregado por título + Shop9 Financeiro_Contas sem baixa).',
  empresa: 'Id lógico DFC por nome/centro de custo (resolverIdEmpresaDfc): 1 Só Aço, 2 Só Móveis, 3 Só Refrigeração, 4 RN Marques.',
  estoque_nomus:
    'saldoestoque_produto (último saldo por produto × setor). Só Aço setores 2 e 19 valorizados pelo último custo da precificação; Móveis/RN (34, 35, 39) pelo custo médio Nomus.',
  estoque_shop9:
    'Estoque_Atual (filiais 1 e 6) × último custo unitário do produto (Movimento_Prod_Serv.Preco_Custo_Medio ÷ Quantidade da movimentação mais recente).',
  caixa: 'dfcSaldosBancarios — saldo final de hoje (allowlist Caixa inicial/final da DFC).',
  impostos: 'Contas DFC 1.3 / 9 / 11.3 + dívidas 12.4, 12.5, 12.8 (ids 290, 291, 293) + nome com imposto.',
  trabalhistas: 'Conta DFC 12.9 Dívida Trabalhista (id 294).',
  emprestimos: 'Contas DFC 289, 371, 314, 321 — nunca na NCG; serviço da dívida só com parâmetro ligado.',
  adiantamentos_clientes: 'Nomus parcelapagamento.geraAdiantamento = 1 (títulos a receber que geram adiantamento).',
  projetada:
    'Só Aço: empenho líquido de MP (Consulta de Estoque) − saldo setores 2+19; receber de PDs confirmados (carteira financeira).',
  prazos:
    'PMR/PMP = prazo médio ponderado dos títulos em aberto (vencimento − competência, Nomus); PME (Só Aço) = estoque ÷ (CPV do DRE nos últimos 90 dias ÷ 90).',
};

function montarPayload(
  unidade: NcgUnidade,
  aba: NcgAba,
  snaps: NcgSnapshotUnidade[]
): NcgPayload {
  const hoje = snaps[0]!.hoje;
  const partes = snaps.map(itensDaSnapshot);
  const acoItens = somarItens(partes.map((p) => p.aco));
  const pcoItens = somarItens(partes.map((p) => p.pco));
  const passivoItens = somarItens(partes.map((p) => p.passivo));
  const servicoItens = somarItens(partes.map((p) => p.servico));

  const soma = (itens: NcgItemBreakdown[]): number => arred2(itens.reduce((s, i) => s + i.valor, 0));
  const acoTotal = soma(acoItens);
  const pcoTotal = soma(pcoItens);
  const ncg = arred2(acoTotal - pcoTotal);
  const passivoTotal = soma(passivoItens);
  const servicoTotal = soma(servicoItens);
  const saldoCaixa = arred2(snaps.reduce((s, x) => s + x.caixa, 0));
  const totalNecessidade = arred2(ncg + passivoTotal + servicoTotal - saldoCaixa);

  const estoquePorSetor = snaps.flatMap((s) => s.estoque.porSetor);
  const faixasReceber = somarFaixas(snaps.map((s) => montarFaixasNcg(s.titulos, 'receber', s.params)));
  const faixasPagar = somarFaixas(snaps.map((s) => montarFaixasNcg(s.titulos, 'pagar', s.params)));

  // Prazos (ponderados por saldo entre unidades)
  const pesoR = snaps.reduce((s, x) => s + x.prazoReceber.somaPeso, 0);
  const pesoDiasR = snaps.reduce((s, x) => s + x.prazoReceber.somaPesoDias, 0);
  const pesoP = snaps.reduce((s, x) => s + x.prazoFornecedores.somaPeso, 0);
  const pesoDiasP = snaps.reduce((s, x) => s + x.prazoFornecedores.somaPesoDias, 0);
  const pmr = arred1(dividir(pesoDiasR, pesoR));
  const pmp = arred1(dividir(pesoDiasP, pesoP));
  const notasPrazos: string[] = [
    'PMR/PMP: prazo médio ponderado dos títulos em aberto com competência (Nomus).',
  ];
  let pme: number | null = null;
  const aco = snaps.find((s) => s.unidade === 'so_aco');
  if (aco && aco.cpvJanela != null && aco.cpvJanela > 0 && snaps.length === 1) {
    pme = arred1(dividir(aco.estoque.total, aco.cpvJanela / NCG_PME_JANELA_DIAS));
    notasPrazos.push(`PME (Só Aço): estoque ÷ (CPV DRE dos últimos ${NCG_PME_JANELA_DIAS} dias ÷ ${NCG_PME_JANELA_DIAS}).`);
  } else {
    notasPrazos.push('PME indisponível: só calculado para Só Aço (CPV do DRE) na visão individual.');
  }
  const cicloOp = pmr != null && pme != null ? arred1(pmr + pme) : null;
  const cicloFin = cicloOp != null && pmp != null ? arred1(cicloOp - pmp) : null;

  const avisos = [...new Set(snaps.flatMap((s) => s.avisos))];
  const projetadaSnap = snaps.find((s) => s.projetada != null)?.projetada ?? null;

  const params = snaps.length === 1 ? snaps[0]!.params : null;
  const paramsPorUnidade: Record<string, NcgParams> = {};
  for (const s of snaps) paramsPorUnidade[s.unidade] = s.params;

  const horizonteDias = snaps.length === 1 ? snaps[0]!.params.horizonteDias : null;
  const fim = snaps.map((s) => s.fimHorizonte).sort().slice(-1)[0] ?? hoje;

  const cards: NcgCard[] = [
    { id: 'aco', label: 'ACO — Ativo circulante operacional', valor: acoTotal, nota: 'Receber + estoques + adiantamentos a fornecedores' },
    { id: 'pco', label: 'PCO — Passivo circulante operacional', valor: pcoTotal, nota: 'Fornecedores + impostos correntes + trabalhistas + adiantamentos de clientes' },
    { id: 'ncg', label: 'NCG', valor: ncg, nota: 'ACO − PCO' },
    { id: 'passivo_erratico', label: 'Passivo errático', valor: passivoTotal },
    { id: 'servico_divida', label: 'Serviço da dívida', valor: servicoTotal },
    { id: 'saldo_caixa', label: 'Saldo de caixa', valor: saldoCaixa },
    { id: 'necessidade_total', label: 'Necessidade total', valor: totalNecessidade, nota: 'NCG + passivo errático + serviço da dívida − saldo de caixa' },
  ];

  return {
    versaoCalculo: NCG_VERSAO_CALCULO,
    unidade,
    unidadeLabel: labelUnidade(unidade),
    aba,
    geradoEm: new Date().toISOString(),
    hoje,
    horizonte: { inicio: hoje, fim, dias: horizonteDias },
    params,
    paramsPorUnidade,
    cards,
    aco: { total: acoTotal, itens: acoItens },
    pco: { total: pcoTotal, itens: pcoItens },
    ncg,
    passivoErratico: { total: passivoTotal, itens: passivoItens },
    servicoDivida: { total: servicoTotal, itens: servicoItens },
    saldoCaixa,
    necessidadeTotal: {
      ncg,
      passivoErratico: passivoTotal,
      servicoDivida: servicoTotal,
      saldoCaixa,
      total: totalNecessidade,
      formula: 'NCG + passivo errático + serviço da dívida − saldo de caixa',
    },
    estoquePorSetor,
    faixasReceber,
    faixasPagar,
    prazos: {
      pmrDias: pmr,
      pmeDias: pme,
      pmpDias: pmp,
      cicloOperacionalDias: cicloOp,
      cicloFinanceiroDias: cicloFin,
      notas: notasPrazos,
    },
    fleuriet: {
      situacao: null,
      status: 'sem_dados',
      mensagem:
        'Classificação de Fleuriet requer balanço patrimonial (capital circulante líquido e tesouraria); não há dados contábeis integrados.',
      ncg,
      ccl: null,
      tsf: null,
    },
    informativos: somarInformativos(snaps.map(informativosDaSnapshot)),
    projetada: projetadaSnap
      ? {
          prazoFornecedoresDias: projetadaSnap.prazoFornecedoresDias,
          prazoOrigem: projetadaSnap.prazoOrigem,
          pagoNoHorizonte: projetadaSnap.pagoNoHorizonte,
          comprasMpTotal: projetadaSnap.comprasMp.valorTotal,
          comprasMpNoHorizonte: projetadaSnap.comprasMp.valorNoHorizonte,
          receberPdsTotal: projetadaSnap.receberPds.total,
          produtosAvaliados: projetadaSnap.comprasMp.produtosAvaliados,
          itensSemCusto: projetadaSnap.comprasMp.itensSemCusto,
        }
      : null,
    avisos,
    origemDocs: ORIGEM_DOCS,
  };
}

/* ------------------------------------------------------------------ */
/* API do serviço                                                      */
/* ------------------------------------------------------------------ */

export async function calcularNcg(opts: {
  unidade: NcgUnidade;
  aba: NcgAba;
  forcar?: boolean;
}): Promise<NcgPayload> {
  validarAbaParaUnidade(opts.unidade, opts.aba);
  if (opts.forcar) invalidarCacheNcg();
  const snaps = await obterSnapshots(opts.unidade, opts.aba, opts.forcar === true);
  return montarPayload(opts.unidade, opts.aba, snaps);
}

/** Ordena detalhe de títulos: maior valor primeiro, depois vencimento. */
function ordenarTitulos(linhas: NcgTituloClassificado[]): NcgTituloClassificado[] {
  return [...linhas].sort(
    (a, b) => b.saldo - a.saldo || a.vencimento.localeCompare(b.vencimento) || a.idTitulo - b.idTitulo
  );
}

const TITULOS_DRILL_LABEL: Record<string, string> = {
  [NCG_DRILL.acoReceber]: 'ACO — contas a receber consideradas',
  [NCG_DRILL.pcoFornecedores]: 'PCO — fornecedores',
  [NCG_DRILL.pcoImpostosCorrentes]: 'PCO — impostos correntes',
  [NCG_DRILL.pcoTrabalhistas]: 'PCO — obrigações trabalhistas',
  [NCG_DRILL.pcoAdiantamentosClientes]: 'PCO — adiantamentos de clientes',
  [NCG_DRILL.passivoImpostosVencidos]: 'Passivo errático — impostos vencidos',
  [NCG_DRILL.passivoParcelamentos]: 'Passivo errático — parcelamentos de impostos',
  [NCG_DRILL.servicoDividaEmprestimos]: 'Serviço da dívida — parcelas de empréstimos',
  [NCG_DRILL.infoEmprestimos]: 'Informativo — empréstimos fora da NCG',
  [NCG_DRILL.infoImpostosVencidosFora]: 'Informativo — impostos vencidos fora do cálculo',
  [NCG_DRILL.infoParcelamentosFora]: 'Informativo — parcelamentos de impostos fora do cálculo',
  [NCG_DRILL.infoPagarOutros]: 'Informativo — outras contas a pagar',
  [NCG_DRILL.infoReceberOutros]: 'Informativo — outros recebimentos',
  [NCG_DRILL.infoVencidosReceberFora]: 'Informativo — receber vencido fora do cálculo',
  [NCG_DRILL.infoVencidosPagarFora]: 'Informativo — pagar vencido fora do cálculo',
  [NCG_DRILL.infoForaHorizonteReceber]: 'Informativo — receber após o horizonte',
  [NCG_DRILL.infoForaHorizontePagar]: 'Informativo — pagar após o horizonte',
};

/**
 * Detalhe analítico de um drill. Usa o MESMO snapshot (e as mesmas funções de filtro) da grade, então
 * `total` é igual ao valor exibido no card/linha.
 */
export async function detalharNcg(opts: {
  unidade: NcgUnidade;
  aba: NcgAba;
  drill: string;
  limite?: number | null;
  forcar?: boolean;
}): Promise<NcgDetalheResposta> {
  const drill = opts.drill.trim();
  if (!drill) throw new NcgErroParametro('Informe o drill (chave do detalhe).');
  validarAbaParaUnidade(opts.unidade, opts.aba);
  if (opts.forcar) invalidarCacheNcg();
  const snaps = await obterSnapshots(opts.unidade, opts.aba, opts.forcar === true);
  const avisos = [...new Set(snaps.flatMap((s) => s.avisos))];

  // ---- Estoque
  const mEstoque = /^estoque:(todos|nomus|shop9)(?::(\d+))?$/.exec(drill);
  if (mEstoque) {
    const origem = mEstoque[1]!;
    const idSetor = mEstoque[2] != null ? Number(mEstoque[2]) : null;
    let itens: NcgEstoqueItem[] = snaps.flatMap((s) => s.estoque.itens);
    if (origem !== 'todos') itens = itens.filter((i) => i.origem === origem);
    if (idSetor != null) itens = itens.filter((i) => i.idSetor === idSetor);
    const ordenados = [...itens].sort((a, b) => b.valor - a.valor || a.idProduto - b.idProduto);
    const { detalhes, truncado } = aplicarLimiteDetalhe(ordenados, opts.limite, NCG_LIMITE_DETALHE);
    return {
      unidade: opts.unidade,
      aba: opts.aba,
      drill,
      titulo: idSetor != null ? `Estoque — ${origem} ${idSetor}` : 'Estoque — todos os setores',
      tipo: 'estoque',
      total: arred2(itens.reduce((s, i) => s + i.valor, 0)),
      quantidadeTotal: itens.length,
      linhas: detalhes,
      truncado,
      avisos,
    };
  }

  // ---- Projetada
  if (drill === 'projetada:receber_pds' || drill === 'projetada:compras_mp') {
    const proj = snaps.find((s) => s.projetada != null)?.projetada ?? null;
    if (!proj) throw new NcgErroParametro('Drill disponível apenas na aba "projetada" (so_aco).');
    if (drill === 'projetada:receber_pds') {
      const ordenadas = [...proj.receberPds.parcelas].sort(
        (a, b) => a.dataProjVenc.localeCompare(b.dataProjVenc) || a.idPedido - b.idPedido
      );
      const { detalhes, truncado } = aplicarLimiteDetalhe(ordenadas, opts.limite, NCG_LIMITE_DETALHE);
      return {
        unidade: opts.unidade,
        aba: opts.aba,
        drill,
        titulo: 'Receber projetado — parcelas de PDs confirmados no horizonte',
        tipo: 'projetada_receber',
        total: proj.receberPds.total,
        quantidadeTotal: ordenadas.length,
        linhas: detalhes,
        truncado,
        avisos,
      };
    }
    // Cada linha carrega alorConsiderado (o que entra no PCO): = valor se o pagamento cai dentro do
    // horizonte, senão 0. 	otal = soma de alorConsiderado = valor da grade (integridade grade == modal).
    const linhasCompras = proj.comprasMp.itens.map((i) => ({
      ...i,
      valorConsiderado: proj.pagoNoHorizonte ? i.valor : 0,
    }));
    const { detalhes, truncado } = aplicarLimiteDetalhe(linhasCompras, opts.limite, NCG_LIMITE_DETALHE);
    return {
      unidade: opts.unidade,
      aba: opts.aba,
      drill,
      titulo: 'A pagar projetado de MP — compras a fazer (necessidade − estoque)',
      tipo: 'projetada_compras',
      total: proj.comprasMp.valorNoHorizonte,
      totalBruto: proj.comprasMp.valorTotal,
      quantidadeTotal: linhasCompras.length,
      linhas: detalhes,
      truncado,
      avisos: proj.pagoNoHorizonte
        ? avisos
        : [...avisos, 'Prazo de pagamento fora do horizonte: valorConsiderado = R$ 0,00 em todas as linhas (valor bruto das compras em totalBruto).'],
    };
  }
  // ---- Títulos (receber/pagar/passivo/serviço/informativos/faixas)
  const todos: NcgTituloClassificado[] = snaps.flatMap((s) => s.titulos);
  const filtrados = filtrarTitulosPorDrill(todos, drill);
  if (filtrados == null) throw new NcgErroParametro(`Drill desconhecido: ${drill}`);
  const ehFaixa = drill.startsWith('receber:') || drill.startsWith('pagar:');
  const ehInformativo = drill.startsWith('informativo:');
  const ordenados = ordenarTitulos(filtrados);
  const { detalhes, truncado } = aplicarLimiteDetalhe(ordenados, opts.limite, NCG_LIMITE_DETALHE);
  const linhas: NcgTituloDetalheLinha[] = detalhes.map(mapearDetalheTitulo);
  const total = ehInformativo || ehFaixa
    ? arred2(filtrados.reduce((s, t) => s + t.saldo, 0))
    : arred2(filtrados.reduce((s, t) => s + t.valorConsiderado, 0));
  const titulo =
    TITULOS_DRILL_LABEL[drill] ??
    (drill.startsWith('receber:')
      ? `Receber — faixa ${drill.slice('receber:'.length)}`
      : `Pagar — faixa ${drill.slice('pagar:'.length)}`);
  return {
    unidade: opts.unidade,
    aba: opts.aba,
    drill,
    titulo,
    tipo: 'titulos',
    total,
    quantidadeTotal: filtrados.length,
    linhas,
    truncado,
    avisos,
  };
}
