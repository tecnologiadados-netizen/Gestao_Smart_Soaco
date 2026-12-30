import { prisma } from '../config/prisma.js';
import {
  CORTE_ALMOX_KITS_KEY,
  aplicarLeituraNomus,
  arredondarQtde,
  baixaAtivaItem,
  kitsPossiveis,
  qtdeTotalFilho,
  quantidadeAtivaProducao,
  deltaAposBase,
  saldoBaseGestao,
  saldoGestao,
  saldoGestaoKit,
  somarQtdeEmKit,
  statusSolicitacaoKit,
  type StatusSolicitacaoKit,
  type StatusSolicitacaoKitGravado,
} from './almoxKitsSaldo.js';
import {
  listarFichaKit,
  listarIdsFamiliaKitsNomus,
  listarKitsNomus,
  listarMovimentosProdutoSetorKits,
  listarRequisicoesSetorKits,
  listarSaldosSetorKits,
  listarUltimosInventariosSetorKits,
  somarEntradasAposInventario,
  listarSetoresProducaoNomus,
  obterSetorProducaoNomus,
  type AlmoxKitFichaItem,
} from './almoxKitsNomusRepository.js';
import { obterColaboradorOrganico } from '../utils/usuarioOrganico.js';

export type AlmoxKitEstoqueLinha = {
  idProduto: number;
  codigo: string;
  descricao: string;
  tipoProduto: string;
  saldoNomus: number;
  saldoInicial: number;
  entradasAposCorte: number;
  saidasGestao: number;
  saldoGestao: number;
};

type RegistroAtivo = {
  id: number;
  quantidade: number;
  quantidadeEstornada: number;
  estornada: boolean;
  createdAt: Date;
};

type EstornoRegistrado = {
  registroId: number;
  quantidade: number;
  createdAt: Date;
};

function estornadoAte(registro: RegistroAtivo, estornos: EstornoRegistrado[], quando: Date): number {
  const logs = estornos.filter((item) => item.registroId === registro.id);
  const logged = logs.reduce((acc, item) => acc + item.quantidade, 0);
  const semLog = arredondarQtde(Math.max(0, registro.quantidadeEstornada - logged));
  const ate = logs
    .filter((item) => item.createdAt.getTime() <= quando.getTime())
    .reduce((acc, item) => acc + item.quantidade, 0);
  const historico = registro.createdAt.getTime() <= quando.getTime() ? semLog : 0;
  return arredondarQtde(ate + historico);
}

function ativaNaData(registro: RegistroAtivo, estornos: EstornoRegistrado[], quando: Date | null): number {
  if (!quando) return quantidadeAtivaProducao(registro);
  if (registro.createdAt.getTime() > quando.getTime()) return 0;
  return quantidadeAtivaProducao({
    quantidade: registro.quantidade,
    quantidadeEstornada: estornadoAte(registro, estornos, quando),
    estornada: false,
  });
}

async function estornosDoTipo(tipo: 'producao' | 'saida'): Promise<EstornoRegistrado[]> {
  const rows = await prisma.almoxKitEstorno.findMany({
    where: { tipo },
    select: { registroId: true, quantidade: true, createdAt: true },
  });
  return rows;
}

async function inventarioPorProduto(): Promise<Map<number, Date>> {
  const saldos = await prisma.almoxKitSaldoNomus.findMany({
    where: { inventarioEm: { not: null } },
    select: { idProduto: true, inventarioEm: true },
  });
  const map = new Map<number, Date>();
  for (const saldo of saldos) {
    if (saldo.inventarioEm) map.set(saldo.idProduto, saldo.inventarioEm);
  }
  return map;
}

async function saidasPorProduto(): Promise<Map<number, number>> {
  const [itens, estornos, inventarios] = await Promise.all([
    prisma.almoxKitProducaoItem.findMany({
      select: {
        idProdutoComponente: true,
        quantidade: true,
        producao: {
          select: {
            id: true,
            quantidade: true,
            quantidadeEstornada: true,
            estornada: true,
            createdAt: true,
          },
        },
      },
    }),
    estornosDoTipo('producao'),
    inventarioPorProduto(),
  ]);
  const atual = new Map<number, number>();
  const naBase = new Map<number, number>();
  for (const item of itens) {
    const baixaAtual = baixaAtivaItem({
      quantidadeItem: item.quantidade,
      quantidadeKit: item.producao.quantidade,
      quantidadeEstornada: item.producao.quantidadeEstornada,
      estornada: item.producao.estornada,
    });
    atual.set(
      item.idProdutoComponente,
      arredondarQtde((atual.get(item.idProdutoComponente) ?? 0) + baixaAtual),
    );
    const quando = inventarios.get(item.idProdutoComponente) ?? null;
    if (!quando) continue;
    const ativaBase = ativaNaData(item.producao, estornos, quando);
    const baixaBase =
      item.producao.quantidade > 0
        ? arredondarQtde(item.quantidade * (ativaBase / item.producao.quantidade))
        : 0;
    naBase.set(
      item.idProdutoComponente,
      arredondarQtde((naBase.get(item.idProdutoComponente) ?? 0) + baixaBase),
    );
  }
  const map = new Map<number, number>();
  for (const [idProduto, total] of atual) {
    const quando = inventarios.get(idProduto);
    map.set(idProduto, quando ? deltaAposBase(total, naBase.get(idProduto) ?? 0) : total);
  }
  return map;
}

function linhaSaldoComponente(
  saldo: {
    idProduto: number;
    codigo: string;
    descricao: string;
    saldoInicial: number;
    entradasAposCorte: number;
    saldoInventario: number | null;
    ultimoSaldoNomus: number;
  },
  extras: { tipoProduto: string; saldoNomus: number; saidasGestao: number },
): AlmoxKitEstoqueLinha {
  const saldoInicial = saldoBaseGestao({
    saldoInicial: saldo.saldoInicial,
    saldoInventario: saldo.saldoInventario,
  });
  return {
    idProduto: saldo.idProduto,
    codigo: saldo.codigo,
    descricao: saldo.descricao,
    tipoProduto: extras.tipoProduto,
    saldoNomus: extras.saldoNomus,
    saldoInicial,
    entradasAposCorte: saldo.entradasAposCorte,
    saidasGestao: extras.saidasGestao,
    saldoGestao: saldoGestao({
      saldoInicial,
      entradasAposCorte: saldo.entradasAposCorte,
      saidasGestao: extras.saidasGestao,
    }),
  };
}

export async function sincronizarSaldosNomus(): Promise<{
  linhas: AlmoxKitEstoqueLinha[];
  corteEm: string | null;
  erro?: string;
}> {
  const nomus = await listarSaldosSetorKits();
  if (nomus.erro && nomus.data.length === 0) {
    return { linhas: [], corteEm: null, erro: nomus.erro };
  }

  const corte = await prisma.config.findUnique({ where: { key: CORTE_ALMOX_KITS_KEY } });
  const corteJaFeito = Boolean(corte?.value);
  const existentes = await prisma.almoxKitSaldoNomus.findMany();
  const porId = new Map(existentes.map((r) => [r.idProduto, r]));
  const inventariosNomus = await listarUltimosInventariosSetorKits();
  const inventarioPorId = new Map(inventariosNomus.data.map((item) => [item.idProduto, item]));
  const entradasInventario = await somarEntradasAposInventario(inventariosNomus.data);

  const vistos = new Set<number>();
  for (const row of nomus.data) {
    vistos.add(row.idProduto);
    const atual = porId.get(row.idProduto) ?? null;
    const proximo = aplicarLeituraNomus({
      corteJaFeito,
      existente: atual
        ? {
            saldoInicial: atual.saldoInicial,
            ultimoSaldoNomus: atual.ultimoSaldoNomus,
            entradasAposCorte: atual.entradasAposCorte,
          }
        : null,
      saldoNomusAtual: row.saldo,
    });
    const inventario = inventariosNomus.erro ? null : inventarioPorId.get(row.idProduto);
    const entradasAposCorte = inventario
      ? (entradasInventario.data.get(row.idProduto) ?? 0)
      : proximo.entradasAposCorte;
    await prisma.almoxKitSaldoNomus.upsert({
      where: { idProduto: row.idProduto },
      create: {
        idProduto: row.idProduto,
        codigo: row.codigo,
        descricao: row.descricao,
        saldoInicial: proximo.saldoInicial,
        ultimoSaldoNomus: proximo.ultimoSaldoNomus,
        entradasAposCorte,
        idMovimentoInventario: inventario?.idMovimento ?? null,
        inventarioEm: inventario?.data ?? null,
        saldoInventario: inventario ? inventario.quantidadeInventariada : null,
      },
      update: {
        codigo: row.codigo,
        descricao: row.descricao,
        saldoInicial: proximo.saldoInicial,
        ultimoSaldoNomus: proximo.ultimoSaldoNomus,
        entradasAposCorte,
        idMovimentoInventario: inventario?.idMovimento ?? (inventariosNomus.erro ? atual?.idMovimentoInventario ?? null : null),
        inventarioEm: inventario?.data ?? (inventariosNomus.erro ? atual?.inventarioEm ?? null : null),
        saldoInventario: inventario
          ? inventario.quantidadeInventariada
          : inventariosNomus.erro
            ? (atual?.saldoInventario ?? null)
            : null,
      },
    });
  }

  if (!corteJaFeito) {
    await prisma.config.upsert({
      where: { key: CORTE_ALMOX_KITS_KEY },
      create: { key: CORTE_ALMOX_KITS_KEY, value: new Date().toISOString() },
      update: { value: new Date().toISOString() },
    });
  }

  const saldos = await prisma.almoxKitSaldoNomus.findMany({ orderBy: { codigo: 'asc' } });
  const saidas = await saidasPorProduto();
  const tipoPorId = new Map(nomus.data.map((r) => [r.idProduto, r.tipoProduto]));
  const nomusPorId = new Map(nomus.data.map((r) => [r.idProduto, r.saldo]));
  const idsKit = await idsFamiliaKits(true);

  const linhas: AlmoxKitEstoqueLinha[] = saldos
    .filter((s) => !idsKit.has(s.idProduto))
    .map((s) =>
      linhaSaldoComponente(s, {
        tipoProduto: tipoPorId.get(s.idProduto) ?? '',
        saldoNomus: nomusPorId.get(s.idProduto) ?? s.ultimoSaldoNomus,
        saidasGestao: saidas.get(s.idProduto) ?? 0,
      }),
    );

  const corteAtual = await prisma.config.findUnique({ where: { key: CORTE_ALMOX_KITS_KEY } });
  return {
    linhas,
    corteEm: corteAtual?.value ?? null,
    erro: nomus.erro || inventariosNomus.erro || entradasInventario.erro,
  };
}

