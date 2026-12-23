/**
 * Sugere o pedido de compra de uma NF sem o número citado.
 * As buscas (descrição, CNPJ, razão social e código no fornecedor) valem ao mesmo tempo.
 * Entram pedido liberado, aguardando liberação e atendido parcialmente.
 * Pedido atendido totalmente ou atendido com corte já foi finalizado e não entra.
 * Item com liberação gravada conta como liberado, mesmo se o status interno ainda for 3.
 * Uma nota pode ter um pedido por item. Dois liberados exatamente iguais desempata pela emissão mais próxima da nota.
 * Dois parecidos que cobrem os mesmos itens desempata pelo saldo a receber: a quantidade da nota
 * que fecha com o que ainda falta receber (pedida menos a já recebida).
 * Pré-entrada e NF já vinculadas contam como recebidas, mesmo com o pedido ainda liberado.
 * Pedido atendido por completo por esses vínculos sai da sugestão.
 */

import { unidadeEhPeso } from './doubleCheckInPeso.js';
import { LIMIAR_QTDE_PESO_PCT } from '../services/doubleCheckInNatureza.js';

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
  /** Quantidade já recebida. O saldo a receber é quantidade − este valor. */
  qtdeAtendida?: number | null;
  /** Quantidade já ligada a pré-entrada ou NF, inclusive quando o Nomus ainda não baixou o saldo. */
  qtdeVinculada?: number | null;
  valorUnitario: number;
  valorTotal: number;
  unidade?: string | null;
};

export type VinculoFornecedor = 'cnpj' | 'nome' | 'nome_total';

export type PedidoBusca = {
  idPedido: number;
  nome: string;
  dataEmissao: string | null;
  nomeFornecedor: string | null;
  comprador: string | null;
  cnpj: string | null;
  /** Total do pedido (produtos, IPI, frete e substituição). */
  valorTotal?: number | null;
  mesmoFornecedor: boolean;
  /** Como o fornecedor da nota chegou neste pedido. Sem o campo, mesmoFornecedor vale como CNPJ. */
  vinculoFornecedor?: VinculoFornecedor;
  itens: ItemPedidoBusca[];
};

export type NotaBusca = {
  dataEmissao: string | null;
  /** Total oficial da nota (vNF). */
  valor?: number | null;
  itens: ItemNotaBusca[];
};

export type SinalBusca = 'cnpj' | 'nome' | 'codigo' | 'descricao' | 'mencionado';

export type ItemComparado = {
  descricaoNota: string;
  codigoNota: string | null;
  unidadeNota: string | null;
  qtdeNota: number;
  unitarioNota: number;
  totalNota: number;
  descricaoPedido: string | null;
  codigoPedido: string | null;
  unidadePedido: string | null;
  qtdePedido: number | null;
  unitarioPedido: number | null;
  totalPedido: number | null;
  /**
   * Quantidade do pedido ÷ quantidade da nota, quando é embalagem (10, 12, 100 ou 1.000)
   * e o unitário acompanha. 100 = a nota está em cento e o pedido em unidade.
   */
  fatorUnidade: number | null;
  quantidadeIgual: boolean;
  valorIgual: boolean;
  /** A quantidade exibida é o saldo a receber, não a quantidade pedida. */
  peloSaldo: boolean;
  qtdeSaldo: number | null;
  qtdeAtendida: number | null;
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
  /** Por que este pedido venceu outro parecido. */
  criterioDesempate?: 'emissao' | 'saldo' | null;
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
  const add = (parte: string) => {
    if (parte.length < 2 || PARADAS.has(parte) || vistos.has(parte)) return;
    vistos.add(parte);
    saida.push(parte);
  };
  for (const parte of norm.split(' ')) add(parte);
  for (const parte of [...saida]) {
    const unidade = /^(\d+)(mm|cm|mts|mt|kg|ml|un|pc|m|g|l)$/.exec(parte);
    if (unidade?.[1] && unidade[2]) {
      add(unidade[1]);
      add(unidade[2]);
    }
    for (const digito of parte.match(/\d{3,}/g) ?? []) add(digito);
  }
  return saida;
}

