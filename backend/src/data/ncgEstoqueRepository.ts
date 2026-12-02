/**
 * NCG — estoque valorizado (Nomus + Shop9).
 *
 * ORIGEM DOS DADOS
 * ----------------
 * Nomus (MySQL `weberp_soaco`):
 *   - Quantidade: `saldoestoque_produto.saldoSetorFinal` do ÚLTIMO lançamento por produto × setor
 *     (mesmo critério `Row_Number() ... Order By dataMovimentacao Desc, id Desc` da Consulta de Estoque).
 *     Saldo ≤ 0 é ignorado (igual à Consulta de Estoque: `Case When saldo <= 0 Then 0`).
 *   - Só Aço (setores 2 e 19; SEM o 20 — padrão PCP): valor unitário = ÚLTIMO CUSTO DA PRECIFICAÇÃO
 *     (ICMS/PIS/COFINS abatidos, frete rateado) — `obterValoresUnitariosUltimaEntrada`
 *     (mesmo SQL `precificacaoValorUnitario.sql` da Precificação). NÃO usa custoMedioUnitarioEmpresaFinal.
 *   - Só Móveis (setores 34, 35, 39): a precificação só enxerga entradas dos setores 2/19/20/32, então
 *     o valor unitário é `custoMedioUnitarioEmpresaFinal` do último saldo do produto no setor
 *     (custo médio Nomus). Setor 35 entra com a empresa que tiver saldo (hoje = empresa 3, loja RN Marques).
 * Shop9 (SQL Server `S9_Real`):
 *   - Quantidade: `Estoque_Atual.Qtde_Estoque_Atual` por `Ordem_Filial` (1 = Só Refrigeração, 6 = RN Marques);
 *     só saldo positivo; variantes (tamanho/cor/edição) somadas por produto.
 *   - Custo unitário: `Movimento_Prod_Serv.Preco_Custo_Medio / Quantidade` da movimentação mais recente do produto
 *     (validado em dados reais: `Preco_Custo_Medio` é o custo TOTAL da linha, não o unitário)
 *     (`Ordem` desc, linha não excluída, movimento não apagado/inválido, custo > 0).
 *     `Prod_Serv` não possui coluna de custo própria. Produto sem custo → valor 0 + aviso.
 *
 * Os dois blocos são pesados (≈12 s Nomus + ≈20 s Shop9): cache em memória de NCG_CACHE_ESTOQUE_MS e
 * deduplicação de chamadas simultâneas.
 */
import { getNomusPool, isNomusEnabled, nomusQueryWithRetry } from '../config/nomusDb.js';
import { getShop9Pool, isShop9Enabled } from '../config/shop9Db.js';
import { obterValoresUnitariosUltimaEntrada } from '../services/precificacaoCustoUltimaEntradaService.js';
import {
  NCG_CACHE_ESTOQUE_MS,
  NCG_FILIAIS_SHOP9_LABEL,
  NCG_SETORES_NOMUS_CUSTO_PRECIFICACAO,
  NCG_SETORES_NOMUS_LABEL,
  NCG_TIPOS_PRODUTO_MP,
  NCG_UNIDADES_BASE,
  NCG_UNIDADES_DEF,
  type NcgSetoresEstoque,
} from './ncgConstantes.js';

export type NcgEstoqueOrigem = 'nomus' | 'shop9';
export type NcgEstoqueMetodoCusto =
  | 'precificacao_ultimo_custo'
  | 'custo_medio_nomus'
  | 'ultimo_custo_medio_shop9';

export type NcgEstoqueItem = {
  origem: NcgEstoqueOrigem;
  /** Setor Nomus ou filial Shop9. */
  idSetor: number;
  idProduto: number;
  codigo: string | null;
  descricao: string | null;
  qtde: number;
  valorUnitario: number | null;
  valor: number;
  metodoCusto: NcgEstoqueMetodoCusto;
  semCusto: boolean;
};