export async function listarEstoqueComponentes() {
  const base = await carregarBaseEstoqueKits();
  return {
    linhas: componentesDasFichas(base.estoque, base.fichas),
    corteEm: base.estoque.corteEm,
    erro: base.kits.erro || base.estoque.erro || base.erroFicha,
  };
}

/** Saldo Gestão já gravado, sem nova leitura do Nomus. A baixa local entra na hora. */
export async function listarEstoqueLocal(): Promise<{
  linhas: AlmoxKitEstoqueLinha[];
  corteEm: string | null;
}> {
  const [saldos, saidas, corte, idsKit] = await Promise.all([
    prisma.almoxKitSaldoNomus.findMany({ orderBy: { codigo: 'asc' } }),
    saidasPorProduto(),
    prisma.config.findUnique({ where: { key: CORTE_ALMOX_KITS_KEY } }),
    idsFamiliaKits(false),
  ]);
  const linhas: AlmoxKitEstoqueLinha[] = saldos
    .filter((s) => !idsKit.has(s.idProduto))
    .map((s) =>
      linhaSaldoComponente(s, {
        tipoProduto: '',
        saldoNomus: s.ultimoSaldoNomus,
        saidasGestao: saidas.get(s.idProduto) ?? 0,
      }),
    );
  return { linhas, corteEm: corte?.value ?? null };
}

export async function detalheComponente(idProduto: number) {
  const base = await carregarBaseEstoqueKits();
  const componentes = componentesDasFichas(base.estoque, base.fichas);
  const linha =
    componentes.find((l) => l.idProduto === idProduto) ??
    base.estoque.linhas.find((l) => l.idProduto === idProduto) ??
    null;
  const estoque = base.estoque;
  const movimentos = await listarMovimentosProdutoSetorKits(idProduto);
  const saldo = await prisma.almoxKitSaldoNomus.findUnique({
    where: { idProduto },
    select: { inventarioEm: true },
  });
  const producoes = await prisma.almoxKitProducaoItem.findMany({
    where: {
      idProdutoComponente: idProduto,
      ...(saldo?.inventarioEm ? { producao: { createdAt: { gt: saldo.inventarioEm } } } : {}),
    },
    include: { producao: true },
    orderBy: { id: 'desc' },
    take: 80,
  });
  return {
    linha,
    movimentosNomus: movimentos.data,
    baixasGestao: producoes.map((p) => ({
      id: p.id,
      producaoId: p.producaoId,
      numero: p.producao.numero,
      quantidade: p.producao.estornada
        ? p.quantidade
        : baixaAtivaItem({
            quantidadeItem: p.quantidade,
            quantidadeKit: p.producao.quantidade,
            quantidadeEstornada: p.producao.quantidadeEstornada,
            estornada: p.producao.estornada,
          }),
      codigoKit: p.producao.codigoKit,
      descricaoKit: p.producao.descricaoKit,
      qtdeKit: p.producao.estornada ? p.producao.quantidade : quantidadeAtivaProducao(p.producao),
      estornada: p.producao.estornada,
      createdAt: p.producao.createdAt.toISOString(),
      responsavelNome: p.producao.responsavelNome,
    })),
    erro: estoque.erro || movimentos.erro,
  };
}

type FichaKitCache = {
  listaNome: string;
  data: AlmoxKitFichaItem[];
  erro?: string;
};

let kitsNomusCache: Awaited<ReturnType<typeof listarKitsNomus>> | null = null;
let idsFamiliaKitsCache: Set<number> | null = null;
const fichaKitCache = new Map<number, FichaKitCache>();

async function kitsNomusComCache(atualizarNomus: boolean) {
  if (!atualizarNomus && kitsNomusCache) return kitsNomusCache;
  const kits = await listarKitsNomus();
  if (!kits.erro || kits.data.length > 0) kitsNomusCache = kits;
  return kits;
}

async function idsFamiliaKits(atualizarNomus: boolean) {
  if (!atualizarNomus && idsFamiliaKitsCache) return idsFamiliaKitsCache;
  const ids = await listarIdsFamiliaKitsNomus();
  if (!ids.erro || ids.data.length > 0) idsFamiliaKitsCache = new Set(ids.data);
  return idsFamiliaKitsCache ?? new Set<number>();
}

function linhaComponenteZerada(
  idProduto: number,
  codigo: string,
  descricao: string,
  tipoProduto: string,
): AlmoxKitEstoqueLinha {
  return {
    idProduto,
    codigo,
    descricao,
    tipoProduto,
    saldoNomus: 0,
    saldoInicial: 0,
    entradasAposCorte: 0,
    saidasGestao: 0,
    saldoGestao: 0,
  };
}

/** Componentes são os itens das listas de materiais dos kits da família 79. */
function componentesDasFichas(
  estoque: { linhas: AlmoxKitEstoqueLinha[] },
  fichas: FichaKitCache[],
): AlmoxKitEstoqueLinha[] {
  const saldoPorId = new Map(estoque.linhas.map((linha) => [linha.idProduto, linha]));
  const componentes = new Map<number, AlmoxKitEstoqueLinha>();
  for (const ficha of fichas) {
    for (const item of ficha.data) {
      if (componentes.has(item.idProduto)) continue;
      const saldo = saldoPorId.get(item.idProduto);
      componentes.set(
        item.idProduto,
        saldo ?? linhaComponenteZerada(item.idProduto, item.codigo, item.descricao, item.tipoProduto),
      );
    }
  }
  return [...componentes.values()].sort((a, b) => a.codigo.localeCompare(b.codigo, 'pt-BR'));
}

async function fichaKitComCache(idProduto: number, atualizarNomus: boolean) {
  if (!atualizarNomus) {
    const cached = fichaKitCache.get(idProduto);
    if (cached) return cached;
  }
  const ficha = await listarFichaKit(idProduto);
  if (!ficha.erro) fichaKitCache.set(idProduto, ficha);
  return ficha;
}

export async function listarKitsComCapacidade(params?: {
  estoque?: { linhas: AlmoxKitEstoqueLinha[]; erro?: string };
  atualizarNomus?: boolean;
}) {
  const atualizarNomus = params?.atualizarNomus !== false;
  const [kits, estoque] = await Promise.all([
    kitsNomusComCache(atualizarNomus),
    params?.estoque ? Promise.resolve(params.estoque) : atualizarNomus ? sincronizarSaldosNomus() : listarEstoqueLocal(),
  ]);
  const saldoPorId = new Map(estoque.linhas.map((l) => [l.idProduto, l.saldoGestao]));
  const fichas = await Promise.all(kits.data.map((kit) => fichaKitComCache(kit.idProduto, atualizarNomus)));
  const data = kits.data.map((kit, idx) => {
    const ficha = fichas[idx];
    const componentes = ficha.data.map((c) => ({
      ...c,
      saldoGestao: saldoPorId.get(c.idProduto) ?? 0,
    }));
    return {
      ...kit,
      listaNome: ficha.listaNome,
      componentes: componentes.length,
      kitsPossiveis: kitsPossiveis(
        componentes.map((c) => ({ saldo: c.saldoGestao, qtdePorKit: c.qtdePorKit })),
      ),
      temFicha: componentes.length > 0,
    };
  });
  return { data, erro: kits.erro || estoque.erro };
}

async function kitDoAlmoxarifado(idProduto: number) {
  const kits = await kitsNomusComCache(false);
  if (kits.erro && kits.data.length === 0) {
    return { erro: kits.erro, status: 503 as const };
  }
  const kit = kits.data.find((k) => k.idProduto === idProduto) ?? null;
  if (!kit) return { erro: 'Kit não encontrado no almoxarifado de kits.', status: 404 as const };
  return { kit };
}

