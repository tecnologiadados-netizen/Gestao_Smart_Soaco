/**
 * Sugere o pedido de compra de uma NF sem o número citado.
 * As três buscas (descrição, CNPJ e código no fornecedor) valem ao mesmo tempo.
 * Entram pedido liberado, aguardando liberação e atendido parcialmente.
 * Dois liberados exatamente iguais desempata pela emissão mais próxima da nota.
 */

export type StatusPedidoSugestao =
  | 'liberado'
  | 'aguardando_liberacao'
  | 'atendido_parcialmente'
  | 'atendido_totalmente'
  | 'atendido_com_corte'
  | 'cancelado';

export type ItemNotaBusca = {
  codigo: string | null;
  descricao: string;
  unidade: string | null;
  quantidade: number;
  valorUnitario: number;
  valorTotal: number;
};

export type ItemPedidoBusca = {
  idItem: number;
  status: StatusPedidoSugestao;
  codigosFornecedor: string[];
  descricao: string;
  quantidade: number;
  valorUnitario: number;
  valorTotal: number;
};

export type PedidoBusca = {
  idPedido: number;
  nome: string;
  dataEmissao: string | null;
  nomeFornecedor: string | null;
  comprador: string | null;
  cnpj: string | null;
  mesmoFornecedor: boolean;
  itens: ItemPedidoBusca[];
};

export type NotaBusca = {
  dataEmissao: string | null;
  itens: ItemNotaBusca[];
};

export type SinalBusca = 'cnpj' | 'codigo' | 'descricao' | 'mencionado';

export type ItemComparado = {
  descricaoNota: string;
  codigoNota: string | null;
  unidadeNota: string | null;
  qtdeNota: number;
  unitarioNota: number;
  totalNota: number;
  descricaoPedido: string | null;
  codigoPedido: string | null;
  qtdePedido: number | null;
  unitarioPedido: number | null;
  totalPedido: number | null;
  quantidadeIgual: boolean;
  valorIgual: boolean;
};

export type SugestaoVinculo = {
  idPedido: number;
  nome: string;
  dataEmissao: string | null;
  nomeFornecedor: string | null;
  comprador: string | null;
  cnpj: string | null;
  valor: number | null;
  qualidade: 'igual' | 'parecido';
  confianca: 'firme' | 'duvida';
  motivosDuvida: Array<'valor' | 'data'>;
  status: StatusPedidoSugestao;
  aguardandoLiberacao: boolean;
  papel: 'sugerido' | 'tambem_igual';
  desempate: boolean;
  mencionado: boolean;
  sinais: SinalBusca[];
  itens: ItemComparado[];
};

/** Total comparado acima desta fração, ou emissão além destes dias, tira a certeza de um parecido. */
const FRACAO_VALOR_DUVIDA = 0.1;
const DIAS_DATA_DUVIDA = 90;

const PARADAS = new Set(['de', 'da', 'do', 'das', 'dos', 'para', 'pra', 'com', 'sem', 'em', 'na', 'no', 'nas', 'nos', 'um', 'uma', 'e', 'ou', 'a', 'o']);

function tokens(texto: string): string[] {
  const norm = texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ');
  const vistos = new Set<string>();
  const saida: string[] = [];
  for (const parte of norm.split(' ')) {
    if (parte.length < 2 || PARADAS.has(parte) || vistos.has(parte)) continue;
    vistos.add(parte);
    saida.push(parte);
  }
  return saida;
}

