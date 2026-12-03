import { prisma } from '../config/prisma.js';
import { criarMatcherTextoLivre } from '../utils/textoLivreBusca.js';

export type PedidoSnapshotBusca = {
  nome: string;
  cliente: string;
  emissao: string;
};

type PedidoIndice = PedidoSnapshotBusca & { snapshotIds: number[] };

const LIMITE_TYPEAHEAD = 40;
const RE_PD_TRIPLO =
  /"PD":"((?:\\.|[^"\\])*)","Emissao":"((?:\\.|[^"\\])*)","Cliente":"((?:\\.|[^"\\])*)"/g;
const RE_PD_SOLO = /"PD":"((?:\\.|[^"\\])*)"/g;

let geracao = 0;
let cache: { geracao: number; porNome: Map<string, PedidoIndice> } | null = null;

export function invalidarIndicePedidosSnapshots(): void {
  geracao += 1;
  cache = null;
}

function decodificarJsonString(s: string): string {
  try {
    return JSON.parse(`"${s}"`) as string;
  } catch {
    return s;
  }
}

/** Extrai PDs distintos de um payload já serializado, sem interpretar o JSON inteiro. */
export function extrairPedidosDoPayload(payload: string): PedidoSnapshotBusca[] {
  const vistos = new Map<string, PedidoSnapshotBusca>();
  RE_PD_TRIPLO.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = RE_PD_TRIPLO.exec(payload))) {
    const nome = decodificarJsonString(m[1] ?? '').trim();
    if (!nome || nome === '—') continue;
    if (vistos.has(nome)) continue;
    vistos.set(nome, {
      nome,
      emissao: decodificarJsonString(m[2] ?? '').slice(0, 10),
      cliente: decodificarJsonString(m[3] ?? '').trim(),
    });
  }
  if (vistos.size === 0) {
    RE_PD_SOLO.lastIndex = 0;
    while ((m = RE_PD_SOLO.exec(payload))) {
      const nome = decodificarJsonString(m[1] ?? '').trim();
      if (!nome || nome === '—' || vistos.has(nome)) continue;
      vistos.set(nome, { nome, emissao: '', cliente: '' });
    }
  }
  return [...vistos.values()];
}

async function obterIndice(): Promise<Map<string, PedidoIndice>> {
  if (cache && cache.geracao === geracao) return cache.porNome;
  const minha = geracao;
  const rows = await prisma.sequenciamentoCarradasSnapshot.findMany({
    select: { id: true, payload: true },
  });
  if (minha !== geracao) return obterIndice();
  const porNome = new Map<string, PedidoIndice>();
  for (const row of rows) {
    for (const pedido of extrairPedidosDoPayload(row.payload)) {
      const atual = porNome.get(pedido.nome);
      if (!atual) {
        porNome.set(pedido.nome, { ...pedido, snapshotIds: [row.id] });
        continue;
      }
      atual.snapshotIds.push(row.id);
      if (!atual.cliente && pedido.cliente) atual.cliente = pedido.cliente;
      if (!atual.emissao && pedido.emissao) atual.emissao = pedido.emissao;
    }
  }
  if (minha !== geracao) return obterIndice();
  cache = { geracao: minha, porNome };
  return porNome;
}

export async function buscarPedidosNosSnapshots(termo: string): Promise<PedidoSnapshotBusca[]> {
  const q = termo.trim();
  if (q.length < 2) return [];
  const porNome = await obterIndice();
  const match = criarMatcherTextoLivre(q);
  const achados: PedidoIndice[] = [];
  for (const pedido of porNome.values()) {
    if (match(pedido.nome) || match(pedido.cliente)) achados.push(pedido);
  }
  achados.sort((a, b) => b.emissao.localeCompare(a.emissao) || a.nome.localeCompare(b.nome, 'pt-BR'));
  return achados.slice(0, LIMITE_TYPEAHEAD).map(({ nome, cliente, emissao }) => ({
    nome,
    cliente,
    emissao,
  }));
}

export async function idsSnapshotsDoPedido(nome: string): Promise<number[]> {
  const q = nome.trim();
  if (!q) return [];
  const porNome = await obterIndice();
  return porNome.get(q)?.snapshotIds ?? [];
}