export async function obterFichaComSaldo(idProduto: number, quantidade: number) {
  const encontrado = await kitDoAlmoxarifado(idProduto);
  if ('erro' in encontrado) return encontrado;
  const kit = encontrado.kit;
  const ficha = await fichaKitComCache(idProduto, false);
  if (ficha.erro) return { erro: ficha.erro, status: 503 as const };
  const local = await listarEstoqueLocal();
  const estoque = local.corteEm ? local : await sincronizarSaldosNomus();
  const saldoPorId = new Map(estoque.linhas.map((l) => [l.idProduto, l]));
  const qtd = quantidade > 0 ? quantidade : 1;
  const componentes = ficha.data.map((c) => {
    const linha = saldoPorId.get(c.idProduto);
    const necessario = arredondarQtde(c.qtdePorKit * qtd);
    const saldo = linha?.saldoGestao ?? 0;
    return {
      ...c,
      necessario,
      saldoGestao: saldo,
      suficiente: saldo + 1e-9 >= necessario,
    };
  });
  return {
    kit,
    listaNome: ficha.listaNome,
    quantidade: qtd,
    componentes,
    kitsPossiveis: kitsPossiveis(
      componentes.map((c) => ({ saldo: c.saldoGestao, qtdePorKit: c.qtdePorKit })),
    ),
    podeProduzir: componentes.length > 0 && componentes.every((c) => c.suficiente),
  };
}

async function carregarBaseEstoqueKits() {
  const [estoque, kits] = await Promise.all([
    sincronizarSaldosNomus(),
    kitsNomusComCache(true),
  ]);
  const ids = kits.data.map((kit) => kit.idProduto);
  const [saldos, producoes, fichas] = await Promise.all([
    ids.length > 0
      ? prisma.almoxKitSaldoNomus.findMany({ where: { idProduto: { in: ids } } })
      : Promise.resolve([]),
    ids.length > 0
      ? prisma.almoxKitProducao.findMany({
          where: { idProdutoKit: { in: ids } },
          select: {
            id: true,
            idProdutoKit: true,
            quantidade: true,
            quantidadeEstornada: true,
            estornada: true,
            createdAt: true,
          },
        })
      : Promise.resolve([]),
    Promise.all(kits.data.map((kit) => fichaKitComCache(kit.idProduto, true))),
  ]);

  const saidas =
    ids.length > 0
      ? await prisma.almoxKitSaida.findMany({
          where: { idProdutoKit: { in: ids } },
          select: {
            id: true,
            idProdutoKit: true,
            quantidade: true,
            quantidadeEstornada: true,
            estornada: true,
            createdAt: true,
          },
        })
      : [];
  const [estornosProducao, estornosSaida] = await Promise.all([
    estornosDoTipo('producao'),
    estornosDoTipo('saida'),
  ]);

  const saldoPorKit = new Map(saldos.map((s) => [s.idProduto, s]));
  const apontadoPorKit = new Map<number, number>();
  for (const producao of producoes) {
    const quando = saldoPorKit.get(producao.idProdutoKit)?.inventarioEm ?? null;
    const atual = apontadoPorKit.get(producao.idProdutoKit) ?? 0;
    const ativa = quantidadeAtivaProducao(producao);
    const base = quando ? ativaNaData(producao, estornosProducao, quando) : 0;
    apontadoPorKit.set(producao.idProdutoKit, arredondarQtde(atual + deltaAposBase(ativa, base)));
  }
  const saidaPorKit = new Map<number, number>();
  for (const saida of saidas) {
    const quando = saldoPorKit.get(saida.idProdutoKit)?.inventarioEm ?? null;
    const atual = saidaPorKit.get(saida.idProdutoKit) ?? 0;
    const ativa = quantidadeAtivaProducao(saida);
    const base = quando ? ativaNaData(saida, estornosSaida, quando) : 0;
    saidaPorKit.set(saida.idProdutoKit, arredondarQtde(atual + deltaAposBase(ativa, base)));
  }

  const pais = kits.data.map((kit) => {
    const saldo = saldoPorKit.get(kit.idProduto);
    return {
      idProduto: kit.idProduto,
      codigo: kit.codigo,
      descricao: kit.descricao,
      qtde: saldoGestaoKit({
        saldoInicial: saldoBaseGestao({
          saldoInicial: saldo?.saldoInicial ?? 0,
          saldoInventario: saldo?.saldoInventario ?? null,
        }),
        entradasAposCorte: saldo?.entradasAposCorte ?? 0,
        apontadoAtivo: apontadoPorKit.get(kit.idProduto) ?? 0,
        saidaAtiva: saidaPorKit.get(kit.idProduto) ?? 0,
      }),
    };
  });

  let erroFicha: string | undefined;
  for (const ficha of fichas) {
    if (ficha.erro) erroFicha = ficha.erro;
  }

  return { estoque, kits, pais, fichas, erroFicha };
}

export async function listarGradesEstoque() {
  const { estoque, kits, pais, fichas, erroFicha } = await carregarBaseEstoqueKits();

  const livrePorId = new Map(estoque.linhas.map((linha) => [linha.idProduto, linha]));
  const filhos = new Map<number, {
    idProduto: number;
    codigo: string;
    descricao: string;
    qtdeEmKit: number;
    qtdeLivre: number;
  }>();

  const garantirFilho = (idProduto: number, codigo: string, descricao: string) => {
    const atual = filhos.get(idProduto);
    if (atual) return atual;
    const livre = livrePorId.get(idProduto);
    const linha = {
      idProduto,
      codigo: livre?.codigo || codigo,
      descricao: livre?.descricao || descricao,
      qtdeEmKit: 0,
      qtdeLivre: livre?.saldoGestao ?? 0,
    };
    filhos.set(idProduto, linha);
    return linha;
  };

  pais.forEach((kit, idx) => {
    const ficha = fichas[idx];
    for (const componente of ficha.data) {
      const filho = garantirFilho(componente.idProduto, componente.codigo, componente.descricao);
      filho.qtdeEmKit = somarQtdeEmKit(filho.qtdeEmKit, kit.qtde, componente.qtdePorKit);
    }
  });

  const filhosOrdenados = [...filhos.values()]
    .map((filho) => ({
      ...filho,
      qtdeTotal: qtdeTotalFilho(filho.qtdeEmKit, filho.qtdeLivre),
    }))
    .sort((a, b) => a.codigo.localeCompare(b.codigo, 'pt-BR'));

  return {
    pais: pais.sort((a, b) => a.codigo.localeCompare(b.codigo, 'pt-BR')),
    filhos: filhosOrdenados,
    erro: kits.erro || estoque.erro || erroFicha,
  };
}

export async function obterAlocacaoEmKit(idProduto: number) {
  const { estoque, kits, pais, fichas, erroFicha } = await carregarBaseEstoqueKits();
  const livre = estoque.linhas.find((linha) => linha.idProduto === idProduto);
  let codigo = livre?.codigo ?? '';
  let descricao = livre?.descricao ?? '';
  const alocacoes: {
    idProduto: number;
    codigo: string;
    descricao: string;
    qtdeKit: number;
    qtdePorKit: number;
    qtdeAlocada: number;
  }[] = [];

  pais.forEach((kit, idx) => {
    const componente = fichas[idx]?.data.find((item) => item.idProduto === idProduto);
    if (!componente) return;
    if (!codigo) codigo = componente.codigo;
    if (!descricao) descricao = componente.descricao;
    if (!(kit.qtde > 0) || !(componente.qtdePorKit > 0)) return;
    alocacoes.push({
      idProduto: kit.idProduto,
      codigo: kit.codigo,
      descricao: kit.descricao,
      qtdeKit: kit.qtde,
      qtdePorKit: componente.qtdePorKit,
      qtdeAlocada: somarQtdeEmKit(0, kit.qtde, componente.qtdePorKit),
    });
  });

  if (!codigo) {
    return { erro: 'Componente não encontrado no estoque de kits.', status: 404 as const };
  }

  alocacoes.sort((a, b) => a.codigo.localeCompare(b.codigo, 'pt-BR'));
  const total = alocacoes.reduce((acc, linha) => somarQtdeEmKit(acc, linha.qtdeKit, linha.qtdePorKit), 0);
  return {
    componente: { idProduto, codigo, descricao },
    kits: alocacoes,
    total,
    erro: kits.erro || estoque.erro || erroFicha,
  };
}