function codigoChave(valor: string | null | undefined): string {
  return String(valor ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

function quaseIgual(a: number, b: number, tolerancia: number): boolean {
  return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tolerancia;
}

function numeroTag(texto: string, tag: string): number {
  const m = new RegExp(`<${tag}>([^<]*)</${tag}>`, 'i').exec(texto);
  if (!m) return 0;
  const n = Number(String(m[1]).trim().replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
}

function textoTag(texto: string, tag: string): string | null {
  const m = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'i').exec(texto);
  const valor = m?.[1]?.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
  return valor || null;
}

export function extrairNotaParaBusca(xml: string | null | undefined): { cnpj: string | null; itens: ItemNotaBusca[] } {
  if (!xml) return { cnpj: null, itens: [] };
  const emit = /<emit>([\s\S]*?)<\/emit>/i.exec(xml)?.[1] ?? '';
  const cnpjBruto = textoTag(emit, 'CNPJ')?.replace(/\D/g, '') ?? '';
  const cnpj = cnpjBruto.length === 14 ? cnpjBruto : null;
  const itens: ItemNotaBusca[] = [];
  const re = /<det\b[^>]*>([\s\S]*?)<\/det>/gi;
  let achado: RegExpExecArray | null;
  while ((achado = re.exec(xml))) {
    const prod = /<prod>([\s\S]*?)<\/prod>/i.exec(achado[1] ?? '')?.[1] ?? '';
    const descricao = textoTag(prod, 'xProd');
    if (!descricao) continue;
    itens.push({
      codigo: textoTag(prod, 'cProd'),
      descricao,
      unidade: textoTag(prod, 'uCom'),
      quantidade: numeroTag(prod, 'qCom'),
      valorUnitario: numeroTag(prod, 'vUnCom'),
      valorTotal: numeroTag(prod, 'vProd'),
    });
  }
  return { cnpj, itens };
}

type Semelhanca = { igual: boolean; contida: boolean; compartilhados: number; jaccard: number };

function semelhante(a: string, b: string): Semelhanca {
  const ta = tokens(a);
  const tb = tokens(b);
  if (ta.length === 0 || tb.length === 0) return { igual: false, contida: false, compartilhados: 0, jaccard: 0 };
  const sb = new Set(tb);
  const sa = new Set(ta);
  let compartilhados = 0;
  for (const token of ta) if (sb.has(token)) compartilhados += 1;
  const uniao = new Set([...ta, ...tb]).size;
  const jaccard = uniao === 0 ? 0 : compartilhados / uniao;
  const menor = ta.length <= tb.length ? ta : tb;
  const maior = ta.length <= tb.length ? sb : sa;
  const contida = menor.length >= 2 && menor.every((token) => maior.has(token));
  const igual = jaccard >= 0.85 || (contida && menor.length >= 3 && compartilhados >= 3);
  return { igual, contida, compartilhados, jaccard };
}

type Avaliacao = {
  igual: boolean;
  pontos: number;
  quantidadeIgual: boolean;
  valorIgual: boolean;
  codigo: boolean;
  descricao: boolean;
};

function avaliar(nota: ItemNotaBusca, pedido: ItemPedidoBusca): Avaliacao | null {
  const codigoNota = codigoChave(nota.codigo);
  const codigo =
    codigoNota.length >= 3 && pedido.codigosFornecedor.some((item) => codigoChave(item) === codigoNota);
  const desc = semelhante(nota.descricao, pedido.descricao);
  const quantidadeIgual = quaseIgual(nota.quantidade, pedido.quantidade, 0.02);
  const valorIgual = quaseIgual(nota.valorTotal, pedido.valorTotal, 0.05);
  const descricaoUtil = desc.igual || desc.contida || desc.compartilhados >= 2;
  if (!codigo && !descricaoUtil) return null;
  if (!codigo && !desc.igual && !desc.contida && !(quantidadeIgual || valorIgual)) return null;
  let pontos = 0;
  if (codigo) pontos += 80;
  if (desc.igual) pontos += 70;
  else if (desc.contida) pontos += 50;
  else if (desc.compartilhados >= 2) pontos += 20 + desc.jaccard * 20;
  if (quantidadeIgual) pontos += 15;
  if (valorIgual) pontos += 15;
  const identidade = codigo || desc.igual || desc.contida;
  return {
    igual: identidade && quantidadeIgual && valorIgual,
    pontos,
    quantidadeIgual,
    valorIgual,
    codigo,
    descricao: desc.igual || desc.contida || desc.compartilhados >= 2,
  };
}

type Avaliado = {
  pedido: PedidoBusca;
  qualidade: 'igual' | 'parecido';
  confianca: 'firme' | 'duvida';
  motivosDuvida: Array<'valor' | 'data'>;
  pontos: number;
  sinais: SinalBusca[];
  status: StatusPedidoSugestao;
  aguardandoLiberacao: boolean;
  itens: ItemComparado[];
  liberadoIgual: boolean;
};

function fracaoDiferenca(a: number, b: number): number {
  const base = Math.max(Math.abs(a), Math.abs(b));
  if (base <= 0.05) return 0;
  return Math.abs(a - b) / base;
}

function diasEntre(dataPedido: string | null, dataNota: string | null): number | null {
  if (!dataPedido || !dataNota) return null;
  const pedido = Date.parse(`${dataPedido.slice(0, 10)}T00:00:00Z`);
  const nota = Date.parse(`${dataNota.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(pedido) || !Number.isFinite(nota)) return null;
  return Math.round(Math.abs(nota - pedido) / 86_400_000);
}

function motivosDeDuvida(
  nota: NotaBusca,
  pedido: PedidoBusca,
  qualidade: 'igual' | 'parecido',
  itens: ItemComparado[],
): Array<'valor' | 'data'> {
  if (qualidade !== 'parecido') return [];
  const motivos: Array<'valor' | 'data'> = [];
  const totalNota = itens.reduce((soma, item) => soma + item.totalNota, 0);
  const totalPedido = itens.reduce((soma, item) => soma + (item.totalPedido ?? 0), 0);
  if (fracaoDiferenca(totalNota, totalPedido) > FRACAO_VALOR_DUVIDA) motivos.push('valor');
  const dias = diasEntre(pedido.dataEmissao, nota.dataEmissao);
  if (dias != null && dias > DIAS_DATA_DUVIDA) motivos.push('data');
  return motivos;
}

function statusConjunto(statuses: StatusPedidoSugestao[]): StatusPedidoSugestao {
  const unicos = new Set(statuses);
  if (unicos.size === 1) return [...unicos][0]!;
  if (unicos.has('aguardando_liberacao')) return 'aguardando_liberacao';
  if (unicos.has('atendido_parcialmente')) return 'atendido_parcialmente';
  if (unicos.has('liberado')) return 'liberado';
  if (unicos.has('atendido_com_corte')) return 'atendido_com_corte';
  if (unicos.has('atendido_totalmente')) return 'atendido_totalmente';
  return 'cancelado';
}

function avaliarPedido(nota: NotaBusca, pedido: PedidoBusca): Avaliado | null {
  if (nota.itens.length === 0 || pedido.itens.length === 0) return null;
  const usados = new Set<number>();
  const pares: Array<{ nota: ItemNotaBusca; pedido: ItemPedidoBusca; avaliacao: Avaliacao }> = [];
  for (const itemNota of nota.itens) {
    let melhor: { item: ItemPedidoBusca; avaliacao: Avaliacao } | null = null;
    for (const itemPedido of pedido.itens) {
      if (usados.has(itemPedido.idItem)) continue;
      const avaliacao = avaliar(itemNota, itemPedido);
      if (!avaliacao) continue;
      if (!melhor || avaliacao.pontos > melhor.avaliacao.pontos) melhor = { item: itemPedido, avaliacao };
    }
    if (!melhor) continue;
    usados.add(melhor.item.idItem);
    pares.push({ nota: itemNota, pedido: melhor.item, avaliacao: melhor.avaliacao });
  }
  if (pares.length === 0) return null;
  const pontos = pares.reduce((soma, par) => soma + par.avaliacao.pontos, 0);
  const igual = pares.length === nota.itens.length && pares.every((par) => par.avaliacao.igual);
  const sinais = new Set<SinalBusca>();
  if (pedido.mesmoFornecedor) sinais.add('cnpj');
  if (pares.some((par) => par.avaliacao.codigo)) sinais.add('codigo');
  if (pares.some((par) => par.avaliacao.descricao)) sinais.add('descricao');
  if (!pedido.mesmoFornecedor && !sinais.has('codigo')) return null;
  const statuses = pares.map((par) => par.pedido.status);
  const itens = pares.map((par) => ({
    descricaoNota: par.nota.descricao,
    codigoNota: par.nota.codigo,
    unidadeNota: par.nota.unidade,
    qtdeNota: par.nota.quantidade,
    unitarioNota: par.nota.valorUnitario,
    totalNota: par.nota.valorTotal,
    descricaoPedido: par.pedido.descricao,
    codigoPedido: par.pedido.codigosFornecedor[0] ?? null,
    qtdePedido: par.pedido.quantidade,
    unitarioPedido: par.pedido.valorUnitario,
    totalPedido: par.pedido.valorTotal,
    quantidadeIgual: par.avaliacao.quantidadeIgual,
    valorIgual: par.avaliacao.valorIgual,
  }));
  const qualidade = igual ? 'igual' : 'parecido';
  const motivosDuvida = motivosDeDuvida(nota, pedido, qualidade, itens);
  return {
    pedido,
    qualidade,
    confianca: motivosDuvida.length > 0 ? 'duvida' : 'firme',
    motivosDuvida,
    pontos,
    sinais: (['cnpj', 'codigo', 'descricao'] as const).filter((sinal) => sinais.has(sinal)),
    status: statusConjunto(statuses),
    aguardandoLiberacao: statuses.includes('aguardando_liberacao'),
    liberadoIgual: igual && statuses.every((status) => status === 'liberado'),
    itens,
  };
}

function distanciaEmissao(dataPedido: string | null, dataNota: string | null): [number, number] {
  if (!dataPedido || !dataNota) return [Number.POSITIVE_INFINITY, 1];
  const pedido = Date.parse(`${dataPedido.slice(0, 10)}T00:00:00Z`);
  const nota = Date.parse(`${dataNota.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(pedido) || !Number.isFinite(nota)) return [Number.POSITIVE_INFINITY, 1];
  const diff = nota - pedido;
  return [Math.abs(diff), diff < 0 ? 1 : 0];
}

function montar(avaliado: Avaliado, papel: SugestaoVinculo['papel'], desempate: boolean): SugestaoVinculo {
  return {
    idPedido: avaliado.pedido.idPedido,
    nome: avaliado.pedido.nome,
    dataEmissao: avaliado.pedido.dataEmissao,
    nomeFornecedor: avaliado.pedido.nomeFornecedor,
    comprador: avaliado.pedido.comprador,
    cnpj: avaliado.pedido.cnpj,
    valor: avaliado.pedido.itens.reduce((soma, item) => soma + item.valorTotal, 0),
    qualidade: avaliado.qualidade,
    confianca: avaliado.confianca,
    motivosDuvida: avaliado.motivosDuvida,
    status: avaliado.status,
    aguardandoLiberacao: avaliado.aguardandoLiberacao,
    papel,
    desempate,
    mencionado: false,
    sinais: avaliado.sinais,
    itens: avaliado.itens,
  };
}

function itemSoNota(nota: ItemNotaBusca): ItemComparado {
  return {
    descricaoNota: nota.descricao,
    codigoNota: nota.codigo,
    unidadeNota: nota.unidade,
    qtdeNota: nota.quantidade,
    unitarioNota: nota.valorUnitario,
    totalNota: nota.valorTotal,
    descricaoPedido: null,
    codigoPedido: null,
    qtdePedido: null,
    unitarioPedido: null,
    totalPedido: null,
    quantidadeIgual: true,
    valorIgual: true,
  };
}

function itemSoPedido(pedido: ItemPedidoBusca): ItemComparado {
  return {
    descricaoNota: '',
    codigoNota: null,
    unidadeNota: null,
    qtdeNota: 0,
    unitarioNota: 0,
    totalNota: 0,
    descricaoPedido: pedido.descricao,
    codigoPedido: pedido.codigosFornecedor[0] ?? null,
    qtdePedido: pedido.quantidade,
    unitarioPedido: pedido.valorUnitario,
    totalPedido: pedido.valorTotal,
    quantidadeIgual: true,
    valorIgual: true,
  };
}

/** O número escrito na nota vale mesmo quando a descrição e o código não aproximam o item. */
export function sugestaoDePedidoMencionado(nota: NotaBusca, pedido: PedidoBusca): SugestaoVinculo {
  const avaliado = avaliarPedido(nota, pedido);
  if (avaliado) {
    const sinais = (['mencionado', 'cnpj', 'codigo', 'descricao'] as const).filter(
      (sinal) => sinal === 'mencionado' || avaliado.sinais.includes(sinal),
    );
    return {
      ...montar(avaliado, 'sugerido', false),
      confianca: 'firme',
      motivosDuvida: [],
      mencionado: true,
      sinais,
    };
  }
  const itens = [...nota.itens.map(itemSoNota), ...pedido.itens.map(itemSoPedido)];
  const statuses = pedido.itens.map((item) => item.status);
  return {
    idPedido: pedido.idPedido,
    nome: pedido.nome,
    dataEmissao: pedido.dataEmissao,
    nomeFornecedor: pedido.nomeFornecedor,
    comprador: pedido.comprador,
    cnpj: pedido.cnpj,
    valor: pedido.itens.reduce((soma, item) => soma + item.valorTotal, 0),
    qualidade: 'parecido',
    confianca: 'firme',
    motivosDuvida: [],
    status: statuses.length > 0 ? statusConjunto(statuses) : 'liberado',
    aguardandoLiberacao: statuses.includes('aguardando_liberacao'),
    papel: 'sugerido',
    desempate: false,
    mencionado: true,
    sinais: pedido.mesmoFornecedor ? ['mencionado', 'cnpj'] : ['mencionado'],
    itens,
  };
}

export function sugerirVinculos(nota: NotaBusca, pedidos: PedidoBusca[]): SugestaoVinculo[] {
  const avaliados = pedidos
    .map((pedido) => avaliarPedido(nota, pedido))
    .filter((item): item is Avaliado => item != null);
  const iguaisLiberados = avaliados.filter((item) => item.liberadoIgual);
  if (iguaisLiberados.length > 0) {
    const ordenados = [...iguaisLiberados].sort((a, b) => {
      const da = distanciaEmissao(a.pedido.dataEmissao, nota.dataEmissao);
      const db = distanciaEmissao(b.pedido.dataEmissao, nota.dataEmissao);
      return da[0] - db[0] || da[1] - db[1] || b.pedido.idPedido - a.pedido.idPedido;
    });
    const desempate = ordenados.length > 1;
    return ordenados.slice(0, 3).map((item, indice) => montar(item, indice === 0 ? 'sugerido' : 'tambem_igual', desempate && indice === 0));
  }
  const resto = avaliados
    .filter((item) => item.qualidade === 'igual' || item.pontos >= 35)
    .sort((a, b) => {
      if (a.qualidade !== b.qualidade) return a.qualidade === 'igual' ? -1 : 1;
      return b.pontos - a.pontos || b.pedido.idPedido - a.pedido.idPedido;
    });
  const primeiro = resto[0];
  if (!primeiro) return [];
  if (primeiro.qualidade === 'igual') {
    return resto
      .filter((item) => item.qualidade === 'igual')
      .slice(0, 2)
      .map((item, indice) => montar(item, indice === 0 ? 'sugerido' : 'tambem_igual', false));
  }
  return [montar(primeiro, 'sugerido', false)];
}