export type NcgEstoqueSetorResumo = {
  origem: NcgEstoqueOrigem;
  idSetor: number;
  nome: string;
  metodoCusto: NcgEstoqueMetodoCusto;
  itens: number;
  itensSemCusto: number;
  qtde: number;
  valor: number;
  /** Chave de drill do detalhe (`estoque:<origem>:<id>`). */
  drill: string;
};

export type NcgEstoqueResultado = {
  itens: NcgEstoqueItem[];
  porSetor: NcgEstoqueSetorResumo[];
  total: number;
  avisos: string[];
};

type CacheBloco = { at: number; itens: NcgEstoqueItem[]; avisos: string[] };

let cacheNomus: CacheBloco | null = null;
let emVooNomus: Promise<CacheBloco> | null = null;
let cacheShop9: CacheBloco | null = null;
let emVooShop9: Promise<CacheBloco> | null = null;

function toNum(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function arred2(n: number): number {
  return Math.round(n * 100) / 100;
}

function sanitizarIds(ids: readonly number[]): number[] {
  return [...new Set(ids.map((n) => Math.trunc(Number(n))).filter((n) => Number.isFinite(n) && n > 0))];
}

/** Todos os setores Nomus que alguma unidade pode usar (carga única, filtrada depois por parâmetro). */
function setoresNomusUniverso(): number[] {
  return sanitizarIds(NCG_UNIDADES_BASE.flatMap((u) => NCG_UNIDADES_DEF[u].setoresNomusPermitidos));
}

function filiaisShop9Universo(): number[] {
  return sanitizarIds(NCG_UNIDADES_BASE.flatMap((u) => NCG_UNIDADES_DEF[u].filiaisShop9Permitidas));
}

async function carregarNomusTodos(): Promise<CacheBloco> {
  if (!isNomusEnabled()) {
    return { at: Date.now(), itens: [], avisos: ['Nomus não configurado (NOMUS_DB_URL): estoque Nomus indisponível.'] };
  }
  const pool = getNomusPool();
  if (!pool) {
    return { at: Date.now(), itens: [], avisos: ['Pool Nomus indisponível: estoque Nomus não carregado.'] };
  }
  const setores = setoresNomusUniverso();
  if (setores.length === 0) return { at: Date.now(), itens: [], avisos: [] };

  // Último saldo por produto × setor; setor 35 pode ter qualquer idEmpresa (não filtramos empresa).
  const sqlSaldo = `
Select x.idProduto, x.idSetorEstoque, x.saldo, x.custoMedio, p.nome As codigo, p.descricao
From (
  Select
    sep.idProduto,
    sep.idSetorEstoque,
    sep.saldoSetorFinal As saldo,
    sep.custoMedioUnitarioEmpresaFinal As custoMedio,
    Row_Number() Over (
      Partition By sep.idProduto, sep.idSetorEstoque
      Order By sep.dataMovimentacao Desc, sep.id Desc
    ) As rn
  From saldoestoque_produto sep
  Where sep.idSetorEstoque In (${setores.join(', ')})
) x
Inner Join produto p On p.id = x.idProduto
Where x.rn = 1 And x.saldo > 0`;

  const [rowsRaw] = await nomusQueryWithRetry<Record<string, unknown>[]>(pool, sqlSaldo);
  const rows = Array.isArray(rowsRaw) ? rowsRaw : [];

  const idsPrecificacao = sanitizarIds(
    rows
      .filter((r) => NCG_SETORES_NOMUS_CUSTO_PRECIFICACAO.includes(toNum(r.idSetorEstoque)))
      .map((r) => toNum(r.idProduto))
  );
  const valoresPrecificacao = await obterValoresUnitariosUltimaEntrada(idsPrecificacao);

  const itens: NcgEstoqueItem[] = [];
  for (const r of rows) {
    const idSetor = toNum(r.idSetorEstoque);
    const idProduto = toNum(r.idProduto);
    const qtde = toNum(r.saldo);
    if (idProduto <= 0 || qtde <= 0) continue;
    const porPrecificacao = NCG_SETORES_NOMUS_CUSTO_PRECIFICACAO.includes(idSetor);
    let vu: number | null;
    if (porPrecificacao) {
      vu = valoresPrecificacao.get(idProduto) ?? null;
    } else {
      const cm = r.custoMedio == null ? null : toNum(r.custoMedio);
      vu = cm != null && cm > 0 ? cm : null;
    }
    const semCusto = vu == null || !(vu > 0);
    itens.push({
      origem: 'nomus',
      idSetor,
      idProduto,
      codigo: r.codigo != null ? String(r.codigo) : null,
      descricao: r.descricao != null ? String(r.descricao) : null,
      qtde,
      valorUnitario: semCusto ? null : vu,
      valor: semCusto ? 0 : arred2(qtde * (vu as number)),
      metodoCusto: porPrecificacao ? 'precificacao_ultimo_custo' : 'custo_medio_nomus',
      semCusto,
    });
  }

  return { at: Date.now(), itens, avisos: [] };
}

async function carregarShop9Todos(): Promise<CacheBloco> {
  if (!isShop9Enabled()) {
    return { at: Date.now(), itens: [], avisos: ['Shop9 não configurado (SHOP9_DB_*): estoque Shop9 indisponível.'] };
  }
  const filiais = filiaisShop9Universo();
  if (filiais.length === 0) return { at: Date.now(), itens: [], avisos: [] };
  const pool = await getShop9Pool();
  if (!pool) return { at: Date.now(), itens: [], avisos: ['Shop9: falha ao conectar; estoque Shop9 não carregado.'] };

  const sqlEstoque = `
WITH est AS (
  SELECT ea.Ordem_Filial, ea.Ordem_Prod_Serv, SUM(ea.Qtde_Estoque_Atual) AS qtde
  FROM Estoque_Atual ea
  WHERE ea.Ordem_Filial IN (${filiais.join(', ')})
    AND ISNULL(ea.Invalido, 0) = 0
    AND ea.Qtde_Estoque_Atual > 0
  GROUP BY ea.Ordem_Filial, ea.Ordem_Prod_Serv
)
SELECT est.Ordem_Filial AS filial, est.Ordem_Prod_Serv AS idProduto, ps.Codigo AS codigo, ps.Nome AS descricao,
       est.qtde AS qtde, c.custo AS custo
FROM est
INNER JOIN Prod_Serv ps ON ps.Ordem = est.Ordem_Prod_Serv
OUTER APPLY (
  SELECT TOP 1 mps.Preco_Custo_Medio / mps.Quantidade AS custo
  FROM Movimento_Prod_Serv mps
  INNER JOIN Movimento m ON m.Ordem = mps.Ordem_Movimento
  WHERE mps.Ordem_Prod_Serv = est.Ordem_Prod_Serv
    AND mps.Linha_Excluida = 0
    AND m.Apagado = 0
    AND ISNULL(m.Invalido, 0) = 0
    AND mps.Preco_Custo_Medio > 0
    AND mps.Quantidade > 0
  ORDER BY mps.Ordem DESC
) c`;

  const req = pool.request();
  const result = await req.query(sqlEstoque);
  const rows = (Array.isArray(result.recordset) ? result.recordset : []) as Record<string, unknown>[];

  const itens: NcgEstoqueItem[] = [];
  for (const r of rows) {
    const qtde = toNum(r.qtde);
    if (qtde <= 0) continue;
    const custo = r.custo == null ? null : toNum(r.custo);
    const semCusto = custo == null || !(custo > 0);
    itens.push({
      origem: 'shop9',
      idSetor: toNum(r.filial),
      idProduto: toNum(r.idProduto),
      codigo: r.codigo != null ? String(r.codigo).trim() : null,
      descricao: r.descricao != null ? String(r.descricao).trim() : null,
      qtde,
      valorUnitario: semCusto ? null : custo,
      valor: semCusto ? 0 : arred2(qtde * (custo as number)),
      metodoCusto: 'ultimo_custo_medio_shop9',
      semCusto,
    });
  }
  return { at: Date.now(), itens, avisos: [] };
}

async function obterBloco(
  tipo: 'nomus' | 'shop9',
  force: boolean
): Promise<CacheBloco> {
  const cache = tipo === 'nomus' ? cacheNomus : cacheShop9;
  if (!force && cache && Date.now() - cache.at < NCG_CACHE_ESTOQUE_MS) return cache;

  const emVoo = tipo === 'nomus' ? emVooNomus : emVooShop9;
  if (emVoo) return emVoo;

  const carregar = tipo === 'nomus' ? carregarNomusTodos : carregarShop9Todos;
  const p = carregar()
    .then((bloco) => {
      // Falha total (sem itens e com aviso de indisponibilidade) não é cacheada por 10 min.
      if (bloco.itens.length > 0) {
        if (tipo === 'nomus') cacheNomus = bloco;
        else cacheShop9 = bloco;
      }
      return bloco;
    })
    .catch((err: unknown) => {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[ncgEstoqueRepository] ${tipo}:`, msg);
      return {
        at: Date.now(),
        itens: [],
        avisos: [`Estoque ${tipo === 'nomus' ? 'Nomus' : 'Shop9'} indisponível: ${msg}`],
      } satisfies CacheBloco;
    })
    .finally(() => {
      if (tipo === 'nomus') emVooNomus = null;
      else emVooShop9 = null;
    });
  if (tipo === 'nomus') emVooNomus = p;
  else emVooShop9 = p;
  return p;
}

export function invalidarCacheNcgEstoque(): void {
  cacheNomus = null;
  cacheShop9 = null;
}

function nomeSetor(origem: NcgEstoqueOrigem, id: number): string {
  if (origem === 'nomus') return NCG_SETORES_NOMUS_LABEL[id] ?? `Setor Nomus ${id}`;
  return NCG_FILIAIS_SHOP9_LABEL[id] ?? `Shop9 — filial ${id}`;
}

function metodoDoSetor(origem: NcgEstoqueOrigem, id: number): NcgEstoqueMetodoCusto {
  if (origem === 'shop9') return 'ultimo_custo_medio_shop9';
  return NCG_SETORES_NOMUS_CUSTO_PRECIFICACAO.includes(id) ? 'precificacao_ultimo_custo' : 'custo_medio_nomus';
}

/**
 * Estoque valorizado conforme os setores/filiais configurados em `params.setoresEstoque`.
 * Sempre devolve uma linha em `porSetor` para cada setor/filial pedido (mesmo com saldo zero).
 */
export async function carregarNcgEstoque(
  setores: NcgSetoresEstoque,
  opts?: { force?: boolean }
): Promise<NcgEstoqueResultado> {
  const setoresNomus = sanitizarIds(setores.nomus);
  const filiaisShop9 = sanitizarIds(setores.shop9Filiais);
  const force = opts?.force === true;

  const [nomus, shop9] = await Promise.all([
    setoresNomus.length > 0 ? obterBloco('nomus', force) : Promise.resolve<CacheBloco | null>(null),
    filiaisShop9.length > 0 ? obterBloco('shop9', force) : Promise.resolve<CacheBloco | null>(null),
  ]);

  const avisos = [...(nomus?.avisos ?? []), ...(shop9?.avisos ?? [])];
  const itens: NcgEstoqueItem[] = [
    ...(nomus?.itens ?? []).filter((i) => setoresNomus.includes(i.idSetor)),
    ...(shop9?.itens ?? []).filter((i) => filiaisShop9.includes(i.idSetor)),
  ];

  const porSetor: NcgEstoqueSetorResumo[] = [];
  const montar = (origem: NcgEstoqueOrigem, ids: number[]): void => {
    for (const id of ids) {
      const doSetor = itens.filter((i) => i.origem === origem && i.idSetor === id);
      porSetor.push({
        origem,
        idSetor: id,
        nome: nomeSetor(origem, id),
        metodoCusto: metodoDoSetor(origem, id),
        itens: doSetor.length,
        itensSemCusto: doSetor.filter((i) => i.semCusto).length,
        qtde: arred2(doSetor.reduce((s, i) => s + i.qtde, 0)),
        valor: arred2(doSetor.reduce((s, i) => s + i.valor, 0)),
        drill: `estoque:${origem}:${id}`,
      });
    }
  };
  montar('nomus', setoresNomus);
  montar('shop9', filiaisShop9);

  // Avisos de custo ausente: calculados só sobre os setores/filiais efetivamente selecionados.
  const semCustoPrec = itens.filter((i) => i.semCusto && i.metodoCusto === 'precificacao_ultimo_custo').length;
  if (semCustoPrec > 0) {
    avisos.push(`Nomus: ${semCustoPrec} item(ns) dos setores com custo da precificação (2/19) sem último custo foram valorizados em R$ 0,00.`);
  }
  const semCustoMed = itens.filter((i) => i.semCusto && i.metodoCusto === 'custo_medio_nomus').length;
  if (semCustoMed > 0) {
    avisos.push(`Nomus: ${semCustoMed} item(ns) dos setores Móveis/RN sem custo médio foram valorizados em R$ 0,00.`);
  }
  const semCustoShop9 = itens.filter((i) => i.semCusto && i.origem === 'shop9').length;
  if (semCustoShop9 > 0) {
    avisos.push(`Shop9: ${semCustoShop9} item(ns) sem Preco_Custo_Medio em movimentações foram contados com quantidade e valor R$ 0,00.`);
  }

  return {
    itens,
    porSetor,
    total: arred2(porSetor.reduce((s, x) => s + x.valor, 0)),
    avisos: [...new Set(avisos)],
  };
}

/** Código (`produto.nome`) e descrição de produtos Nomus em lote (para o detalhe da NCG Projetada). */
export async function obterDadosProdutosNomus(
  idsProduto: readonly number[]
): Promise<Map<number, { codigo: string | null; descricao: string | null }>> {
  const out = new Map<number, { codigo: string | null; descricao: string | null }>();
  const ids = sanitizarIds(idsProduto);
  if (ids.length === 0 || !isNomusEnabled()) return out;
  const pool = getNomusPool();
  if (!pool) return out;
  const chunk = 500;
  for (let i = 0; i < ids.length; i += chunk) {
    const parte = ids.slice(i, i + chunk);
    const [rows] = await nomusQueryWithRetry<Record<string, unknown>[]>(
      pool,
      `Select p.id, p.nome As codigo, p.descricao From produto p Where p.id In (${parte.join(', ')})`
    );
    for (const r of Array.isArray(rows) ? rows : []) {
      out.set(toNum(r.id), {
        codigo: r.codigo != null ? String(r.codigo) : null,
        descricao: r.descricao != null ? String(r.descricao) : null,
      });
    }
  }
  return out;
}

/**
 * Universo de produtos de matéria-prima/insumo vinculados (produtoempresa_setorestoque) aos setores
 * informados na empresa 1 — base da necessidade líquida de MP da NCG Projetada (Só Aço).
 * Tipos = TIPOS da Consulta de Estoque sem 8/15 (PA). Mesmo vínculo usado em `vinculo_setor2`/Cobertura.
 */
export async function listarProdutosMpVinculadosSetores(setores: readonly number[]): Promise<number[]> {
  const ids = sanitizarIds(setores);
  if (ids.length === 0 || !isNomusEnabled()) return [];
  const pool = getNomusPool();
  if (!pool) return [];
  const sqlVinculo = `
Select Distinct pe.idProduto
From produtoempresa pe
Inner Join produtoempresa_setorestoque pese On pese.idProdutoEmpresa = pe.id
Inner Join produto p On p.id = pe.idProduto
Where pe.idEmpresa = 1
  And pese.idSetorEstoque In (${ids.join(', ')})
  And p.ativo = 1
  And p.idTipoProduto In (${NCG_TIPOS_PRODUTO_MP.join(', ')})`;
  const [rows] = await nomusQueryWithRetry<Record<string, unknown>[]>(pool, sqlVinculo);
  return (Array.isArray(rows) ? rows : []).map((r) => toNum(r.idProduto)).filter((n) => n > 0);
}