export async function obterEstoqueKit(idProduto: number) {
  const encontrado = await kitDoAlmoxarifado(idProduto);
  if ('erro' in encontrado) return encontrado;
  const kit = encontrado.kit;
  const corte = await prisma.config.findUnique({ where: { key: CORTE_ALMOX_KITS_KEY } });
  if (!corte?.value) await sincronizarSaldosNomus();
  const [saldo, producoes, saidas, estornosProducao, estornosSaida] = await Promise.all([
    prisma.almoxKitSaldoNomus.findUnique({ where: { idProduto } }),
    prisma.almoxKitProducao.findMany({
      where: { idProdutoKit: idProduto },
      select: {
        id: true,
        quantidade: true,
        quantidadeEstornada: true,
        estornada: true,
        createdAt: true,
      },
    }),
    prisma.almoxKitSaida.findMany({
      where: { idProdutoKit: idProduto },
      select: {
        id: true,
        quantidade: true,
        quantidadeEstornada: true,
        estornada: true,
        createdAt: true,
      },
    }),
    estornosDoTipo('producao'),
    estornosDoTipo('saida'),
  ]);
  const inventarioEm = saldo?.inventarioEm ?? null;
  const apontadoAtivo = arredondarQtde(
    producoes.reduce((acc, p) => {
      const ativa = quantidadeAtivaProducao(p);
      const base = inventarioEm ? ativaNaData(p, estornosProducao, inventarioEm) : 0;
      return acc + deltaAposBase(ativa, base);
    }, 0),
  );
  const saidaAtiva = arredondarQtde(
    saidas.reduce((acc, s) => {
      const ativa = quantidadeAtivaProducao(s);
      const base = inventarioEm ? ativaNaData(s, estornosSaida, inventarioEm) : 0;
      return acc + deltaAposBase(ativa, base);
    }, 0),
  );
  const saldoInicial = saldoBaseGestao({
    saldoInicial: saldo?.saldoInicial ?? 0,
    saldoInventario: saldo?.saldoInventario ?? null,
  });
  const entradasAposCorte = saldo?.entradasAposCorte ?? 0;
  return {
    kit,
    saldoInicial,
    entradasAposCorte,
    apontadoAtivo,
    saidaAtiva,
    inventarioEm: inventarioEm ? inventarioEm.toISOString() : null,
    saldoNomus: saldo?.ultimoSaldoNomus ?? 0,
    saldoGestao: saldoGestaoKit({ saldoInicial, entradasAposCorte, apontadoAtivo, saidaAtiva }),
  };
}

export type ParteEstoqueKit = 'estoque' | 'inicial' | 'entradas' | 'apontado' | 'saida';

export async function obterDetalheEstoqueKit(idProduto: number, parte: ParteEstoqueKit) {
  const estoque = await obterEstoqueKit(idProduto);
  if (!('saldoGestao' in estoque)) return estoque;
  const corte = await prisma.config.findUnique({ where: { key: CORTE_ALMOX_KITS_KEY } });
  const corteEm = corte?.value ?? null;
  const producoes = await prisma.almoxKitProducao.findMany({
    where: { idProdutoKit: idProduto },
    orderBy: { createdAt: 'desc' },
  });
  const apontamentos = producoes
    .map((p) => ({
      id: p.id,
      numero: p.numero,
      quantidade: quantidadeAtivaProducao(p),
      quantidadeOriginal: p.quantidade,
      quantidadeEstornada: p.quantidadeEstornada,
      estornada: p.estornada,
      createdAt: p.createdAt.toISOString(),
      responsavelNome: p.responsavelNome,
    }))
    .filter((p) => p.quantidade > 0);
  const inventarioMs = estoque.inventarioEm ? Date.parse(estoque.inventarioEm) : Number.NaN;
  const apontamentosAposBase = Number.isFinite(inventarioMs)
    ? apontamentos.filter((p) => Date.parse(p.createdAt) > inventarioMs)
    : apontamentos;
  const totalApontado = estoque.apontadoAtivo;
  const saidasRows = await prisma.almoxKitSaida.findMany({
    where: { idProdutoKit: idProduto },
    orderBy: { createdAt: 'desc' },
  });
  const saidas = saidasRows
    .map((s) => ({
      id: s.id,
      numero: s.numero,
      quantidade: quantidadeAtivaProducao(s),
      quantidadeOriginal: s.quantidade,
      quantidadeEstornada: s.quantidadeEstornada,
      estornada: s.estornada,
      idSetorDestino: s.idSetorDestino,
      nomeSetorDestino: s.nomeSetorDestino,
      createdAt: s.createdAt.toISOString(),
      responsavelNome: s.responsavelNome,
    }))
    .filter((s) => s.quantidade > 0);
  const saidasAposBase = Number.isFinite(inventarioMs)
    ? saidas.filter((s) => Date.parse(s.createdAt) > inventarioMs)
    : saidas;
  const totalSaida = estoque.saidaAtiva;

  if (parte === 'apontado') {
    return {
      parte,
      titulo: 'Apontamentos do kit',
      kit: estoque.kit,
      total: totalApontado,
      totalLabel: 'un',
      linhas: apontamentosAposBase.map((p) => ({
        id: `apontamento-${p.id}`,
        descricao: `Apontamento ${String(p.numero).padStart(2, '0')} · ${p.responsavelNome}`,
        quantidade: p.quantidade,
        quando: p.createdAt,
      })),
      apontamentos: apontamentosAposBase,
    };
  }

  if (parte === 'saida') {
    return {
      parte,
      titulo: 'Saídas do kit',
      kit: estoque.kit,
      total: totalSaida,
      totalLabel: 'un',
      linhas: saidasAposBase.map((s) => ({
        id: `saida-${s.id}`,
        descricao: `Saída ${String(s.numero).padStart(2, '0')} · ${s.nomeSetorDestino} · ${s.responsavelNome}`,
        quantidade: s.quantidade,
        quando: s.createdAt,
      })),
      saidas: saidasAposBase,
    };
  }

  if (parte === 'inicial') {
    return {
      parte,
      titulo: 'Saldo inicial do kit',
      kit: estoque.kit,
      total: estoque.saldoInicial,
      totalLabel: 'un',
      corteEm,
      linhas: [
        {
          id: 'inicial',
          descricao: estoque.inventarioEm
            ? 'Quantidade inventariada no Nomus'
            : corteEm
              ? 'Saldo do Nomus gravado no corte'
              : 'Saldo inicial ainda não foi gravado',
          quantidade: estoque.saldoInicial,
          quando: corteEm,
        },
      ],
    };
  }

  if (parte === 'entradas') {
    const movimentos = await listarMovimentosProdutoSetorKits(idProduto);
    const corteMs = corteEm ? Date.parse(corteEm) : Number.NaN;
    const entradasNomus = movimentos.data.filter((m) => {
      if (m.sentido !== 'entrada') return false;
      if (/invent/i.test(m.tipoNome)) return false;
      const quando = Date.parse(m.data);
      if (Number.isFinite(inventarioMs)) return Number.isFinite(quando) && quando > inventarioMs;
      if (!Number.isFinite(corteMs)) return true;
      return Number.isFinite(quando) && quando >= corteMs;
    });
    return {
      parte,
      titulo: 'Entradas do Nomus',
      kit: estoque.kit,
      total: estoque.entradasAposCorte,
      totalLabel: 'un',
      corteEm,
      linhas: [
        {
          id: 'entradas',
          descricao: estoque.inventarioEm
            ? 'Entradas do Nomus depois do inventário'
            : 'Aumento do saldo Nomus depois do corte',
          quantidade: estoque.entradasAposCorte,
          quando: corteEm,
        },
      ],
      movimentosNomus: entradasNomus,
      erro: movimentos.erro,
    };
  }

  return {
    parte: 'estoque' as const,
    titulo: 'Estoque do kit',
    kit: estoque.kit,
    total: estoque.saldoGestao,
    totalLabel: 'un',
    corteEm,
    linhas: [
      { id: 'inicial', descricao: 'Saldo inicial', quantidade: estoque.saldoInicial, parte: 'inicial' as const },
      { id: 'entradas', descricao: 'Entradas Nomus', quantidade: estoque.entradasAposCorte, parte: 'entradas' as const },
      { id: 'apontado', descricao: 'Apontado no Gestão', quantidade: estoque.apontadoAtivo, parte: 'apontado' as const },
      { id: 'saida', descricao: 'Saídas do Gestão', quantidade: estoque.saidaAtiva, parte: 'saida' as const },
    ],
  };
}

export async function registrarProducao(params: {
  idProdutoKit: number;
  quantidade: number;
  observacao?: string | null;
  usuarioId: number | null;
  responsavelNome: string;
}) {
  const quantidade = arredondarQtde(params.quantidade);
  if (!(quantidade > 0)) {
    return { erro: 'Informe uma quantidade maior que zero.', status: 400 as const };
  }
  const ficha = await obterFichaComSaldo(params.idProdutoKit, quantidade);
  if ('erro' in ficha && ficha.erro) {
    return { erro: ficha.erro, status: ficha.status };
  }
  if (!('kit' in ficha) || !ficha.kit) {
    return { erro: 'Kit não encontrado no Nomus.', status: 404 as const };
  }
  if (ficha.componentes.length === 0) {
    return { erro: 'Este kit não tem lista de material no Nomus.', status: 400 as const };
  }
  const faltando = ficha.componentes.filter((c) => !c.suficiente);
  if (faltando.length > 0) {
    const nomes = faltando.map((c) => `${c.codigo} (saldo ${c.saldoGestao}, precisa ${c.necessario})`);
    return {
      erro: `Saldo insuficiente: ${nomes.join('; ')}.`,
      status: 400 as const,
    };
  }

  const kit = ficha.kit;
  const criada = await prisma.$transaction(async (tx) => {
    const ultimo = await tx.almoxKitProducao.aggregate({ _max: { numero: true } });
    const numero = (ultimo._max.numero ?? 0) + 1;
    return tx.almoxKitProducao.create({
      data: {
        numero,
        idProdutoKit: kit.idProduto,
        codigoKit: kit.codigo,
        descricaoKit: kit.descricao,
        quantidade,
        usuarioId: params.usuarioId,
        responsavelNome: params.responsavelNome,
        observacao: params.observacao?.trim() || null,
        itens: {
          create: ficha.componentes.map((c: AlmoxKitFichaItem & { necessario: number }) => ({
            idProdutoComponente: c.idProduto,
            codigo: c.codigo,
            descricao: c.descricao,
            qtdePorKit: c.qtdePorKit,
            quantidade: c.necessario,
          })),
        },
      },
      include: { itens: true },
    });
  });
  return { data: criada };
}

