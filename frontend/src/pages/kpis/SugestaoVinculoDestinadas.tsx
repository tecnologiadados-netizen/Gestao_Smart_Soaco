import { useMemo } from 'react';
import type {
  GradeSugestaoVinculo,
  ItemComparadoSugestao,
  ItemNotaSugestao,
  LinhaSugestaoVinculo,
  SinalBuscaPedido,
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

const SINAL_LABEL: Record<SinalBuscaPedido, string> = {
  cnpj: 'CNPJ do fornecedor',
  codigo: 'Código no fornecedor',
  descricao: 'Descrição do produto',
  mencionado: 'Mencionado na nota',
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
    linha.sugestoes.length === 0 ? 'Sem sugestão' : '',
    ...linha.sugestoes.flatMap((sugestao) => [
      sugestao.nome,
      sugestao.confianca === 'duvida' ? 'Em dúvida' : '',
      sugestao.comprador,
      sugestao.nomeFornecedor,
      sugestao.cnpj,
      STATUS_LABEL[sugestao.status],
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

function LinhaItem({ item, lado }: { item: ItemComparadoSugestao; lado: 'nota' | 'pedido' }) {
  const descricao = lado === 'nota' ? item.descricaoNota : item.descricaoPedido;
  const codigo = lado === 'nota' ? item.codigoNota : item.codigoPedido;
  const qtde = lado === 'nota' ? fmtQtde(item.qtdeNota, item.unidadeNota) : fmtQtde(item.qtdePedido);
  const unitario = lado === 'nota' ? item.unitarioNota : item.unitarioPedido;
  const total = lado === 'nota' ? item.totalNota : item.totalPedido;
  const qtdeDestoa = lado === 'pedido' && !item.quantidadeIgual;
  const valorDestoa = lado === 'pedido' && !item.valorIgual;
  if (lado === 'nota' && !descricao && !codigo) return null;
  if (lado === 'pedido' && !descricao && !codigo) return null;
  return (
    <div className="border-t border-slate-200 py-2 text-sm dark:border-white/10">
      <p className="font-medium text-slate-900 dark:text-slate-100">{descricao || '—'}</p>
      {codigo ? <p className="text-xs text-slate-500">Código {codigo}</p> : null}
      <p className="mt-1 flex flex-wrap gap-x-3 text-xs tabular-nums text-slate-600 dark:text-slate-300">
        <span className={qtdeDestoa ? 'font-semibold text-amber-700 dark:text-amber-200' : ''}>Qtde {qtde}</span>
        <span>Unit. {fmtValor(unitario)}</span>
        <span className={valorDestoa ? 'font-semibold text-amber-700 dark:text-amber-200' : ''}>Total {fmtValor(total)}</span>
      </p>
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

function CartaoPedido({ sugestao, valorNota }: { sugestao: SugestaoVinculoPedido; valorNota: number | null }) {
  const duvida = emDuvida(sugestao);
  const total = valorPedido(sugestao);
  return (
    <section
      className={`rounded-xl border px-4 py-3 ${
        sugestao.mencionado ? 'border-sky-500 bg-sky-500/10' : duvida ? 'border-orange-500 bg-orange-500/15' : tomStatus(sugestao.status)
      }`}
    >
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
        {duvida ? 'Pedido parecido' : 'Pedido de compra'}
      </p>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <h4 className={`text-base font-semibold ${duvida ? 'text-orange-950 dark:text-orange-50' : 'text-slate-900 dark:text-white'}`}>
          {sugestao.nome}
        </h4>
        <span className="rounded-full bg-slate-900/10 px-2 py-0.5 text-[11px] font-semibold dark:bg-white/10">
          {STATUS_LABEL[sugestao.status]}
        </span>
        {sugestao.mencionado ? (
          <span className="rounded-full bg-sky-600/20 px-2 py-0.5 text-[11px] font-semibold text-sky-950 dark:text-sky-100">
            Mencionado na nota
          </span>
        ) : duvida ? (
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
      {sugestao.mencionado ? (
        <p className="mt-2 rounded-lg border border-sky-600/40 bg-sky-500/15 px-3 py-2 text-sm text-sky-950 dark:text-sky-50">
          O fornecedor escreveu este pedido na nota. A sugestão usa esse número.
        </p>
      ) : null}
      {duvida ? (
        <p className="mt-2 rounded-lg border border-orange-600/50 bg-orange-500/20 px-3 py-2 text-sm text-orange-950 dark:text-orange-50">
          {textoDuvida(sugestao.motivosDuvida ?? [], !totaisDestoam(valorNota, total))}
        </p>
      ) : null}
      {sugestao.aguardandoLiberacao ? (
        <p className="mt-2 rounded-lg border border-amber-600/40 bg-amber-500/15 px-3 py-2 text-sm text-amber-900 dark:text-amber-100">
          Este pedido está aguardando liberação. A sugestão aponta que ele se refere a esta nota, e o vínculo espera o
          Compras liberar.
        </p>
      ) : null}
      {sugestao.desempate ? (
        <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
          Havia mais de um pedido liberado igual. Este ficou sugerido porque a emissão está mais próxima da emissão da
          nota.
        </p>
      ) : null}
      <p className="mt-2 text-sm text-slate-700 dark:text-slate-200">
        <span className="text-slate-500">Comprador · </span>
        {sugestao.comprador || 'Sem comprador'}
      </p>
      <p className="mt-2 flex flex-wrap gap-1">
        {sugestao.sinais
          .filter((sinal) => sinal !== 'mencionado')
          .map((sinal) => (
          <span
            key={sinal}
            className="rounded-full bg-slate-900/10 px-2 py-0.5 text-[11px] font-medium dark:bg-white/10"
          >
            {SINAL_LABEL[sinal]}
          </span>
        ))}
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
            qtdePedido: null,
            unitarioPedido: null,
            totalPedido: null,
            quantidadeIgual: true,
            valorIgual: true,
          }}
          lado="nota"
        />
      ))}
    </>
  );
}

function Comparacao({ linha, sugestao }: { linha: LinhaSugestaoVinculo; sugestao: SugestaoVinculoPedido | null }) {
  return (
    <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
      {sugestao ? (
        <section className="rounded-xl border border-sky-500 bg-sky-500/10 px-4 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Nota fiscal</p>
          <h4 className="mt-1 text-base font-semibold text-slate-900 dark:text-white">
            {linha.numero}
            {linha.serie ? <span className="ml-2 text-sm font-normal text-slate-500">Série {linha.serie}</span> : null}
          </h4>
          <p className="mt-2 text-sm text-slate-700 dark:text-slate-200">{linha.nomeFornecedor || '—'}</p>
          <MetaDocumento cnpj={linha.cnpj} dataEmissao={linha.dataEmissao} valor={linha.valor} />
          {sugestao.itens.map((item, indice) => (
            <LinhaItem key={`${item.codigoNota ?? item.descricaoNota}-${indice}`} item={item} lado="nota" />
          ))}
        </section>
      ) : (
        <section className="rounded-xl border border-sky-500 bg-sky-500/10 px-4 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Nota fiscal</p>
          <h4 className="mt-1 text-base font-semibold text-slate-900 dark:text-white">
            {linha.numero}
            {linha.serie ? <span className="ml-2 text-sm font-normal text-slate-500">Série {linha.serie}</span> : null}
          </h4>
          <p className="mt-2 text-sm text-slate-700 dark:text-slate-200">{linha.nomeFornecedor || '—'}</p>
          <MetaDocumento cnpj={linha.cnpj} dataEmissao={linha.dataEmissao} valor={linha.valor} />
          <ItensNota itens={linha.itens ?? []} />
        </section>
      )}
      <div
        className={`hidden items-center justify-center text-2xl lg:flex ${
          sugestao?.confianca === 'duvida' ? 'text-orange-500' : 'text-slate-400'
        }`}
        aria-hidden
      >
        {sugestao?.confianca === 'duvida' ? '≈' : '→'}
      </div>
      {sugestao ? (
        <CartaoPedido sugestao={sugestao} valorNota={linha.valor} />
      ) : (
        <section className="flex min-h-36 items-center justify-center rounded-xl border border-slate-400 bg-slate-500/10 px-4 py-8">
          <p className="text-base font-semibold text-slate-700 dark:text-slate-200">Sem sugestão</p>
        </section>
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
  const match = useMemo(() => criarMatcherTextoLivre(busca), [busca]);
  const linhas = useMemo(
    () => (dados?.linhas ?? []).filter((linha) => match(textoBusca(linha))),
    [dados, match],
  );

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
  if (linhas.length === 0) return <p className="py-10 text-center text-sm text-slate-500">Nenhuma nota com essa busca.</p>;

  const totalDestinadas = dados?.notasDestinadas ?? linhas.length;
  const semDocumento = dados?.notasSemDocumento ?? linhas.length;
  const comSugestao = dados?.notasComSugestao ?? linhas.filter((linha) => linha.sugestoes.length > 0).length;
  const semSugestao = Math.max(semDocumento - comSugestao, 0);

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600 dark:text-slate-300">
        <span className="text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">{totalDestinadas}</span>{' '}
        {totalDestinadas === 1 ? 'nota destinada' : 'notas destinadas'}
        {' · '}
        {semDocumento} sem documento
        {' · '}
        {comSugestao} com sugestão
        {' · '}
        {semSugestao} sem sugestão
        {busca.trim() ? ` · ${linhas.length} na busca` : ''}
      </p>
      {linhas.map((linha) => (
        <article
          key={linha.idDestinada}
          className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-[#161822]"
        >
          {linha.sugestoes.length === 0 ? (
            <Comparacao linha={linha} sugestao={null} />
          ) : (
            linha.sugestoes.map((sugestao) => (
              <div key={sugestao.idPedido} className="space-y-2">
                {sugestao.papel === 'tambem_igual' ? (
                  <p className="text-xs font-medium text-slate-500">Outro pedido liberado também confere com a nota</p>
                ) : null}
                <Comparacao linha={linha} sugestao={sugestao} />
              </div>
            ))
          )}
        </article>
      ))}
    </div>
  );
}
