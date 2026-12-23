import { useEffect, useMemo, useState } from 'react';
import type {
  GradeSugestaoVinculo,
  ItemComparadoSugestao,
  ItemNotaSugestao,
  LinhaSugestaoVinculo,
  StatusPedidoSugestao,
  SugestaoVinculoPedido,
} from '../../api/gestaoEntradas';
import { criarMatcherTextoLivre } from '../../utils/textoLivreBusca';

const STATUS_LABEL: Record<StatusPedidoSugestao, string> = {
  liberado: 'Liberado',
  aguardando_liberacao: 'Aguardando liberação',
  atendido_parcialmente: 'Atendido parcialmente',
  atendido_totalmente: 'Atendido totalmente',
  atendido_com_corte: 'Atendido com corte',
  cancelado: 'Cancelado',
};

function fmtDataBr(ymd: string | null): string {
  if (!ymd) return '—';
  const [y, m, d] = ymd.slice(0, 10).split('-');
  if (!y || !m || !d) return ymd;
  return `${d}/${m}/${y}`;
}

function fmtValor(valor: number | null | undefined): string {
  if (valor == null || !Number.isFinite(valor)) return '—';
  return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function fmtCnpj(cnpj: string | null): string {
  if (!cnpj || cnpj.length !== 14) return cnpj ?? '';
  return `${cnpj.slice(0, 2)}.${cnpj.slice(2, 5)}.${cnpj.slice(5, 8)}/${cnpj.slice(8, 12)}-${cnpj.slice(12)}`;
}

function fmtQtde(valor: number | null | undefined, unidade?: string | null): string {
  if (valor == null || !Number.isFinite(valor)) return '—';
  const texto = valor.toLocaleString('pt-BR', { maximumFractionDigits: 4 });
  return unidade ? `${texto} ${unidade}` : texto;
}

function textoBusca(linha: LinhaSugestaoVinculo): string {
  return [
    linha.numero,
    linha.serie,
    linha.nomeFornecedor,
    linha.cnpj,
    linha.conhecimentoDeclarado
      ? 'Conhecimento declarado Não é necessário criar documento de entrada'
      : linha.sugestoes.length === 0
        ? 'Sem sugestão'
        : '',
    ...linha.sugestoes.flatMap((sugestao) => [
      sugestao.nome,
      sugestao.confianca === 'duvida' ? 'Em dúvida' : '',
      sugestao.comprador,
      sugestao.nomeFornecedor,
      sugestao.cnpj,
      STATUS_LABEL[sugestao.status],
      ...observacoesPedido(sugestao, linha.valor).map((bloco) => bloco.texto),
      ...sugestao.itens.map((item) => item.descricaoNota),
    ]),
  ]
    .filter(Boolean)
    .join(' ');
}

function tomStatus(status: StatusPedidoSugestao): string {
  if (status === 'aguardando_liberacao') return 'border-amber-500 bg-amber-500/10';
  if (status === 'atendido_parcialmente' || status === 'atendido_com_corte') return 'border-violet-500 bg-violet-500/10';
  if (status === 'atendido_totalmente') return 'border-sky-500 bg-sky-500/10';
  if (status === 'cancelado') return 'border-rose-500 bg-rose-500/10';
  return 'border-emerald-500 bg-emerald-500/10';
}

function emDuvida(sugestao: SugestaoVinculoPedido): boolean {
  return sugestao.confianca === 'duvida';
}

const CORES_VINCULO = [
  {
    faixa: 'border-l-emerald-400',
    selo: 'bg-emerald-500/20 text-emerald-950 dark:text-emerald-100',
    card: 'ring-1 ring-emerald-400/70',
  },
  {
    faixa: 'border-l-sky-400',
    selo: 'bg-sky-500/20 text-sky-950 dark:text-sky-100',
    card: 'ring-1 ring-sky-400/70',
  },
  {
    faixa: 'border-l-violet-400',
    selo: 'bg-violet-500/20 text-violet-950 dark:text-violet-100',
    card: 'ring-1 ring-violet-400/70',
  },
  {
    faixa: 'border-l-amber-400',
    selo: 'bg-amber-500/20 text-amber-950 dark:text-amber-100',
    card: 'ring-1 ring-amber-400/70',
  },
];

function corVinculo(indice: number) {
  return CORES_VINCULO[indice % CORES_VINCULO.length]!;
}

type BlocoObservacao = { titulo: string; texto: string };

function motivoSugestao(sugestao: SugestaoVinculoPedido): string {
  const sinais = new Set(sugestao.sinais);
  if (sinais.has('mencionado')) return 'O fornecedor escreveu este pedido na nota.';
  const partes: string[] = [];
  if (sinais.has('cnpj')) partes.push('o CNPJ do fornecedor');
  if (sinais.has('nome')) partes.push('a razão social do fornecedor');
  if (sinais.has('codigo')) partes.push('o código do produto');
  if (sinais.has('descricao')) partes.push('a descrição do produto');
  if (partes.length === 0) return 'Os dados do pedido se aproximam desta nota.';
  if (partes.length === 1) return `A sugestão usa ${partes[0]}.`;
  const ultima = partes.pop();
  return `A sugestão usa ${partes.join(', ')} e ${ultima}.`;
}

function observacoesPedido(
  sugestao: SugestaoVinculoPedido,
  valorNota: number | null,
  coberturaParcial?: boolean,
): BlocoObservacao[] {
  const blocos: BlocoObservacao[] = [];
  if (sugestao.papel === 'tambem_igual') {
    blocos.push({
      titulo: 'Outro pedido',
      texto: 'Outro pedido liberado também confere com a nota. O sugerido é o de emissão mais próxima.',
    });
  }
  blocos.push({ titulo: 'Sugestão', texto: motivoSugestao(sugestao) });
  const peloSaldo = sugestao.itens.some((item) => item.peloSaldo);
  if (sugestao.desempate) {
    blocos.push({
      titulo: 'Desempate',
      texto:
        sugestao.criterioDesempate === 'saldo'
          ? 'Havia outro pedido parecido. Este ficou sugerido porque a quantidade da nota fecha com o saldo a receber.'
          : 'Havia mais de um pedido liberado igual. Este ficou sugerido porque a emissão está mais próxima da emissão da nota.',
    });
  } else if (peloSaldo) {
    blocos.push({
      titulo: 'Saldo a receber',
      texto: 'A quantidade da nota fecha com o saldo a receber deste pedido.',
    });
  }
  if (coberturaParcial) {
    blocos.push({
      titulo: 'Itens da nota',
      texto: 'Este pedido cobre parte dos itens da nota. Os demais podem estar em outro pedido ou ainda não ter pedido.',
    });
  }
  if (emDuvida(sugestao)) {
    blocos.push({
      titulo: 'Em dúvida',
      texto: textoDuvida(sugestao.motivosDuvida ?? [], !totaisDestoam(valorNota, valorPedido(sugestao))),
    });
  }
  if (sugestao.aguardandoLiberacao) {
    blocos.push({
      titulo: 'Liberação',
      texto:
        'Este pedido está aguardando liberação. A sugestão aponta que ele se refere a esta nota, e o vínculo espera o Compras liberar.',
    });
  }
  return blocos;
}

function textoDuvida(motivos: Array<'valor' | 'data'>, totaisIguais: boolean): string {
  const valor = motivos.includes('valor');
  const data = motivos.includes('data');
  if (valor && totaisIguais) {
    const item = data
      ? 'O valor total do pedido e o da nota estão iguais, mas o valor do item do pedido está diferente do item da nota e a data de emissão está distante.'
      : 'O valor total do pedido e o da nota estão iguais, mas o valor do item do pedido está diferente do item da nota.';
    return `O sistema está em dúvida. ${item} Isso não confirma que este é o pedido.`;
  }
  const porque =
    valor && data
      ? 'o valor total e a data de emissão estão distantes da nota'
      : valor
        ? 'o valor total está distante da nota'
        : data
          ? 'a data de emissão está distante da nota'
          : 'os dados não fecham com a nota';
  return `O sistema está em dúvida. O pedido é parecido, mas ${porque}. Isso não confirma que este é o pedido.`;
}

function chaveItemNota(item: {
  codigoNota?: string | null;
  descricaoNota?: string;
  codigo?: string | null;
  descricao?: string;
  qtdeNota?: number;
  quantidade?: number;
  totalNota?: number;
  valorTotal?: number;
}): string {
  const codigo = item.codigoNota ?? item.codigo ?? '';
  const descricao = item.descricaoNota ?? item.descricao ?? '';
  const qtde = item.qtdeNota ?? item.quantidade ?? 0;
  const total = item.totalNota ?? item.valorTotal ?? 0;
  return `${codigo}|${descricao}|${qtde}|${total}`;
}

function leituraItem(item: ItemComparadoSugestao, lado: 'nota' | 'pedido') {
  if (lado === 'nota') {
    return {
      qtde: item.qtdeNota,
      unidade: item.unidadeNota,
      unitario: item.unitarioNota,
      total: item.totalNota,
      original: null as string | null,
    };
  }
  if (item.peloSaldo && item.qtdeSaldo != null && item.unitarioPedido != null) {
    const fator = item.fatorUnidade;
    const converte = fator != null && fator !== 1;
    const qtdeSaldo = converte ? item.qtdeSaldo / fator : item.qtdeSaldo;
    const unidadeSaldo = converte ? item.unidadeNota : item.unidadePedido;
    return {
      qtde: qtdeSaldo,
      unidade: unidadeSaldo,
      unitario: converte ? item.unitarioPedido * fator : item.unitarioPedido,
      total: item.qtdeSaldo * item.unitarioPedido,
      original: `Saldo a receber de ${fmtQtde(qtdeSaldo, unidadeSaldo)} no PC`,
    };
  }
  const fator = item.fatorUnidade;
  if (fator != null && fator !== 1 && item.qtdePedido != null && item.unitarioPedido != null) {
    return {
      qtde: item.qtdePedido / fator,
      unidade: item.unidadeNota,
      unitario: item.unitarioPedido * fator,
      total: item.totalPedido,
      original: `No pedido: ${fmtQtde(item.qtdePedido, item.unidadePedido)} · ${fmtValor(item.unitarioPedido)}`,
    };
  }
  return {
    qtde: item.qtdePedido,
    unidade: item.unidadePedido,
    unitario: item.unitarioPedido,
    total: item.totalPedido,
    original: null as string | null,
  };
}

function LinhaItem({
  item,
  lado,
  destaque,
  vinculo,
}: {
  item: ItemComparadoSugestao;
  lado: 'nota' | 'pedido';
  destaque?: 'identifica' | 'sem';
  vinculo?: { nome: string; selo: string; faixa: string } | null;
}) {
  const descricao = lado === 'nota' ? item.descricaoNota : item.descricaoPedido;
  const codigo = lado === 'nota' ? item.codigoNota : item.codigoPedido;
  const leitura = leituraItem(item, lado);
  const qtdeDestoa = lado === 'pedido' && !item.quantidadeIgual;
  const unitarioDestoa =
    lado === 'pedido' &&
    leitura.unitario != null &&
    Number.isFinite(item.unitarioNota) &&
    Math.abs(leitura.unitario - item.unitarioNota) > 0.05;
  const valorDestoa = lado === 'pedido' && !item.valorIgual;
  if (lado === 'nota' && !descricao && !codigo) return null;
  if (lado === 'pedido' && !descricao && !codigo) return null;
  const destaqueValor = 'font-semibold text-amber-700 dark:text-amber-200';
  return (
    <div
      className={`border-t border-slate-200 py-2 text-sm dark:border-white/10 ${
        vinculo ? `border-l-2 pl-2 ${vinculo.faixa}` : destaque === 'sem' ? 'opacity-60' : ''
      }`}
    >
      {vinculo ? (
        <p className={`mb-1 inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${vinculo.selo}`}>{vinculo.nome}</p>
      ) : destaque === 'sem' ? (
        <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Ainda sem pedido</p>
      ) : null}
      <p className="font-medium text-slate-900 dark:text-slate-100">{descricao || '—'}</p>
      {codigo ? <p className="text-xs text-slate-500">Código {codigo}</p> : null}
      <p className="mt-1 grid grid-cols-3 gap-x-3 text-xs tabular-nums text-slate-600 dark:text-slate-300">
        <span className={qtdeDestoa ? destaqueValor : ''}>Qtde {fmtQtde(leitura.qtde, leitura.unidade)}</span>
        <span className={unitarioDestoa ? destaqueValor : ''}>Unit. {fmtValor(leitura.unitario)}</span>
        <span className={valorDestoa ? destaqueValor : ''}>Total {fmtValor(leitura.total)}</span>
      </p>
      {leitura.original ? <p className="mt-0.5 text-[11px] text-slate-500">{leitura.original}</p> : null}
    </div>
  );
}

function valorPedido(sugestao: SugestaoVinculoPedido): number | null {
  if (typeof sugestao.valor === 'number' && Number.isFinite(sugestao.valor)) return sugestao.valor;
  const totais = sugestao.itens
    .map((item) => item.totalPedido)
    .filter((valor): valor is number => valor != null && Number.isFinite(valor));
  if (totais.length === 0) return null;
  return totais.reduce((soma, valor) => soma + valor, 0);
}

function totaisDestoam(nota: number | null | undefined, pedido: number | null): boolean {
  if (nota == null || pedido == null || !Number.isFinite(nota) || !Number.isFinite(pedido)) return false;
  return Math.abs(nota - pedido) > 0.05;
}

function MetaDocumento({
  cnpj,
  dataEmissao,
  valor,
  destacarValor,
}: {
  cnpj: string | null;
  dataEmissao: string | null;
  valor: number | null | undefined;
  destacarValor?: boolean;
}) {
  return (
    <p className="text-xs text-slate-500">
      CNPJ {cnpj ? fmtCnpj(cnpj) : '—'}
      {' · '}
      Emissão {fmtDataBr(dataEmissao)}
      {' · '}
      <span
        className={
          destacarValor
            ? 'font-semibold text-amber-700 dark:text-amber-200'
            : 'font-semibold text-slate-800 dark:text-slate-100'
        }
      >
        {fmtValor(valor)}
      </span>
    </p>
  );
}

function MotivoAjuda({ blocos, rotulo }: { blocos: BlocoObservacao[]; rotulo: string }) {
  if (blocos.length === 0) return null;
  return (
    <span className="group relative inline-flex">
      <button
        type="button"
        className="flex h-5 w-5 items-center justify-center rounded-full border border-slate-400 text-[11px] font-semibold leading-none text-slate-600 hover:border-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white"
        aria-label={rotulo}
      >
        ?
      </button>
      <span className="absolute right-0 top-full z-30 hidden w-80 pt-1 group-hover:block group-focus-within:block">
        <span
          role="tooltip"
          className="block rounded-lg border border-slate-500 bg-slate-950 px-3 py-2 text-left text-xs leading-snug text-slate-100 shadow-xl"
        >
          {blocos.map((bloco, indice) => (
            <span
              key={bloco.titulo}
              className={`block ${indice > 0 ? 'mt-2 border-t border-white/10 pt-2' : ''}`}
            >
              <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-400">{bloco.titulo}</span>
              <span className="mt-0.5 block">{bloco.texto}</span>
            </span>
          ))}
        </span>
      </span>
    </span>
  );
}

function CartaoPedido({
  sugestao,
  valorNota,
  coberturaParcial,
  cor,
}: {
  sugestao: SugestaoVinculoPedido;
  valorNota: number | null;
  coberturaParcial?: boolean;
  cor?: { faixa: string; selo: string; card: string };
}) {
  const duvida = emDuvida(sugestao);
  const total = valorPedido(sugestao);
  const observacoes = observacoesPedido(sugestao, valorNota, coberturaParcial);
  return (
    <section
      className={`relative rounded-xl border px-4 py-3 hover:z-20 ${cor ? `border-l-4 ${cor.faixa} ${cor.card}` : ''} ${
        sugestao.mencionado ? 'border-sky-500 bg-sky-500/10' : duvida ? 'border-orange-500 bg-orange-500/15' : tomStatus(sugestao.status)
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          {duvida ? 'Pedido parecido' : 'Pedido de compra'}
        </p>
        <MotivoAjuda blocos={observacoes} rotulo="Observações do pedido" />
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <h4
          className={`text-base font-semibold ${
            cor
              ? `inline-flex rounded-full px-2 py-0.5 ${cor.selo}`
              : duvida
                ? 'text-orange-950 dark:text-orange-50'
                : 'text-slate-900 dark:text-white'
          }`}
        >
          {sugestao.nome}
        </h4>
        <span className="rounded-full bg-slate-900/10 px-2 py-0.5 text-[11px] font-semibold dark:bg-white/10">
          {STATUS_LABEL[sugestao.status]}
        </span>
        {duvida ? (
          <span className="rounded-full bg-orange-600/20 px-2 py-0.5 text-[11px] font-semibold text-orange-950 dark:text-orange-100">
            Em dúvida
          </span>
        ) : (
          <span className="rounded-full bg-slate-900/10 px-2 py-0.5 text-[11px] font-medium dark:bg-white/10">
            {sugestao.qualidade === 'igual' ? 'Igual à nota' : 'Parecido com a nota'}
          </span>
        )}
      </div>
      <p className="mt-2 text-sm text-slate-700 dark:text-slate-200">{sugestao.nomeFornecedor || '—'}</p>
      <MetaDocumento
        cnpj={sugestao.cnpj}
        dataEmissao={sugestao.dataEmissao}
        valor={total}
        destacarValor={totaisDestoam(valorNota, total)}
      />
      <p className="mt-2 text-sm text-slate-700 dark:text-slate-200">
        <span className="text-slate-500">Comprador · </span>
        {sugestao.comprador || 'Sem comprador'}
      </p>
      {sugestao.itens.map((item, indice) => (
        <LinhaItem key={`${item.codigoPedido ?? item.descricaoPedido}-${indice}`} item={item} lado="pedido" />
      ))}
    </section>
  );
}

function ItensNota({ itens }: { itens: ItemNotaSugestao[] }) {
  if (itens.length === 0) return <p className="mt-3 text-sm text-slate-500">A nota não trouxe itens no XML.</p>;
  return (
    <>
      {itens.map((item, indice) => (
        <LinhaItem
          key={`${item.codigo ?? item.descricao}-${indice}`}
          item={{
            descricaoNota: item.descricao,
            codigoNota: item.codigo,
            unidadeNota: item.unidade,
            qtdeNota: item.quantidade,
            unitarioNota: item.valorUnitario,
            totalNota: item.valorTotal,
            descricaoPedido: null,
            codigoPedido: null,
            unidadePedido: null,
            qtdePedido: null,
            unitarioPedido: null,
            totalPedido: null,
            fatorUnidade: null,
            quantidadeIgual: true,
            valorIgual: true,
          }}
          lado="nota"
        />
      ))}
    </>
  );
}

function itemNotaVazio(item: ItemNotaSugestao): ItemComparadoSugestao {
  return {
    descricaoNota: item.descricao,
    codigoNota: item.codigo,
    unidadeNota: item.unidade,
    qtdeNota: item.quantidade,
    unitarioNota: item.valorUnitario,
    totalNota: item.valorTotal,
    descricaoPedido: null,
    codigoPedido: null,
    unidadePedido: null,
    qtdePedido: null,
    unitarioPedido: null,
    totalPedido: null,
    fatorUnidade: null,
    quantidadeIgual: true,
    valorIgual: true,
  };
}

/** Cada item da nota aponta para o pedido que o cobre. Pedidos "também iguais" não roubam o selo do principal. */
function vinculosPorItem(itens: ItemNotaSugestao[], sugestoes: SugestaoVinculoPedido[]) {
  const filas = sugestoes
    .filter((sugestao) => sugestao.papel === 'sugerido')
    .map((sugestao, indice) => {
      const restante = new Map<string, number>();
      for (const item of sugestao.itens) {
        if (!item.descricaoNota) continue;
        const chave = chaveItemNota(item);
        restante.set(chave, (restante.get(chave) ?? 0) + 1);
      }
      return { sugestao, indice, restante };
    });
  return itens.map((item) => {
    const chave = chaveItemNota(item);
    for (const fila of filas) {
      const saldo = fila.restante.get(chave) ?? 0;
      if (saldo <= 0) continue;
      fila.restante.set(chave, saldo - 1);
      const cor = corVinculo(fila.indice);
      return { nome: fila.sugestao.nome, selo: cor.selo, faixa: cor.faixa };
    }
    return null;
  });
}

function observacoesNota(itens: ItemNotaSugestao[], sugestoes: SugestaoVinculoPedido[]): BlocoObservacao[] {
  if (itens.length <= 1 || sugestoes.length === 0) return [];
  const ligados = vinculosPorItem(itens, sugestoes).filter(Boolean).length;
  const varios = sugestoes.filter((sugestao) => sugestao.papel === 'sugerido').length > 1;
  const texto =
    ligados >= itens.length
      ? varios
        ? 'Cada item aponta para o pedido da mesma cor.'
        : 'Todos os itens desta nota identificam o pedido.'
      : varios
        ? 'A cor liga o item da nota ao pedido. Os sem cor ainda não têm pedido.'
        : 'Nem todos os itens desta nota estão no pedido. O que falta continua marcado como ainda sem pedido.';
  return [{ titulo: 'Itens', texto }];
}

function ItensNotaComparados({
  itens,
  sugestoes,
}: {
  itens: ItemNotaSugestao[];
  sugestoes: SugestaoVinculoPedido[];
}) {
  if (itens.length === 0) return <p className="mt-3 text-sm text-slate-500">A nota não trouxe itens no XML.</p>;
  const vinculos = vinculosPorItem(itens, sugestoes);
  const varios = sugestoes.filter((sugestao) => sugestao.papel === 'sugerido').length > 1;
  return (
    <>
      {itens.map((item, indice) => (
        <LinhaItem
          key={`${item.codigo ?? item.descricao}-${indice}`}
          item={itemNotaVazio(item)}
          lado="nota"
          destaque={vinculos[indice] ? 'identifica' : 'sem'}
          vinculo={varios ? vinculos[indice] : null}
        />
      ))}
    </>
  );
}

function Comparacao({ linha }: { linha: LinhaSugestaoVinculo }) {
  const conhecimento = linha.conhecimentoDeclarado === true;
  const sugestoes = conhecimento ? [] : linha.sugestoes;
  const principais = sugestoes.filter((sugestao) => sugestao.papel === 'sugerido');
  const alternativas = sugestoes.filter((sugestao) => sugestao.papel !== 'sugerido');
  const itensNota = linha.itens ?? [];
  const temDuvida = principais.some((sugestao) => sugestao.confianca === 'duvida');
  const semCobertura =
    principais.length > 0 && vinculosPorItem(itensNota, principais).some((vinculo) => vinculo == null);
  return (
    <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
      <section className="relative rounded-xl border border-sky-500 bg-sky-500/10 px-4 py-3 hover:z-20">
        <div className="flex items-start justify-between gap-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Nota fiscal</p>
          <MotivoAjuda blocos={observacoesNota(itensNota, principais)} rotulo="Observações da nota" />
        </div>
        <h4 className="mt-1 text-base font-semibold text-slate-900 dark:text-white">
          {linha.numero}
          {linha.serie ? <span className="ml-2 text-sm font-normal text-slate-500">Série {linha.serie}</span> : null}
        </h4>
        <p className="mt-2 text-sm text-slate-700 dark:text-slate-200">{linha.nomeFornecedor || '—'}</p>
        <MetaDocumento cnpj={linha.cnpj} dataEmissao={linha.dataEmissao} valor={linha.valor} />
        {principais.length === 0 ? (
          <ItensNota itens={itensNota} />
        ) : (
          <ItensNotaComparados itens={itensNota} sugestoes={principais} />
        )}
      </section>
      <div
        className={`hidden items-center justify-center text-2xl lg:flex ${temDuvida ? 'text-orange-500' : 'text-slate-400'}`}
        aria-hidden
      >
        {principais.length === 0 ? '→' : temDuvida ? '≈' : '→'}
      </div>
      {conhecimento ? (
        <section className="flex min-h-36 flex-col items-center justify-center rounded-xl border border-amber-500 bg-amber-500/10 px-4 py-8 text-center">
          <p className="text-base font-semibold text-amber-950 dark:text-amber-100">Conhecimento declarado</p>
          <p className="mt-2 max-w-sm text-sm text-slate-700 dark:text-slate-200">
            O conhecimento da operação foi declarado. Não é necessário criar documento de entrada.
          </p>
        </section>
      ) : principais.length === 0 && alternativas.length === 0 ? (
        <section className="flex min-h-36 items-center justify-center rounded-xl border border-slate-400 bg-slate-500/10 px-4 py-8">
          <p className="text-base font-semibold text-slate-700 dark:text-slate-200">Sem sugestão</p>
        </section>
      ) : (
        <div className="space-y-3">
          {principais.map((sugestao, indice) => (
            <CartaoPedido
              key={sugestao.idPedido}
              sugestao={sugestao}
              valorNota={linha.valor}
              coberturaParcial={semCobertura && principais.length === 1}
              cor={principais.length > 1 ? corVinculo(indice) : undefined}
            />
          ))}
          {alternativas.map((sugestao) => (
            <CartaoPedido key={sugestao.idPedido} sugestao={sugestao} valorNota={linha.valor} />
          ))}
        </div>
      )}
    </div>
  );
}

export default function SugestaoVinculoDestinadas({
  dados,
  busca,
  loading,
  erro,
}: {
  dados: GradeSugestaoVinculo | null;
  busca: string;
  loading: boolean;
  erro: string | null;
}) {
  const [filtro, setFiltro] = useState<'todos' | 'com' | 'sem' | 'conhecimento'>('todos');
  const periodo = `${dados?.dataInicio ?? ''}|${dados?.dataFim ?? ''}`;
  useEffect(() => {
    setFiltro('todos');
  }, [periodo]);

  const match = useMemo(() => criarMatcherTextoLivre(busca), [busca]);
  const linhasBusca = useMemo(
    () => (dados?.linhas ?? []).filter((linha) => match(textoBusca(linha))),
    [dados, match],
  );
  const linhas = useMemo(() => {
    if (filtro === 'com') {
      return linhasBusca.filter((linha) => !linha.conhecimentoDeclarado && linha.sugestoes.length > 0);
    }
    if (filtro === 'sem') {
      return linhasBusca.filter((linha) => !linha.conhecimentoDeclarado && linha.sugestoes.length === 0);
    }
    if (filtro === 'conhecimento') return linhasBusca.filter((linha) => linha.conhecimentoDeclarado);
    return linhasBusca;
  }, [linhasBusca, filtro]);

  if (loading) return <p className="py-10 text-center text-sm text-slate-500">Procurando pedidos parecidos com as notas…</p>;
  if (erro) {
    return (
      <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700" role="alert">
        {erro}
      </p>
    );
  }
  if (dados && dados.notasDestinadas === 0) {
    return <p className="py-10 text-center text-sm text-slate-500">Nenhuma nota destinada neste período.</p>;
  }

  const totalDestinadas = dados?.notasDestinadas ?? linhasBusca.length;
  const semDocumento = dados?.notasSemDocumento ?? linhasBusca.length;
  const comSugestao =
    dados?.notasComSugestao ??
    linhasBusca.filter((linha) => !linha.conhecimentoDeclarado && linha.sugestoes.length > 0).length;
  const conhecimentoDeclarado =
    dados?.notasConhecimentoDeclarado ?? linhasBusca.filter((linha) => linha.conhecimentoDeclarado).length;
  const semSugestao = Math.max(semDocumento - comSugestao - conhecimentoDeclarado, 0);
  const alternar = (proximo: 'com' | 'sem' | 'conhecimento') =>
    setFiltro((atual) => (atual === proximo ? 'todos' : proximo));

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600 dark:text-slate-300">
        <span className="text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">{totalDestinadas}</span>{' '}
        {totalDestinadas === 1 ? 'nota destinada' : 'notas destinadas'}
        {' · '}
        {semDocumento} sem documento
        {' · '}
        <button
          type="button"
          aria-pressed={filtro === 'com'}
          onClick={() => alternar('com')}
          className={`rounded-md px-1.5 py-0.5 font-medium ${
            filtro === 'com'
              ? 'bg-primary-600 text-white'
              : 'underline decoration-dotted underline-offset-2 hover:bg-slate-200 dark:hover:bg-white/10'
          }`}
        >
          {comSugestao} com sugestão
        </button>
        {' · '}
        <button
          type="button"
          aria-pressed={filtro === 'sem'}
          onClick={() => alternar('sem')}
          className={`rounded-md px-1.5 py-0.5 font-medium ${
            filtro === 'sem'
              ? 'bg-primary-600 text-white'
              : 'underline decoration-dotted underline-offset-2 hover:bg-slate-200 dark:hover:bg-white/10'
          }`}
        >
          {semSugestao} sem sugestão
        </button>
        {' · '}
        <button
          type="button"
          aria-pressed={filtro === 'conhecimento'}
          onClick={() => alternar('conhecimento')}
          className={`rounded-md px-1.5 py-0.5 font-medium ${
            filtro === 'conhecimento'
              ? 'bg-primary-600 text-white'
              : 'underline decoration-dotted underline-offset-2 hover:bg-slate-200 dark:hover:bg-white/10'
          }`}
        >
          {conhecimentoDeclarado} conhecimento declarado
        </button>
        {busca.trim() ? ` · ${linhasBusca.length} na busca` : ''}
      </p>
      {linhasBusca.length === 0 ? (
        <p className="py-10 text-center text-sm text-slate-500">Nenhuma nota com essa busca.</p>
      ) : linhas.length === 0 ? (
        <p className="py-10 text-center text-sm text-slate-500">
          {filtro === 'com'
            ? 'Nenhuma nota com sugestão nesta busca.'
            : filtro === 'conhecimento'
              ? 'Nenhuma nota com conhecimento declarado nesta busca.'
              : 'Nenhuma nota sem sugestão nesta busca.'}
        </p>
      ) : null}
      {linhas.map((linha) => (
        <article
          key={linha.idDestinada}
          className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-[#161822]"
        >
          <Comparacao linha={linha} />
        </article>
      ))}
    </div>
  );
}