const SUFIXO_JURIDICO = new Set(['ltda', 'me', 'epp', 'eireli', 'sa']);
const GENERICO_NOME = new Set([
  'industria',
  'industrial',
  'comercio',
  'comercial',
  'servico',
  'servicos',
  'distribuicao',
  'distribuidora',
  'supermercado',
  'supermercados',
  'alimentos',
  'produtos',
  'empresa',
  'grupo',
  'nacional',
  'brasileira',
  'brasil',
  'filial',
]);

function chaveNomeFornecedor(nome: string | null | undefined): string {
  if (!nome) return '';
  return tokens(nome)
    .filter((token) => !SUFIXO_JURIDICO.has(token))
    .join(' ');
}

/** Igual ou contido é a mesma razão. Token é um nome distintivo em comum (ex.: Mateus). */
export function relacaoNomeFornecedor(
  nota: string | null | undefined,
  pedido: string | null | undefined,
): 'igual' | 'contem' | 'token' | null {
  const daNota = chaveNomeFornecedor(nota);
  const doPedido = chaveNomeFornecedor(pedido);
  if (!daNota || !doPedido) return null;
  if (daNota === doPedido) return 'igual';
  const menor = daNota.length <= doPedido.length ? daNota : doPedido;
  const maior = daNota.length <= doPedido.length ? doPedido : daNota;
  if (menor.length >= 8 && maior.includes(menor)) return 'contem';
  const tokensNota = new Set(daNota.split(' '));
  for (const token of doPedido.split(' ')) {
    if (token.length >= 6 && !GENERICO_NOME.has(token) && tokensNota.has(token)) return 'token';
  }
  return null;
}