export async function estornarProducao(id: number, quantidade: number) {
  const qtd = arredondarQtde(quantidade);
  if (!(qtd > 0)) {
    return { erro: 'Informe uma quantidade maior que zero.', status: 400 as const };
  }
  const atual = await prisma.almoxKitProducao.findUnique({ where: { id } });
  if (!atual) return { erro: 'Produção não encontrada.', status: 404 as const };
  if (atual.estornada) return { erro: 'Esta produção já foi estornada.', status: 400 as const };
  const ativa = quantidadeAtivaProducao(atual);
  if (qtd - ativa > 1e-9) {
    return {
      erro: `A quantidade do estorno não pode passar de ${ativa}.`,
      status: 400 as const,
    };
  }
  const estoque = await obterEstoqueKit(atual.idProdutoKit);
  if ('saldoGestao' in estoque && qtd - estoque.saldoGestao > 1e-9) {
    return {
      erro: `O estorno não pode passar do estoque atual do kit (${estoque.saldoGestao}). Parte já saiu para outro setor.`,
      status: 400 as const,
    };
  }
  const quantidadeEstornada = arredondarQtde(atual.quantidadeEstornada + qtd);
  const estornada = quantidadeEstornada + 1e-9 >= atual.quantidade;
  const data = await prisma.$transaction(async (tx) => {
    const atualizada = await tx.almoxKitProducao.update({
      where: { id },
      data: { quantidadeEstornada, estornada },
    });
    await tx.almoxKitEstorno.create({
      data: { tipo: 'producao', registroId: id, quantidade: qtd },
    });
    return atualizada;
  });
  return { data };
}

export async function listarProducoes(limit = 80) {
  const rows = await prisma.almoxKitProducao.findMany({
    include: { itens: true },
    orderBy: { createdAt: 'desc' },
    take: Math.min(Math.max(limit, 1), 200),
  });
  return rows.map((r) => ({
    id: r.id,
    numero: r.numero,
    idProdutoKit: r.idProdutoKit,
    codigoKit: r.codigoKit,
    descricaoKit: r.descricaoKit,
    quantidade: r.quantidade,
    quantidadeEstornada: r.quantidadeEstornada,
    quantidadeAtiva: quantidadeAtivaProducao(r),
    responsavelNome: r.responsavelNome,
    observacao: r.observacao,
    estornada: r.estornada,
    createdAt: r.createdAt.toISOString(),
    itens: r.itens.map((i) => ({
      codigo: i.codigo,
      descricao: i.descricao,
      quantidade: baixaAtivaItem({
        quantidadeItem: i.quantidade,
        quantidadeKit: r.quantidade,
        quantidadeEstornada: r.quantidadeEstornada,
        estornada: r.estornada,
      }),
    })),
  }));
}

export async function listarSetoresDestinoSaida() {
  return listarSetoresProducaoNomus();
}

export async function registrarSaida(params: {
  idProdutoKit: number;
  quantidade: number;
  idSetorDestino: number | null;
  observacao?: string | null;
  usuarioId: number | null;
  responsavelNome: string;
  solicitacaoItemId?: number | null;
}) {
  const quantidade = arredondarQtde(params.quantidade);
  if (!(quantidade > 0)) {
    return { erro: 'Informe uma quantidade maior que zero.', status: 400 as const };
  }
  const solicitacaoItemId = params.solicitacaoItemId ?? null;
  if (!solicitacaoItemId) {
    return { erro: 'A saída do kit é registrada no atendimento da solicitação.', status: 400 as const };
  }
  const encontrado = await kitDoAlmoxarifado(params.idProdutoKit);
  if ('erro' in encontrado) return encontrado;
  const estoque = await obterEstoqueKit(params.idProdutoKit);
  if (!('saldoGestao' in estoque)) {
    return { erro: estoque.erro ?? 'Não foi possível consultar o estoque do kit.', status: estoque.status };
  }
  if (quantidade - estoque.saldoGestao > 1e-9) {
    return {
      erro: `Estoque insuficiente: há ${estoque.saldoGestao} un deste kit.`,
      status: 400 as const,
    };
  }
  const kit = encontrado.kit;
  const item = await prisma.almoxKitSolicitacaoItem.findUnique({
    where: { id: solicitacaoItemId },
    include: {
      solicitacao: { select: { status: true, idSetorRequisitante: true, nomeSetorRequisitante: true } },
      saidas: { select: { quantidade: true, quantidadeEstornada: true, estornada: true } },
    },
  });
  const destino = await resolverDestinoSaida(item?.solicitacao ?? null, params.idSetorDestino);
  if ('erro' in destino) return destino;
  const validacao = validarItemSolicitacaoParaSaida(item, kit.idProduto, quantidade, destino.id);
  if (validacao) return validacao;
  try {
    const criada = await prisma.$transaction(async (tx) => {
      const itemAtual = await tx.almoxKitSolicitacaoItem.findUnique({
        where: { id: solicitacaoItemId },
        include: {
          solicitacao: { select: { status: true, idSetorRequisitante: true, nomeSetorRequisitante: true } },
          saidas: { select: { quantidade: true, quantidadeEstornada: true, estornada: true } },
        },
      });
      const destinoAtual = await resolverDestinoSaida(itemAtual?.solicitacao ?? null, params.idSetorDestino);
      if ('erro' in destinoAtual) {
        throw Object.assign(new Error(destinoAtual.erro), { status: destinoAtual.status });
      }
      const validacaoAtual = validarItemSolicitacaoParaSaida(itemAtual, kit.idProduto, quantidade, destinoAtual.id);
      if (validacaoAtual) {
        throw Object.assign(new Error(validacaoAtual.erro), { status: validacaoAtual.status });
      }
      const ultimo = await tx.almoxKitSaida.aggregate({ _max: { numero: true } });
      const numero = (ultimo._max.numero ?? 0) + 1;
      const saida = await tx.almoxKitSaida.create({
        data: {
          numero,
          idProdutoKit: kit.idProduto,
          codigoKit: kit.codigo,
          descricaoKit: kit.descricao,
          quantidade,
          idSetorDestino: destinoAtual.id,
          nomeSetorDestino: destinoAtual.nome,
          usuarioId: params.usuarioId,
          responsavelNome: params.responsavelNome,
          observacao: params.observacao?.trim() || null,
          solicitacaoItemId,
        },
      });
      const quantidadeAtendida = arredondarQtde(
        itemAtual!.saidas.reduce((total, s) => total + quantidadeAtivaProducao(s), 0) + quantidade,
      );
      const itemAtendido = await tx.almoxKitSolicitacaoItem.update({
        where: { id: solicitacaoItemId },
        data: { atendido: quantidadeAtendida + 1e-9 >= itemAtual!.quantidade },
      });
      await atualizarStatusSolicitacao(tx, itemAtendido.solicitacaoId);
      return saida;
    });
    return { data: criada };
  } catch (err) {
    const status = typeof err === 'object' && err && 'status' in err ? Number((err as { status: number }).status) : 0;
    if (status === 400 || status === 404) {
      return { erro: err instanceof Error ? err.message : 'Não foi possível atender a solicitação.', status: status as 400 | 404 };
    }
    throw err;
  }
}

export async function estornarSaida(id: number, quantidade: number) {
  const qtd = arredondarQtde(quantidade);
  if (!(qtd > 0)) {
    return { erro: 'Informe uma quantidade maior que zero.', status: 400 as const };
  }
  const atual = await prisma.almoxKitSaida.findUnique({ where: { id } });
  if (!atual) return { erro: 'Saída não encontrada.', status: 404 as const };
  if (atual.estornada) return { erro: 'Esta saída já foi estornada.', status: 400 as const };
  const ativa = quantidadeAtivaProducao(atual);
  if (qtd - ativa > 1e-9) {
    return {
      erro: `A quantidade do estorno não pode passar de ${ativa}.`,
      status: 400 as const,
    };
  }
  const quantidadeEstornada = arredondarQtde(atual.quantidadeEstornada + qtd);
  const estornada = quantidadeEstornada + 1e-9 >= atual.quantidade;
  const data = await prisma.$transaction(async (tx) => {
    const atualizada = await tx.almoxKitSaida.update({
      where: { id },
      data: { quantidadeEstornada, estornada },
    });
    await tx.almoxKitEstorno.create({
      data: { tipo: 'saida', registroId: id, quantidade: qtd },
    });
    if (atual.solicitacaoItemId) {
      const item = await tx.almoxKitSolicitacaoItem.findUnique({ where: { id: atual.solicitacaoItemId } });
      if (item) {
        const saidas = await tx.almoxKitSaida.findMany({
          where: { solicitacaoItemId: item.id },
          select: { quantidade: true, quantidadeEstornada: true, estornada: true },
        });
        const quantidadeAtendida = saidas.reduce((total, s) => total + quantidadeAtivaProducao(s), 0);
        await tx.almoxKitSolicitacaoItem.update({
          where: { id: item.id },
          data: { atendido: quantidadeAtendida + 1e-9 >= item.quantidade },
        });
        await atualizarStatusSolicitacao(tx, item.solicitacaoId);
      }
    }
    return atualizada;
  });
  return { data };
}

export async function listarSaidas(limit = 80) {
  const rows = await prisma.almoxKitSaida.findMany({
    orderBy: { createdAt: 'desc' },
    take: Math.min(Math.max(limit, 1), 200),
    include: {
      solicitacaoItem: {
        select: {
          id: true,
          finalidade: true,
          solicitacao: { select: { id: true, numero: true } },
        },
      },
    },
  });
  return rows.map((r) => ({
    id: r.id,
    numero: r.numero,
    idProdutoKit: r.idProdutoKit,
    codigoKit: r.codigoKit,
    descricaoKit: r.descricaoKit,
    quantidade: r.quantidade,
    quantidadeEstornada: r.quantidadeEstornada,
    quantidadeAtiva: quantidadeAtivaProducao(r),
    idSetorDestino: r.idSetorDestino,
    nomeSetorDestino: r.nomeSetorDestino,
    responsavelNome: r.responsavelNome,
    observacao: r.observacao,
    estornada: r.estornada,
    createdAt: r.createdAt.toISOString(),
    solicitacaoId: r.solicitacaoItem?.solicitacao.id ?? null,
    solicitacaoNumero: r.solicitacaoItem?.solicitacao.numero ?? null,
    solicitacaoItemId: r.solicitacaoItem?.id ?? null,
    finalidade: r.solicitacaoItem?.finalidade ?? null,
  }));
}

type TxAlmoxKits = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

async function resolverDestinoSaida(
  solicitacao: { idSetorRequisitante: number | null; nomeSetorRequisitante: string | null } | null,
  idSetorInformado: number | null,
): Promise<{ id: number | null; nome: string } | { erro: string; status: 400 }> {
  const nomeCadastro = solicitacao?.nomeSetorRequisitante?.trim() || '';
  if (nomeCadastro) {
    return { id: solicitacao?.idSetorRequisitante ?? null, nome: nomeCadastro };
  }
  if (idSetorInformado == null) {
    return { erro: 'Escolha um setor de produção cadastrado no Nomus.', status: 400 };
  }
  const setor = await obterSetorProducaoNomus(idSetorInformado);
  if (!setor) {
    return { erro: 'Escolha um setor de produção cadastrado no Nomus.', status: 400 };
  }
  return { id: setor.id, nome: setor.nome };
}

function validarItemSolicitacaoParaSaida(
  item: {
    idProdutoKit: number;
    quantidade: number;
    atendido: boolean;
    saidas: { quantidade: number; quantidadeEstornada: number; estornada: boolean }[];
    solicitacao: { status: string; idSetorRequisitante: number | null };
  } | null,
  idProdutoKit: number,
  quantidade: number,
  idSetorDestino: number | null,
) {
  if (!item) return { erro: 'Item da solicitação não encontrado.', status: 404 as const };
  if (item.solicitacao.status === 'cancelada') {
    return { erro: 'Esta solicitação foi cancelada.', status: 400 as const };
  }
  if (item.solicitacao.idSetorRequisitante != null && item.solicitacao.idSetorRequisitante !== idSetorDestino) {
    return { erro: 'O setor de destino precisa ser o setor requisitante da solicitação.', status: 400 as const };
  }
  if (item.idProdutoKit !== idProdutoKit) {
    return { erro: 'O kit da saída precisa ser o mesmo da solicitação.', status: 400 as const };
  }
  const quantidadeAtendida = item.saidas.reduce((total, s) => total + quantidadeAtivaProducao(s), 0);
  const restante = arredondarQtde(item.quantidade - quantidadeAtendida);
  if (!(restante > 1e-9)) return { erro: 'Este kit da solicitação já foi atendido.', status: 400 as const };
  if (quantidade - restante > 1e-9) {
    return { erro: `A quantidade não pode passar do restante da solicitação (${restante}).`, status: 400 as const };
  }
  return null;
}

async function atualizarStatusSolicitacao(tx: TxAlmoxKits, solicitacaoId: number) {
  const itens = await tx.almoxKitSolicitacaoItem.findMany({
    where: { solicitacaoId },
    select: {
      quantidade: true,
      saidas: { select: { quantidade: true, quantidadeEstornada: true, estornada: true } },
    },
  });
  const quantidades = itens.map((item) =>
    item.saidas.reduce((total, s) => total + quantidadeAtivaProducao(s), 0),
  );
  const status: StatusSolicitacaoKit = itens.every((item, i) => quantidades[i] + 1e-9 >= item.quantidade)
    ? 'atendida'
    : quantidades.some((q) => q > 1e-9)
      ? 'parcial'
      : 'pendente';
  await tx.almoxKitSolicitacao.updateMany({
    where: { id: solicitacaoId, status: { not: 'cancelada' } },
    data: {
      status,
      atendidaEm: status === 'atendida' ? new Date() : null,
    },
  });
}

function mapSolicitacao(row: {
  id: number;
  numero: number;
  usuarioId: number | null;
  solicitanteNome: string;
  idSetorRequisitante: number | null;
  nomeSetorRequisitante: string | null;
  status: string;
  createdAt: Date;
  atendidaEm: Date | null;
  canceladaEm: Date | null;
  canceladaPorNome: string | null;
  motivoCancelamento: string | null;
  itens: {
    id: number;
    idProdutoKit: number;
    codigoKit: string;
    descricaoKit: string;
    quantidade: number;
    finalidade: string;
    atendido: boolean;
    saidaId: number | null;
    saidas: {
      id: number;
      numero: number;
      nomeSetorDestino: string;
      createdAt: Date;
      quantidade: number;
      quantidadeEstornada: number;
      estornada: boolean;
    }[];
  }[];
}) {
  const status: StatusSolicitacaoKitGravado =
    row.status === 'cancelada'
      ? 'cancelada'
      : (['pendente', 'parcial', 'atendida'] as const).includes(row.status as StatusSolicitacaoKit)
        ? (row.status as StatusSolicitacaoKit)
        : statusSolicitacaoKit(row.itens);
  return {
    id: row.id,
    numero: row.numero,
    usuarioId: row.usuarioId,
    solicitanteNome: row.solicitanteNome,
    idSetorRequisitante: row.idSetorRequisitante,
    nomeSetorRequisitante: row.nomeSetorRequisitante,
    status,
    createdAt: row.createdAt.toISOString(),
    atendidaEm: row.atendidaEm?.toISOString() ?? null,
    canceladaEm: row.canceladaEm?.toISOString() ?? null,
    canceladaPorNome: row.canceladaPorNome,
    motivoCancelamento: row.motivoCancelamento,
    itens: row.itens.map((item) => {
      const saidas = item.saidas.map((saida) => ({
        id: saida.id,
        numero: saida.numero,
        nomeSetorDestino: saida.nomeSetorDestino,
        createdAt: saida.createdAt.toISOString(),
        quantidade: saida.quantidade,
        quantidadeEstornada: saida.quantidadeEstornada,
        quantidadeAtiva: quantidadeAtivaProducao(saida),
        estornada: saida.estornada,
      }));
      const quantidadeAtendida = arredondarQtde(
        saidas.reduce((total, saida) => total + saida.quantidadeAtiva, 0),
      );
      const ultima = saidas.at(-1) ?? null;
      return {
        id: item.id,
        idProdutoKit: item.idProdutoKit,
        codigoKit: item.codigoKit,
        descricaoKit: item.descricaoKit,
        quantidade: item.quantidade,
        quantidadeAtendida,
        quantidadeRestante: Math.max(0, arredondarQtde(item.quantidade - quantidadeAtendida)),
        finalidade: item.finalidade,
        atendido: quantidadeAtendida + 1e-9 >= item.quantidade,
        saidas,
        saidaId: ultima?.id ?? null,
        saidaNumero: ultima?.numero ?? null,
        nomeSetorDestino: ultima?.nomeSetorDestino ?? null,
        saidaEm: ultima?.createdAt ?? null,
        saidaQuantidade: ultima?.quantidade ?? null,
        saidaQuantidadeEstornada: ultima?.quantidadeEstornada ?? null,
        saidaQuantidadeAtiva: ultima?.quantidadeAtiva ?? null,
        saidaEstornada: ultima?.estornada ?? null,
      };
    }),
  };
}

const includeSolicitacao = {
  itens: {
    orderBy: { id: 'asc' as const },
    include: {
      saidas: {
        orderBy: { createdAt: 'asc' as const },
        select: {
          id: true,
          numero: true,
          nomeSetorDestino: true,
          createdAt: true,
          quantidade: true,
          quantidadeEstornada: true,
          estornada: true,
        },
      },
    },
  },
};

export async function listarSolicitacoes(limit = 120, usuarioId?: number | null) {
  const rows = await prisma.almoxKitSolicitacao.findMany({
    where: usuarioId == null ? undefined : { usuarioId },
    orderBy: { createdAt: 'desc' },
    take: Math.min(Math.max(limit, 1), 200),
    include: includeSolicitacao,
  });
  return rows.map(mapSolicitacao);
}

export async function obterSolicitacao(id: number) {
  const row = await prisma.almoxKitSolicitacao.findUnique({
    where: { id },
    include: includeSolicitacao,
  });
  if (!row) return { erro: 'Solicitação não encontrada.', status: 404 as const };
  return { data: mapSolicitacao(row) };
}