/** Status do item no Nomus. Liberação gravada vale mais do que o código 3, que permanece depois de liberar. */
export function statusItemPedidoSugestao(codigo: number, liberado: unknown): StatusPedidoSugestao | null {
  const jaLiberado = liberado === true || liberado === 1 || liberado === '1';
  if (codigo === 1) return 'atendido_totalmente';
  if (codigo === 4) return 'atendido_parcialmente';
  if (codigo === 5) return 'atendido_com_corte';
  if (codigo === 6) return 'cancelado';
  if (codigo === 2 || jaLiberado) return 'liberado';
  if (codigo === 3) return 'aguardando_liberacao';
  return null;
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

/** Mesmo produto com especificação em comum, mesmo quando a marca, a unidade e o preço diferem. */
function especificacaoEmComum(a: string, b: string): boolean {
  const outro = new Set(tokens(b));
  const comuns = tokens(a).filter((token) => outro.has(token));
  const espec = comuns.some((token) => token.length >= 3 && /\d/.test(token));
  const nome = comuns.some((token) => token.length >= 4 && !/\d/.test(token));
  return espec && nome;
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
  peloSaldo: boolean;
  qtdeSaldo: number | null;
  fator: number | null;
};

function quantidadeVinculada(item: ItemPedidoBusca): number {
  const vinculada = Number(item.qtdeVinculada);
  if (Number.isFinite(vinculada) && vinculada > 0) return vinculada;
  const atendida = Number(item.qtdeAtendida);
  return Number.isFinite(atendida) && atendida > 0 ? atendida : 0;
}

function dentroDoLimiarPeso(pedida: number, vinculada: number): boolean {
  if (!(pedida > 0) || !(vinculada > 0)) return false;
  return (Math.abs(vinculada - pedida) / pedida) * 100 <= LIMIAR_QTDE_PESO_PCT;
}

/** Item já coberto pelo vínculo: saldo zerado, ou peso dentro do limiar de 20%. */
export function itemAtendidoPorVinculo(item: ItemPedidoBusca): boolean {
  const vinculada = quantidadeVinculada(item);
  if (!(vinculada > 0.001)) return false;
  if (vinculada + 0.001 >= item.quantidade) return true;
  return unidadeEhPeso(item.unidade) && dentroDoLimiarPeso(item.quantidade, vinculada);
}

/**
 * Pedido já atendido por completo pelas pré-entradas e NFs vinculadas.
 * No peso, vale também quando todos os itens já têm vínculo e o total ligado fecha no limiar de 20%.
 */
export function pedidoAtendidoPorVinculoCompleto(pedido: Pick<PedidoBusca, 'itens'>): boolean {
  const itens = pedido.itens.filter((item) => item.status !== 'cancelado');
  if (itens.length === 0) return false;
  if (!itens.every((item) => quantidadeVinculada(item) > 0.001)) return false;
  if (itens.every((item) => itemAtendidoPorVinculo(item))) return true;
  if (!itens.every((item) => unidadeEhPeso(item.unidade))) return false;
  const pedida = itens.reduce((soma, item) => soma + item.quantidade, 0);
  const vinculada = itens.reduce((soma, item) => soma + quantidadeVinculada(item), 0);
  return dentroDoLimiarPeso(pedida, vinculada);
}

export function itemPedidoFinalizado(item: Pick<ItemPedidoBusca, 'status'>): boolean {
  return item.status === 'atendido_totalmente' || item.status === 'atendido_com_corte' || item.status === 'cancelado';
}

/** Pedido sem item em aberto: atendido totalmente, atendido com corte ou cancelado. */
export function pedidoFinalizado(pedido: Pick<PedidoBusca, 'itens'>): boolean {
  const itens = pedido.itens.filter((item) => item.status !== 'cancelado');
  return itens.length === 0 || itens.every((item) => itemPedidoFinalizado(item));
}

/** Tira o pedido finalizado, o já atendido por completo e o item que o vínculo já cobriu. */
export function pedidoAbertoParaSugestao<T extends PedidoBusca>(pedido: T): T | null {
  if (pedidoFinalizado(pedido) || pedidoAtendidoPorVinculoCompleto(pedido)) return null;
  const itens = pedido.itens.filter((item) => !itemPedidoFinalizado(item) && !itemAtendidoPorVinculo(item));
  if (itens.length === 0) return null;
  return { ...pedido, itens };
}

/** Saldo ainda em aberto. Nulo quando nada foi recebido: aí o saldo é a própria quantidade pedida. */
function saldoAReceber(pedido: ItemPedidoBusca): number | null {
  const atendida = Math.max(
    Number.isFinite(pedido.qtdeAtendida) ? Number(pedido.qtdeAtendida) : 0,
    Number.isFinite(pedido.qtdeVinculada) ? Number(pedido.qtdeVinculada) : 0,
  );
  if (!(atendida > 0)) return null;
  const saldo = pedido.quantidade - atendida;
  if (!(saldo > 0.001) || saldo >= pedido.quantidade - 0.001) return null;
  return Math.round(saldo * 1000) / 1000;
}

function codigoConfere(nota: ItemNotaBusca, pedido: ItemPedidoBusca): boolean {
  const codigoNota = codigoChave(nota.codigo);
  const descricaoNota = codigoChave(nota.descricao);
  return pedido.codigosFornecedor.some((item) => {
    const codigo = codigoChave(item);
    if (codigo.length < 3) return false;
    if (codigoNota.length >= 3 && (codigo === codigoNota || (codigoNota.length >= 4 && codigo.includes(codigoNota)))) {
      return true;
    }
    return codigo.length >= 4 && descricaoNota.includes(codigo);
  });
}

const FATORES_EMBALAGEM = [10, 12, 100, 1000];

/** Fator para ler o pedido na unidade da nota. Nulo quando as quantidades já estão na mesma base. */
export function fatorUnidadeComercial(
  qtdeNota: number,
  qtdePedido: number,
  unitarioNota: number,
  unitarioPedido: number,
): number | null {
  if (!(qtdeNota > 0) || !(qtdePedido > 0) || !(unitarioNota > 0) || !(unitarioPedido > 0)) return null;
  const razaoQtde = qtdePedido / qtdeNota;
  const razaoPreco = unitarioNota / unitarioPedido;
  for (const alvo of FATORES_EMBALAGEM) {
    for (const fator of [alvo, 1 / alvo]) {
      const qtdePerto = Math.abs(razaoQtde - fator) / fator <= 0.02;
      const precoPerto = Math.abs(razaoPreco - fator) / fator <= 0.15;
      if (qtdePerto && precoPerto) return fator;
    }
  }
  return null;
}

function avaliar(nota: ItemNotaBusca, pedido: ItemPedidoBusca): Avaliacao | null {
  const codigo = codigoConfere(nota, pedido);
  const desc = semelhante(nota.descricao, pedido.descricao);
  const fatorPedido = fatorUnidadeComercial(nota.quantidade, pedido.quantidade, nota.valorUnitario, pedido.valorUnitario);
  const casaPedido = fatorPedido != null || quaseIgual(nota.quantidade, pedido.quantidade, 0.02);
  const saldo = saldoAReceber(pedido);
  const fatorSaldo =
    saldo == null ? null : fatorUnidadeComercial(nota.quantidade, saldo, nota.valorUnitario, pedido.valorUnitario);
  const peloSaldo = saldo != null && (fatorSaldo != null || quaseIgual(nota.quantidade, saldo, 0.02));
  const quantidadeIgual = casaPedido || peloSaldo;
  const valorPedidoIgual = quaseIgual(nota.valorTotal, pedido.valorTotal, 0.05);
  const valorDoSaldo = saldo == null ? null : saldo * pedido.valorUnitario;
  const valorSaldoIgual = valorDoSaldo != null && quaseIgual(nota.valorTotal, valorDoSaldo, 0.05);
  const valorIgual = valorPedidoIgual || (peloSaldo && valorSaldoIgual);
  const unitarioIgual = quaseIgual(nota.valorUnitario, pedido.valorUnitario, 0.02);
  const descricaoUtil = desc.igual || desc.contida || desc.compartilhados >= 2;
  const especificacao = especificacaoEmComum(nota.descricao, pedido.descricao);
  if (!codigo && !descricaoUtil && !especificacao) return null;
  if (
    !codigo &&
    !desc.igual &&
    !desc.contida &&
    !especificacao &&
    !(quantidadeIgual || valorIgual || (unitarioIgual && desc.compartilhados >= 3))
  ) {
    return null;
  }
  let pontos = 0;
  if (codigo) pontos += 80;
  if (desc.igual) pontos += 70;
  else if (desc.contida) pontos += 50;
  else if (desc.compartilhados >= 2) pontos += 20 + desc.jaccard * 20;
  if (casaPedido) pontos += 15;
  if (peloSaldo) pontos += 40;
  if (especificacao) pontos += 45;
  if (valorPedidoIgual || (peloSaldo && valorSaldoIgual)) pontos += 15;
  const identidade = codigo || desc.igual || desc.contida;
  return {
    igual: identidade && casaPedido && valorPedidoIgual,
    pontos,
    quantidadeIgual,
    valorIgual,
    codigo,
    descricao: desc.igual || desc.contida || desc.compartilhados >= 2 || especificacao,
    peloSaldo,
    qtdeSaldo: peloSaldo ? saldo : null,
    fator: (casaPedido ? fatorPedido : fatorSaldo) ?? null,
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
  casasSaldo: number;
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

function fechaCabecalho(nota: NotaBusca, pedido: PedidoBusca, fracao = FRACAO_VALOR_DUVIDA): boolean {
  if (nota.valor == null || pedido.valorTotal == null) return false;
  return fracaoDiferenca(nota.valor, pedido.valorTotal) <= fracao;
}

function unitariosFecham(itens: ItemComparado[]): boolean {
  return (
    itens.length > 0 &&
    itens.every((item) => item.unitarioPedido != null && quaseIgual(item.unitarioNota, item.unitarioPedido, 0.02))
  );
}

function motivosDeDuvida(
  nota: NotaBusca,
  pedido: PedidoBusca,
  qualidade: 'igual' | 'parecido',
  itens: ItemComparado[],
): Array<'valor' | 'data'> {
  if (qualidade !== 'parecido') return [];
  const motivos: Array<'valor' | 'data'> = [];
  const entregaParcial = itens.length === nota.itens.length && unitariosFecham(itens);
  if (!fechaCabecalho(nota, pedido) && !entregaParcial) {
    const totalNota = itens.reduce((soma, item) => soma + item.totalNota, 0);
    const totalPedido = itens.reduce((soma, item) => soma + (item.totalPedido ?? 0), 0);
    if (fracaoDiferenca(totalNota, totalPedido) > FRACAO_VALOR_DUVIDA) motivos.push('valor');
  }
  const dias = diasEntre(pedido.dataEmissao, nota.dataEmissao);
  if (dias != null && dias > DIAS_DATA_DUVIDA) motivos.push('data');
  return motivos;
}

function passaGuardaFornecedor(
  nota: NotaBusca,
  pedido: PedidoBusca,
  pares: Array<{ avaliacao: Avaliacao }>,
): boolean {
  if (pedido.vinculoFornecedor === 'nome') {
    const comQtde = pares.filter((par) => par.avaliacao.quantidadeIgual).length;
    const fecha = fechaCabecalho(nota, pedido, 0.1);
    const cobreTudo = pares.length === nota.itens.length && comQtde >= 1;
    return comQtde >= 2 || (comQtde >= 1 && fecha) || cobreTudo;
  }
  if (pedido.vinculoFornecedor === 'nome_total') {
    return pares.length >= 2 || pares.some((par) => par.avaliacao.codigo);
  }
  return true;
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
  if (!passaGuardaFornecedor(nota, pedido, pares)) return null;
  const pontos = pares.reduce((soma, par) => soma + par.avaliacao.pontos, 0);
  const igual = pares.length === nota.itens.length && pares.every((par) => par.avaliacao.igual);
  const sinais = new Set<SinalBusca>();
  const vinculo = pedido.vinculoFornecedor ?? (pedido.mesmoFornecedor ? 'cnpj' : undefined);
  if (vinculo === 'cnpj') sinais.add('cnpj');
  if (vinculo === 'nome' || vinculo === 'nome_total') sinais.add('nome');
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
    unidadePedido: par.pedido.unidade ?? null,
    qtdePedido: par.pedido.quantidade,
    unitarioPedido: par.pedido.valorUnitario,
    totalPedido: par.pedido.valorTotal,
    fatorUnidade: par.avaliacao.fator,
    quantidadeIgual: par.avaliacao.quantidadeIgual,
    valorIgual: par.avaliacao.valorIgual,
    peloSaldo: par.avaliacao.peloSaldo,
    qtdeSaldo: par.avaliacao.qtdeSaldo,
    qtdeAtendida: par.pedido.qtdeAtendida ?? null,
  }));
  const qualidade = igual ? 'igual' : 'parecido';
  const motivosDuvida = motivosDeDuvida(nota, pedido, qualidade, itens);
  return {
    pedido,
    qualidade,
    confianca: motivosDuvida.length > 0 ? 'duvida' : 'firme',
    motivosDuvida,
    pontos,
    sinais: (['cnpj', 'nome', 'codigo', 'descricao'] as const).filter((sinal) => sinais.has(sinal)),
    status: statusConjunto(statuses),
    aguardandoLiberacao: statuses.includes('aguardando_liberacao'),
    liberadoIgual: igual && statuses.every((status) => status === 'liberado'),
    casasSaldo: pares.filter((par) => par.avaliacao.peloSaldo).length,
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

function valorDoPedido(pedido: PedidoBusca): number | null {
  if (pedido.valorTotal != null && Number.isFinite(pedido.valorTotal)) return pedido.valorTotal;
  if (pedido.itens.length === 0) return null;
  return pedido.itens.reduce((soma, item) => soma + item.valorTotal, 0);
}

function montar(
  avaliado: Avaliado,
  papel: SugestaoVinculo['papel'],
  desempate: boolean,
  criterioDesempate: SugestaoVinculo['criterioDesempate'] = null,
): SugestaoVinculo {
  return {
    idPedido: avaliado.pedido.idPedido,
    nome: avaliado.pedido.nome,
    dataEmissao: avaliado.pedido.dataEmissao,
    nomeFornecedor: avaliado.pedido.nomeFornecedor,
    comprador: avaliado.pedido.comprador,
    cnpj: avaliado.pedido.cnpj,
    valor: valorDoPedido(avaliado.pedido),
    qualidade: avaliado.qualidade,
    confianca: avaliado.confianca,
    motivosDuvida: avaliado.motivosDuvida,
    status: avaliado.status,
    aguardandoLiberacao: avaliado.aguardandoLiberacao,
    papel,
    desempate,
    criterioDesempate,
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
    unidadePedido: null,
    qtdePedido: null,
    unitarioPedido: null,
    totalPedido: null,
    fatorUnidade: null,
    quantidadeIgual: true,
    valorIgual: true,
    peloSaldo: false,
    qtdeSaldo: null,
    qtdeAtendida: null,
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
    unidadePedido: pedido.unidade ?? null,
    qtdePedido: pedido.quantidade,
    unitarioPedido: pedido.valorUnitario,
    totalPedido: pedido.valorTotal,
    fatorUnidade: null,
    quantidadeIgual: true,
    valorIgual: true,
    peloSaldo: false,
    qtdeSaldo: null,
    qtdeAtendida: pedido.qtdeAtendida ?? null,
  };
}

/** O número escrito na nota vale mesmo quando a descrição e o código não aproximam o item. */
export function sugestaoDePedidoMencionado(nota: NotaBusca, pedido: PedidoBusca): SugestaoVinculo {
  const avaliado = avaliarPedido(nota, pedido);
  if (avaliado) {
    const sinais = (['mencionado', 'cnpj', 'nome', 'codigo', 'descricao'] as const).filter(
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
    valor: valorDoPedido(pedido),
    qualidade: 'parecido',
    confianca: 'firme',
    motivosDuvida: [],
    status: statuses.length > 0 ? statusConjunto(statuses) : 'liberado',
    aguardandoLiberacao: statuses.includes('aguardando_liberacao'),
    papel: 'sugerido',
    desempate: false,
    mencionado: true,
    sinais:
      pedido.vinculoFornecedor === 'nome' || pedido.vinculoFornecedor === 'nome_total'
        ? ['mencionado', 'nome']
        : pedido.mesmoFornecedor
          ? ['mencionado', 'cnpj']
          : ['mencionado'],
    itens,
  };
}

function chaveCobertura(item: ItemComparado): string {
  return [item.codigoNota ?? '', item.descricaoNota, item.qtdeNota, item.totalNota].join('|');
}

function chavesCobertura(avaliado: Avaliado): string[] {
  return avaliado.itens.map(chaveCobertura);
}

function mesmoConjunto(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const outro = new Set(b);
  return a.every((chave) => outro.has(chave));
}

function porData(nota: NotaBusca, a: Avaliado, b: Avaliado): number {
  const da = distanciaEmissao(a.pedido.dataEmissao, nota.dataEmissao);
  const db = distanciaEmissao(b.pedido.dataEmissao, nota.dataEmissao);
  return da[0] - db[0] || da[1] - db[1] || b.pedido.idPedido - a.pedido.idPedido;
}

function porForca(a: Avaliado, b: Avaliado): number {
  if (a.qualidade !== b.qualidade) return a.qualidade === 'igual' ? -1 : 1;
  if (a.liberadoIgual !== b.liberadoIgual) return a.liberadoIgual ? -1 : 1;
  if (a.casasSaldo !== b.casasSaldo) return b.casasSaldo - a.casasSaldo;
  return b.pontos - a.pontos || b.pedido.idPedido - a.pedido.idPedido;
}

export function sugerirVinculos(nota: NotaBusca, pedidos: PedidoBusca[]): SugestaoVinculo[] {
  const restantes = pedidos
    .map((pedido) => pedidoAbertoParaSugestao(pedido))
    .filter((pedido): pedido is PedidoBusca => pedido != null)
    .map((pedido) => avaliarPedido(nota, pedido))
    .filter((item): item is Avaliado => item != null)
    .filter((item) => item.qualidade === 'igual' || item.pontos >= 35);
  const cobertos = new Set<string>();
  const saida: Array<{
    avaliado: Avaliado;
    papel: SugestaoVinculo['papel'];
    desempate: boolean;
    criterio: SugestaoVinculo['criterioDesempate'];
  }> = [];

  while (restantes.length > 0 && saida.length < 6) {
    const vivos = restantes.filter((item) => chavesCobertura(item).some((chave) => !cobertos.has(chave)));
    if (vivos.length === 0) break;
    vivos.sort(porForca);
    let escolhido = vivos[0]!;
    const rivais = vivos.filter(
      (item) => item !== escolhido && mesmoConjunto(chavesCobertura(item), chavesCobertura(escolhido)),
    );
    let extras: Avaliado[] = [];
    let desempate = false;
    let criterio: SugestaoVinculo['criterioDesempate'] = null;
    if (escolhido.liberadoIgual) {
      const grupo = [escolhido, ...rivais.filter((item) => item.liberadoIgual)].sort((a, b) => porData(nota, a, b));
      escolhido = grupo[0]!;
      desempate = grupo.length > 1;
      if (desempate) criterio = 'emissao';
      extras = grupo.slice(1, 3);
    } else if (escolhido.qualidade === 'igual') {
      const outro = rivais.find((item) => item.qualidade === 'igual');
      if (outro) extras = [outro];
    }
    if (!desempate && escolhido.casasSaldo > 0) {
      const chavesEscolhido = new Set(chavesCobertura(escolhido));
      const rivalPior = vivos.some(
        (item) =>
          item !== escolhido &&
          item.casasSaldo < escolhido.casasSaldo &&
          chavesCobertura(item).some((chave) => chavesEscolhido.has(chave)),
      );
      if (rivalPior) {
        desempate = true;
        criterio = 'saldo';
      }
    }
    saida.push({ avaliado: escolhido, papel: 'sugerido', desempate, criterio });
    for (const extra of extras) saida.push({ avaliado: extra, papel: 'tambem_igual', desempate: false, criterio: null });
    const usados = new Set([escolhido, ...extras]);
    for (let i = restantes.length - 1; i >= 0; i -= 1) {
      if (usados.has(restantes[i]!)) restantes.splice(i, 1);
    }
    for (const chave of chavesCobertura(escolhido)) cobertos.add(chave);
  }

  return saida.map((item) => montar(item.avaliado, item.papel, item.desempate, item.criterio));
}

function chavesDaSugestao(item: SugestaoVinculo): string[] {
  return item.itens
    .filter((linha) => linha.descricaoNota && linha.descricaoPedido)
    .map((linha) => [linha.codigoNota ?? '', linha.descricaoNota, linha.qtdeNota, linha.totalNota].join('|'));
}

/** O pedido citado na nota entra na frente. Pedido que não cobre item novo fica de fora. */
export function juntarSugestoes(citados: SugestaoVinculo[], busca: SugestaoVinculo[]): SugestaoVinculo[] {
  const porBusca = new Map(busca.map((item) => [item.idPedido, item]));
  const citadosAjustados = citados.map((citado) => {
    const daBusca = porBusca.get(citado.idPedido);
    if (!daBusca?.desempate) return citado;
    return {
      ...citado,
      desempate: true,
      criterioDesempate: daBusca.criterioDesempate ?? citado.criterioDesempate ?? null,
    };
  });
  const idsCitados = new Set(citadosAjustados.map((item) => item.idPedido));
  const fila = [...citadosAjustados, ...busca.filter((item) => !idsCitados.has(item.idPedido))];
  const cobertos = new Set<string>();
  const saida: SugestaoVinculo[] = [];
  for (let indice = 0; indice < fila.length; indice += 1) {
    const item = fila[indice]!;
    const chaves = chavesDaSugestao(item);
    if (chaves.length > 0 && chaves.every((chave) => cobertos.has(chave))) continue;
    const encobreOutro = fila.slice(indice + 1).some((outro) => {
      const doOutro = chavesDaSugestao(outro);
      return doOutro.length > 0 && doOutro.every((chave) => chaves.includes(chave));
    });
    const peloSaldo = item.itens.some((linha) => linha.peloSaldo);
    if (encobreOutro && peloSaldo && item.criterioDesempate !== 'emissao') {
      saida.push({ ...item, desempate: true, criterioDesempate: 'saldo' });
    } else {
      saida.push(item);
    }
    for (const chave of chaves) cobertos.add(chave);
  }
  return saida;
}