export async function cancelarSolicitacao(params: {
  id: number;
  motivo: string;
  usuarioId: number | null;
  usuarioNome: string;
}) {
  const motivo = params.motivo.trim();
  if (!motivo) return { erro: 'Informe o motivo do cancelamento.', status: 400 as const };
  const atual = await prisma.almoxKitSolicitacao.findUnique({
    where: { id: params.id },
    include: {
      itens: {
        select: {
          saidas: { select: { quantidade: true, quantidadeEstornada: true, estornada: true } },
        },
      },
    },
  });
  if (!atual) return { erro: 'Solicitação não encontrada.', status: 404 as const };
  if (atual.status === 'cancelada') return { erro: 'Esta solicitação já foi cancelada.', status: 400 as const };
  if (atual.itens.some((item) => item.saidas.some((saida) => quantidadeAtivaProducao(saida) > 1e-9))) {
    return {
      erro: 'Há kits atendidos nesta solicitação. Estorne as saídas antes de cancelar.',
      status: 400 as const,
    };
  }
  const resultado = await prisma.almoxKitSolicitacao.updateMany({
    where: { id: params.id, status: { not: 'cancelada' } },
    data: {
      status: 'cancelada',
      canceladaEm: new Date(),
      canceladaPorId: params.usuarioId,
      canceladaPorNome: params.usuarioNome,
      motivoCancelamento: motivo,
    },
  });
  if (resultado.count === 0) {
    return { erro: 'A solicitação mudou enquanto era cancelada. Abra de novo e confira.', status: 400 as const };
  }
  return obterSolicitacao(params.id);
}

export type SetorRequisitanteUsuario = {
  setorCadastro: string | null;
  impedimento: string | null;
};

export async function obterSetorRequisitanteDoUsuario(login: string | undefined): Promise<SetorRequisitanteUsuario> {
  if (!login) {
    return {
      setorCadastro: null,
      impedimento: 'Não foi possível identificar o usuário logado.',
    };
  }
  const usuario = await prisma.usuario.findUnique({
    where: { login },
    select: { setor: true, matricula: true },
  });
  let setorCadastro = usuario?.setor?.trim() || '';
  if (!setorCadastro && usuario?.matricula) {
    const colaborador = await obterColaboradorOrganico(usuario.matricula);
    setorCadastro = colaborador?.setor?.trim() || '';
  }
  if (!setorCadastro) {
    return {
      setorCadastro: null,
      impedimento: 'Seu cadastro não tem setor. Vincule a matrícula no cadastro do usuário.',
    };
  }
  return { setorCadastro, impedimento: null };
}

export async function criarSolicitacao(params: {
  nomeSetorRequisitante: string;
  itens: { idProdutoKit: number; quantidade: number; finalidade?: string }[];
  usuarioId: number | null;
  solicitanteNome: string;
}) {
  if (params.itens.length === 0) {
    return { erro: 'Inclua pelo menos um kit.', status: 400 as const };
  }
  const nomeSetorRequisitante = params.nomeSetorRequisitante.trim();
  if (!nomeSetorRequisitante) {
    return { erro: 'Seu cadastro não tem setor.', status: 400 as const };
  }
  const vistos = new Set<number>();
  const itensGravar: {
    idProdutoKit: number;
    codigoKit: string;
    descricaoKit: string;
    quantidade: number;
    finalidade: string;
  }[] = [];
  for (const item of params.itens) {
    const quantidade = arredondarQtde(item.quantidade);
    const finalidade = (item.finalidade ?? '').trim();
    if (!(quantidade > 0)) {
      return { erro: 'Informe uma quantidade maior que zero.', status: 400 as const };
    }
    if (vistos.has(item.idProdutoKit)) {
      return { erro: 'Cada kit pode aparecer só uma vez na mesma solicitação.', status: 400 as const };
    }
    vistos.add(item.idProdutoKit);
    const encontrado = await kitDoAlmoxarifado(item.idProdutoKit);
    if ('erro' in encontrado) return encontrado;
    itensGravar.push({
      idProdutoKit: encontrado.kit.idProduto,
      codigoKit: encontrado.kit.codigo,
      descricaoKit: encontrado.kit.descricao,
      quantidade,
      finalidade,
    });
  }
  const criada = await prisma.$transaction(async (tx) => {
    const ultimo = await tx.almoxKitSolicitacao.aggregate({ _max: { numero: true } });
    const numero = (ultimo._max.numero ?? 0) + 1;
    return tx.almoxKitSolicitacao.create({
      data: {
        numero,
        usuarioId: params.usuarioId,
        solicitanteNome: params.solicitanteNome,
        idSetorRequisitante: null,
        nomeSetorRequisitante,
        status: 'pendente',
        itens: { create: itensGravar },
      },
      include: includeSolicitacao,
    });
  });
  return { data: mapSolicitacao(criada) };
}

const FUSO_PAINEL = 'America/Fortaleza';

function diaLocal(valor: Date | string): string {
  const d = valor instanceof Date ? valor : new Date(valor);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-CA', { timeZone: FUSO_PAINEL });
}

function labelDia(dia: string): string {
  const [y, m, d] = dia.split('-');
  if (!y || !m || !d) return dia;
  return `${d}/${m}`;
}

async function producoesAtivas() {
  return prisma.almoxKitProducao.findMany({
    where: { estornada: false },
    include: { itens: true },
    orderBy: { createdAt: 'desc' },
  });
}

function noPeriodo30d(createdAt: Date): boolean {
  return Date.now() - createdAt.getTime() <= 30 * 24 * 60 * 60 * 1000;
}

function ymdValido(valor: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(valor);
}

function somarDiasYmd(dia: string, dias: number): string {
  const [y, m, d] = dia.split('-').map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + dias));
  return next.toISOString().slice(0, 10);
}

function diasEntre(inicio: string, fim: string): string[] {
  const dias: string[] = [];
  let atual = inicio;
  while (atual <= fim) {
    dias.push(atual);
    atual = somarDiasYmd(atual, 1);
  }
  return dias;
}

export function resolverPeriodoPainel(inicio?: string, fim?: string):
  | { inicio: string; fim: string }
  | { erro: string; status: 400 } {
  const fimPadrao = diaLocal(new Date());
  const inicioPadrao = somarDiasYmd(fimPadrao, -29);
  const ini = (inicio ?? '').trim() || inicioPadrao;
  const end = (fim ?? '').trim() || fimPadrao;
  if (!ymdValido(ini) || !ymdValido(end)) {
    return { erro: 'Informe início e fim no formato aaaa-mm-dd.', status: 400 };
  }
  if (ini > end) {
    return { erro: 'A data início deve ser menor ou igual à data fim.', status: 400 };
  }
  if (diasEntre(ini, end).length > 93) {
    return { erro: 'O período pode ter no máximo 93 dias.', status: 400 };
  }
  return { inicio: ini, fim: end };
}

function noPeriodo(createdAt: Date, inicio: string, fim: string): boolean {
  const dia = diaLocal(createdAt);
  return dia >= inicio && dia <= fim;
}

function recortePeriodo(
  producoes: Awaited<ReturnType<typeof producoesAtivas>>,
  inicio: string,
  fim: string,
) {
  const noFiltro = producoes.filter((p) => noPeriodo(p.createdAt, inicio, fim));
  const kitsApontados = arredondarQtde(noFiltro.reduce((acc, p) => acc + quantidadeAtivaProducao(p), 0));
  const componentesBaixados = arredondarQtde(
    noFiltro.reduce(
      (acc, p) =>
        acc +
        p.itens.reduce(
          (s, i) =>
            s +
            baixaAtivaItem({
              quantidadeItem: i.quantidade,
              quantidadeKit: p.quantidade,
              quantidadeEstornada: p.quantidadeEstornada,
              estornada: p.estornada,
            }),
          0,
        ),
      0,
    ),
  );
  const porKit = new Map<number, { idProduto: number; codigo: string; descricao: string; quantidade: number }>();
  for (const p of noFiltro) {
    const atual = porKit.get(p.idProdutoKit) ?? {
      idProduto: p.idProdutoKit,
      codigo: p.codigoKit,
      descricao: p.descricaoKit,
      quantidade: 0,
    };
    atual.quantidade = arredondarQtde(atual.quantidade + quantidadeAtivaProducao(p));
    porKit.set(p.idProdutoKit, atual);
  }
  const porDia = new Map<string, number>();
  for (const dia of diasEntre(inicio, fim)) {
    porDia.set(dia, 0);
  }
  for (const p of noFiltro) {
    const dia = diaLocal(p.createdAt);
    if (!porDia.has(dia)) continue;
    porDia.set(dia, arredondarQtde((porDia.get(dia) ?? 0) + quantidadeAtivaProducao(p)));
  }
  return {
    inicio,
    fim,
    kitsApontados,
    componentesBaixados,
    graficos: {
      apontadosPorDia: [...porDia.entries()].map(([dia, quantidade]) => ({
        dia,
        label: labelDia(dia),
        quantidade,
      })),
      apontadosPorKit: [...porKit.values()].sort((a, b) => b.quantidade - a.quantidade),
    },
  };
}

export async function obterPainelPeriodo(params?: { inicio?: string; fim?: string }) {
  const periodo = resolverPeriodoPainel(params?.inicio, params?.fim);
  if ('erro' in periodo) return periodo;
  const producoes = await producoesAtivas();
  return recortePeriodo(producoes, periodo.inicio, periodo.fim);
}

async function linhasComponentesDasListas(
  estoque: { linhas: AlmoxKitEstoqueLinha[] },
  kits: { idProduto: number }[],
  atualizarNomus: boolean,
) {
  const fichas = await Promise.all(kits.map((kit) => fichaKitComCache(kit.idProduto, atualizarNomus)));
  return componentesDasFichas(estoque, fichas);
}

async function montarPainel(params: {
  inicio: string;
  fim: string;
  estoque: { linhas: AlmoxKitEstoqueLinha[]; corteEm: string | null; erro?: string };
  kits: Awaited<ReturnType<typeof listarKitsComCapacidade>>;
  componentes: AlmoxKitEstoqueLinha[];
  producoes: Awaited<ReturnType<typeof producoesAtivas>>;
}) {
  const recorte = recortePeriodo(params.producoes, params.inicio, params.fim);
  return {
    corteEm: params.estoque.corteEm,
    ...recorte,
    componentesComSaldo: params.componentes.filter((l) => l.saldoGestao > 0).length,
    kitsCadastrados: params.kits.data.length,
    capacidadeProducao: params.kits.data.filter((k) => k.kitsPossiveis > 0).length,
    kits: params.kits.data,
    erro: params.estoque.erro || params.kits.erro,
  };
}

export async function obterPainel(params?: { inicio?: string; fim?: string }) {
  const periodo = resolverPeriodoPainel(params?.inicio, params?.fim);
  if ('erro' in periodo) return periodo;
  const [estoque, producoes] = await Promise.all([sincronizarSaldosNomus(), producoesAtivas()]);
  const kits = await listarKitsComCapacidade({ estoque, atualizarNomus: true });
  const componentes = await linhasComponentesDasListas(estoque, kits.data, true);
  return montarPainel({
    inicio: periodo.inicio,
    fim: periodo.fim,
    estoque,
    kits,
    componentes,
    producoes,
  });
}

/** Recalcula o painel com o saldo Gestão atual, sem reler o Nomus. */
export async function obterPainelLocal(params?: { inicio?: string; fim?: string }) {
  const periodo = resolverPeriodoPainel(params?.inicio, params?.fim);
  if ('erro' in periodo) return periodo;
  const [estoque, producoes] = await Promise.all([listarEstoqueLocal(), producoesAtivas()]);
  const kits = await listarKitsComCapacidade({ estoque, atualizarNomus: false });
  const componentes = await linhasComponentesDasListas(estoque, kits.data, false);
  return montarPainel({
    inicio: periodo.inicio,
    fim: periodo.fim,
    estoque,
    kits,
    componentes,
    producoes,
  });
}

export type OrigemPainelChave =
  | 'componentes-com-saldo'
  | 'componentes-zerados'
  | 'kits-cadastrados'
  | 'kits-apontados'
  | 'apontados-30d'
  | 'componentes-baixados'
  | 'requisicoes-30d'
  | 'capacidade'
  | 'capacidade-kit'
  | 'apontados-kit'
  | 'apontados-dia';

export async function obterOrigemPainel(params: {
  chave: string;
  idProduto?: number;
  dia?: string;
  inicio?: string;
  fim?: string;
}) {
  const chave = params.chave as OrigemPainelChave;
  const periodo = resolverPeriodoPainel(params.inicio, params.fim);
  if ('erro' in periodo) return periodo;
  if (chave === 'componentes-com-saldo' || chave === 'componentes-zerados') {
    const estoque = await sincronizarSaldosNomus();
    const kits = await kitsNomusComCache(true);
    const componentes = await linhasComponentesDasListas(estoque, kits.data, true);
    const linhas = componentes.filter((l) =>
      chave === 'componentes-com-saldo' ? l.saldoGestao > 0 : l.saldoGestao <= 0,
    );
    return {
      chave,
      titulo: chave === 'componentes-com-saldo' ? 'Componentes com saldo' : 'Componentes zerados',
      total: linhas.length,
      totalLabel: 'componentes',
      tipo: 'componentes' as const,
      componentes: linhas,
      erro: estoque.erro,
    };
  }
  if (chave === 'kits-cadastrados' || chave === 'capacidade') {
    const kits = await listarKitsComCapacidade();
    const lista = kits.data.slice().sort((a, b) => b.kitsPossiveis - a.kitsPossiveis);
    const comCapacidade = lista.filter((k) => k.kitsPossiveis > 0).length;
    return {
      chave,
      titulo: chave === 'capacidade' ? 'Possibilidade de produção máxima por kit' : 'Kits cadastrados',
      total: chave === 'capacidade' ? comCapacidade : lista.length,
      totalLabel: chave === 'capacidade' ? 'kits com capacidade' : 'kits',
      tipo: 'kits' as const,
      kits: lista,
      erro: kits.erro,
    };
  }
  if (chave === 'kits-apontados' || chave === 'apontados-30d' || chave === 'apontados-kit' || chave === 'apontados-dia') {
    const todas = await producoesAtivas();
    const filtradas = todas.filter((p) => {
      if (!noPeriodo(p.createdAt, periodo.inicio, periodo.fim) && chave !== 'apontados-dia') return false;
      if (chave === 'apontados-30d') return noPeriodo30d(p.createdAt);
      if (chave === 'apontados-kit') return p.idProdutoKit === params.idProduto;
      if (chave === 'apontados-dia') return diaLocal(p.createdAt) === params.dia;
      return true;
    });
    const total = arredondarQtde(filtradas.reduce((acc, p) => acc + quantidadeAtivaProducao(p), 0));
    const titulos: Record<string, string> = {
      'kits-apontados': 'Kits apontados',
      'apontados-30d': 'Apontados em 30 dias',
      'apontados-kit': 'Apontamentos do kit',
      'apontados-dia': `Apontamentos de ${params.dia ? labelDia(params.dia) : 'dia'}`,
    };
    return {
      chave,
      titulo: titulos[chave] ?? 'Apontamentos',
      total,
      totalLabel: 'kits',
      tipo: 'apontamentos' as const,
      apontamentos: filtradas.map((r) => ({
        id: r.id,
        numero: r.numero,
        idProdutoKit: r.idProdutoKit,
        codigoKit: r.codigoKit,
        descricaoKit: r.descricaoKit,
        quantidade: quantidadeAtivaProducao(r),
        responsavelNome: r.responsavelNome,
        observacao: r.observacao,
        estornada: r.estornada,
        createdAt: r.createdAt.toISOString(),
        itens: r.itens.map((i) => ({
          codigo: i.codigo,
          descricao: i.descricao,
          quantidade: baixaAtivaItem({
            quantidadeItem: i.quantidade,
            quantidadeKit: r.quantidade,
            quantidadeEstornada: r.quantidadeEstornada,
            estornada: r.estornada,
          }),
        })),
      })),
    };
  }
  if (chave === 'componentes-baixados') {
    const todas = (await producoesAtivas()).filter((p) => noPeriodo(p.createdAt, periodo.inicio, periodo.fim));
    const baixas = todas.flatMap((p) =>
      p.itens.map((i) => ({
        id: i.id,
        producaoId: p.id,
        numero: p.numero,
        codigo: i.codigo,
        descricao: i.descricao,
        quantidade: baixaAtivaItem({
          quantidadeItem: i.quantidade,
          quantidadeKit: p.quantidade,
          quantidadeEstornada: p.quantidadeEstornada,
          estornada: p.estornada,
        }),
        codigoKit: p.codigoKit,
        qtdeKit: quantidadeAtivaProducao(p),
        createdAt: p.createdAt.toISOString(),
        responsavelNome: p.responsavelNome,
      })),
    );
    return {
      chave,
      titulo: 'Componentes baixados',
      total: arredondarQtde(baixas.reduce((acc, b) => acc + b.quantidade, 0)),
      totalLabel: 'unidades',
      tipo: 'baixas' as const,
      baixas,
    };
  }
  if (chave === 'requisicoes-30d') {
    const requisicoes = await listarRequisicoesSetorKits({ dias: 30, limit: 400 });
    return {
      chave,
      titulo: 'Requisições dos últimos 30 dias',
      total: requisicoes.data.length,
      totalLabel: 'itens',
      tipo: 'requisicoes' as const,
      requisicoes: requisicoes.data,
      erro: requisicoes.erro,
    };
  }
  if (chave === 'capacidade-kit') {
    const idProduto = params.idProduto ?? 0;
    const ficha = await obterFichaComSaldo(idProduto, 1);
    if ('erro' in ficha && ficha.erro) {
      return { erro: ficha.erro, status: ficha.status };
    }
    if (!('kit' in ficha) || !ficha.kit) {
      return { erro: 'Kit não encontrado no almoxarifado de kits.', status: 404 as const };
    }
    return {
      chave,
      titulo: `Possibilidade máxima de ${ficha.kit.codigo}`,
      total: ficha.kitsPossiveis,
      totalLabel: 'kits no máximo',
      tipo: 'ficha' as const,
      ficha,
    };
  }
  return { erro: 'Indicador inválido.', status: 400 as const };
}

export { listarRequisicoesSetorKits };
