import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type {
  RecebimentoAvaliacaoFinal,
  RecebimentoInspecaoCriterio,
  RecebimentoInspecaoItem,
  RecebimentoProdutoConferente,
} from '../../api/recebimento';

const fmtQtde = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 4 });

function textoPedidos(produto: RecebimentoProdutoConferente): { pedido: string; qtde: string } {
  const lista = produto.pedidosCompra ?? [];
  if (lista.length === 0) return { pedido: 'Sem pedido vinculado', qtde: '—' };
  return {
    pedido: lista.map((item) => item.nome).join(', '),
    qtde: lista.map((item) => `${fmtQtde.format(item.qtde)}${item.unidade ? ` ${item.unidade}` : ''}`).join(', '),
  };
}

function Fato({ rotulo, valor, largo = false }: { rotulo: string; valor: string; largo?: boolean }) {
  return (
    <div className={largo ? 'sm:col-span-2' : undefined}>
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{rotulo}</dt>
      <dd className="mt-0.5 text-sm font-medium text-slate-900 dark:text-slate-100">{valor}</dd>
    </div>
  );
}

export function criterioInspecaoRespondido(criterio: RecebimentoInspecaoCriterio): boolean {
  if (criterio.modo === 'sim_nao') return criterio.conforme != null;
  return Boolean(criterio.valorEncontrado?.trim()) && criterio.conforme != null;
}

function dicaDoPonto(criterio: RecebimentoInspecaoCriterio): string | null {
  if (criterio.modo === 'sim_nao') return null;
  const texto = criterio.ajuda
    .replace(/^Informe o valor encontrado\.\s*/i, '')
    .replace(/^Ele precisa ser de\s*/i, '')
    .replace(/^Escolha o que você encontrou em .+?\.\s*/i, '')
    .trim();
  if (!texto) return null;
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function textoDias(dias: number | null): string {
  if (dias == null) return '—';
  if (dias === 0) return 'No mesmo dia';
  if (dias > 0) return `${dias} ${dias === 1 ? 'dia depois' : 'dias depois'}`;
  const antes = Math.abs(dias);
  return `${antes} ${antes === 1 ? 'dia antes' : 'dias antes'}`;
}

function resultadoCurto(criterio: RecebimentoInspecaoCriterio): string | null {
  if (criterio.prazo) {
    if (criterio.conforme == null) return null;
    return criterio.conforme ? 'Conforme' : 'Não conforme';
  }
  if (criterio.conforme == null) return null;
  if (criterio.modo === 'numero' || criterio.modo === 'texto') {
    const valor = criterio.valorEncontrado?.trim();
    return criterio.conforme
      ? valor
        ? `Dentro do esperado · ${valor}`
        : 'Dentro do esperado'
      : valor
        ? `Fora do esperado · ${valor}`
        : 'Fora do esperado';
  }
  return criterio.conforme ? 'Conforme' : 'Não conforme';
}

function CriterioCard({
  indice,
  criterio,
  salvando,
  onResponder,
}: {
  indice: number;
  criterio: RecebimentoInspecaoCriterio;
  salvando: boolean;
  onResponder: (valor: string | null, conforme: boolean | null) => Promise<void>;
}) {
  const [valor, setValor] = useState(criterio.valorEncontrado ?? '');
  const [opcao, setOpcao] = useState(criterio.valorEncontrado ?? '');
  const [erro, setErro] = useState<string | null>(null);
  const respondido = criterioInspecaoRespondido(criterio);
  const dica = dicaDoPonto(criterio);
  const resultado = resultadoCurto(criterio);

  useEffect(() => {
    setValor(criterio.valorEncontrado ?? '');
    setOpcao(criterio.valorEncontrado ?? '');
  }, [criterio.valorEncontrado, criterio.conforme]);

  const enviar = async (proximoValor: string | null, conforme: boolean | null) => {
    setErro(null);
    try {
      await onResponder(proximoValor, conforme);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível gravar este ponto.');
    }
  };

  const moldura = respondido
    ? criterio.conforme
      ? 'border-emerald-300 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/30'
      : 'border-rose-300 bg-rose-50 dark:border-rose-800 dark:bg-rose-950/30'
    : 'border-slate-200 bg-slate-50 dark:border-slate-600 dark:bg-slate-900/60';

  const selSim =
    'border-emerald-600 bg-emerald-600 text-white';
  const selNao = 'border-rose-600 bg-rose-600 text-white';
  const neutro =
    'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700';

  return (
    <article className={`rounded-xl border p-4 ${moldura}`}>
      <div className="flex items-start gap-3">
        <span
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
            respondido
              ? criterio.conforme
                ? 'bg-emerald-600 text-white'
                : 'bg-rose-600 text-white'
              : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-100'
          }`}
        >
          {indice}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{criterio.nome}</h4>
            {resultado ? (
              <p
                className={`text-xs font-semibold ${
                  criterio.conforme ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'
                }`}
              >
                {resultado}
              </p>
            ) : (
              <p className="text-xs text-slate-400">Pendente</p>
            )}
          </div>
          {dica && !criterio.prazo ? <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{dica}</p> : null}

          {criterio.prazo ? (
            <div className="mt-3 space-y-2">
              {criterio.prazo.dias == null ? (
                <p className="text-sm text-amber-700 dark:text-amber-300">{criterio.prazo.aviso}</p>
              ) : (
                <dl className="grid gap-3 sm:grid-cols-3">
                  <Fato rotulo="Previsão do pedido" valor={criterio.prazo.previsao ?? '—'} />
                  <Fato rotulo="Enviado ao conferente" valor={criterio.prazo.envio ?? '—'} />
                  <Fato rotulo="Diferença" valor={textoDias(criterio.prazo.dias)} />
                </dl>
              )}
              {criterio.prazo.dias != null && criterio.prazo.aviso ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">{criterio.prazo.aviso}</p>
              ) : null}
              {criterio.prazo.toleranciaDias != null ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Até {criterio.prazo.toleranciaDias} {criterio.prazo.toleranciaDias === 1 ? 'dia' : 'dias'} antes ou
                  depois da previsão é conforme.
                  {criterio.prazo.pedido ? ` Pedido ${criterio.prazo.pedido}.` : ''}
                </p>
              ) : null}
            </div>
          ) : null}

          {!criterio.prazo && (criterio.modo === 'numero' || criterio.modo === 'texto') ? (
            <form
              className="mt-3 flex flex-wrap items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void enviar(valor, null);
              }}
            >
              <input
                className="h-11 w-36 rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
                value={valor}
                inputMode={criterio.modo === 'numero' ? 'decimal' : 'text'}
                onChange={(e) => setValor(e.target.value)}
                disabled={salvando}
                aria-label={`Valor encontrado em ${criterio.nome}`}
              />
              {criterio.unidade ? (
                <span className="text-sm text-slate-500 dark:text-slate-400">{criterio.unidade}</span>
              ) : null}
              <button
                type="submit"
                className="h-11 rounded-lg bg-primary-600 px-4 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-50"
                disabled={salvando || valor.trim() === ''}
              >
                {salvando ? 'Salvando…' : 'Confirmar'}
              </button>
            </form>
          ) : null}

          {criterio.modo === 'escolha' ? (
            <div className="mt-3 space-y-3">
              <div className="flex flex-wrap gap-2">
                {criterio.opcoes.map((item) => {
                  const ativa = opcao === item;
                  return (
                    <button
                      key={item}
                      type="button"
                      className={`h-10 rounded-lg border px-3 text-sm font-medium disabled:opacity-50 ${ativa ? 'border-primary-600 bg-primary-600 text-white' : neutro}`}
                      disabled={salvando}
                      onClick={() => setOpcao(item)}
                    >
                      {item}
                    </button>
                  );
                })}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  className={`h-11 rounded-lg border text-sm font-semibold disabled:opacity-40 ${criterio.conforme === true && opcao === criterio.valorEncontrado ? selSim : neutro}`}
                  disabled={salvando || opcao === ''}
                  onClick={() => void enviar(opcao, true)}
                >
                  Conforme
                </button>
                <button
                  type="button"
                  className={`h-11 rounded-lg border text-sm font-semibold disabled:opacity-40 ${criterio.conforme === false && opcao === criterio.valorEncontrado ? selNao : neutro}`}
                  disabled={salvando || opcao === ''}
                  onClick={() => void enviar(opcao, false)}
                >
                  Não conforme
                </button>
              </div>
            </div>
          ) : null}

          {criterio.modo === 'sim_nao' ? (
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                className={`h-11 rounded-lg border text-sm font-semibold disabled:opacity-50 ${criterio.conforme === true ? selSim : neutro}`}
                disabled={salvando}
                onClick={() => void enviar(null, true)}
              >
                Conforme
              </button>
              <button
                type="button"
                className={`h-11 rounded-lg border text-sm font-semibold disabled:opacity-50 ${criterio.conforme === false ? selNao : neutro}`}
                disabled={salvando}
                onClick={() => void enviar(null, false)}
              >
                Não conforme
              </button>
            </div>
          ) : null}

          {erro ? (
            <p className="mt-2 text-sm text-rose-600" role="alert">
              {erro}
            </p>
          ) : null}
        </div>
      </div>
    </article>
  );
}

const OPCOES_AVALIACAO = [
  { id: 'aprovado', rotulo: 'Aprovado' },
  { id: 'ressalva', rotulo: 'Aprovado com ressalva' },
  { id: 'reprovado', rotulo: 'Reprovado' },
] as const;

type CodigoAvaliacao = (typeof OPCOES_AVALIACAO)[number]['id'];

function sugerirAvaliacao(total: number, naoConformes: number): CodigoAvaliacao | null {
  if (total <= 0) return null;
  if (naoConformes <= 0) return 'aprovado';
  if (naoConformes * 2 <= total) return 'ressalva';
  return 'reprovado';
}

function rotuloAvaliacao(codigo: string | null): string {
  return OPCOES_AVALIACAO.find((opcao) => opcao.id === codigo)?.rotulo ?? '';
}

function avaliacaoDaTela(
  criterios: RecebimentoInspecaoCriterio[],
  salva: RecebimentoAvaliacaoFinal | null | undefined
): RecebimentoAvaliacaoFinal | null {
  if (criterios.length === 0) return null;
  const completos = criterios.every(criterioInspecaoRespondido);
  const naoConformes = criterios.filter((criterio) => criterio.conforme === false).length;
  return {
    sugestao: completos ? sugerirAvaliacao(criterios.length, naoConformes) : null,
    escolhida: salva?.escolhida ?? null,
    naoConformes,
    total: criterios.length,
    observacao: salva?.observacao ?? null,
  };
}

function AvaliacaoFinalCard({
  avaliacao,
  salvando,
  onEscolher,
  onObservacao,
}: {
  avaliacao: RecebimentoAvaliacaoFinal;
  salvando: boolean;
  onEscolher: (codigo: CodigoAvaliacao, observacao: string) => void;
  onObservacao: (observacao: string) => void;
}) {
  const pronta = avaliacao.sugestao != null;
  const [texto, setTexto] = useState(avaliacao.observacao ?? '');
  useEffect(() => {
    setTexto(avaliacao.observacao ?? '');
  }, [avaliacao.observacao]);
  return (
    <section className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-600 dark:bg-slate-900/60">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Avaliação final</h4>
        <p className="text-xs text-slate-400">{avaliacao.escolhida ? 'Escolhida' : 'Pendente'}</p>
      </div>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
        {pronta
          ? `${avaliacao.naoConformes} de ${avaliacao.total} ${
              avaliacao.naoConformes === 1 ? 'critério não conforme' : 'critérios não conformes'
            }. Sugestão: ${rotuloAvaliacao(avaliacao.sugestao)}.`
          : 'A sugestão aparece quando todos os pontos estiverem respondidos.'}
      </p>
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        {OPCOES_AVALIACAO.map((opcao) => {
          const ativa = avaliacao.escolhida === opcao.id;
          const sugerida = avaliacao.sugestao === opcao.id;
          const cor =
            opcao.id === 'aprovado'
              ? 'border-emerald-600 bg-emerald-600 text-white'
              : opcao.id === 'ressalva'
                ? 'border-amber-500 bg-amber-500 text-slate-950'
                : 'border-rose-600 bg-rose-600 text-white';
          const neutro =
            'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700';
          return (
            <button
              key={opcao.id}
              type="button"
              disabled={!pronta || salvando}
              className={`h-11 rounded-lg border text-sm font-semibold disabled:opacity-40 ${ativa ? cor : neutro}`}
              onClick={() => onEscolher(opcao.id, texto)}
            >
              {opcao.rotulo}
              {sugerida ? <span className="ml-1 text-[11px] font-medium opacity-80">· sugerida</span> : null}
            </button>
          );
        })}
      </div>
      <label className="mt-3 block">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Observações</span>
        <textarea
          className="mt-1 min-h-[4.5rem] w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
          value={texto}
          maxLength={1000}
          placeholder="Opcional"
          disabled={salvando}
          onChange={(e) => setTexto(e.target.value)}
          onBlur={() => {
            if (!avaliacao.escolhida) return;
            if (texto.trim() === (avaliacao.observacao ?? '').trim()) return;
            onObservacao(texto);
          }}
        />
      </label>
    </section>
  );
}

export default function DigitacaoInspecaoPainel({
  aberta,
  onFechar,
  produtos,
  documento,
  inspecoes,
  erro,
  salvandoChave,
  rotuloFechar,
  onResponder,
  onEscolherAvaliacao,
  onConcluir,
}: {
  aberta: boolean;
  onFechar: () => void;
  produtos: RecebimentoProdutoConferente[];
  documento: {
    numeroDocumentoFiscal: string | null;
    numeroNfe: string | null;
    nomeParceiro: string | null;
  };
  inspecoes: RecebimentoInspecaoItem[];
  erro: string | null;
  salvandoChave: string | null;
  rotuloFechar?: string;
  onResponder: (
    idItem: number,
    idCaracteristica: number,
    valor: string | null,
    conforme: boolean | null
  ) => Promise<void>;
  onEscolherAvaliacao: (idItem: number, avaliacao: CodigoAvaliacao, observacao: string) => Promise<void>;
  onConcluir: () => void;
}) {
  const conferidos = produtos.filter((p) => p.conferido);
  if (!aberta || typeof document === 'undefined') return null;
  const porItem = new Map(inspecoes.map((item) => [item.idItem, item]));
  const pontos = conferidos.flatMap((produto) => porItem.get(produto.idItem)?.criterios ?? []);
  const respondidos = pontos.filter(criterioInspecaoRespondido).length;
  const total = pontos.length;
  const faltaAvaliacao = conferidos.some((produto) => {
    const item = porItem.get(produto.idItem);
    const criterios = item?.criterios ?? [];
    const avaliacao = avaliacaoDaTela(criterios, item?.avaliacao);
    return avaliacao?.sugestao != null && avaliacao.escolhida == null;
  });
  const pendente = respondidos < total || faltaAvaliacao;
  const progresso = total === 0 ? 0 : Math.round((respondidos / total) * 100);
  const unico = conferidos.length === 1 ? conferidos[0] : null;

  return createPortal(
    <div
      className="fixed inset-0 z-[10150] flex items-center justify-center bg-slate-950/75 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="inspecao-recebimento-titulo"
    >
      <div className="flex max-h-[min(92vh,880px)] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-600 dark:bg-slate-800">
        <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-600">
          <div className="flex items-start justify-between gap-4">
            <h3 id="inspecao-recebimento-titulo" className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Inspeção de recebimento
            </h3>
            {total > 0 ? (
              <p className="shrink-0 rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold text-slate-700 dark:bg-slate-900 dark:text-slate-200">
                {respondidos} de {total}
              </p>
            ) : null}
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
            {unico ? (
              <>
                <Fato rotulo="Código" valor={unico.codigoProduto ?? '—'} />
                <Fato rotulo="Descrição" valor={unico.descricaoProduto ?? '—'} largo />
                <Fato rotulo="Fornecedor" valor={documento.nomeParceiro ?? '—'} />
                <Fato rotulo="Documento" valor={documento.numeroDocumentoFiscal ?? '—'} />
                <Fato rotulo="NF" valor={documento.numeroNfe ?? '—'} />
                <Fato rotulo="Pedido de compra" valor={textoPedidos(unico).pedido} />
                <Fato rotulo="Quantidade pedida" valor={textoPedidos(unico).qtde} />
              </>
            ) : (
              <>
                <Fato rotulo="Documento" valor={documento.numeroDocumentoFiscal ?? '—'} />
                <Fato rotulo="NF" valor={documento.numeroNfe ?? '—'} />
                <Fato rotulo="Fornecedor" valor={documento.nomeParceiro ?? '—'} largo />
              </>
            )}
          </dl>
          {total > 0 ? (
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-900">
              <div className="h-full rounded-full bg-primary-500 transition-[width]" style={{ width: `${progresso}%` }} />
            </div>
          ) : null}
        </div>

        <div className="flex-1 overflow-auto px-5 py-4">
          {erro ? (
            <p className="mb-3 text-sm text-rose-600" role="alert">
              {erro}
            </p>
          ) : null}
          {conferidos.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">
              Confira a quantidade do material para abrir os pontos da inspeção.
            </p>
          ) : (
            <div className="space-y-5">
              {conferidos.map((produto) => {
                const criterios = porItem.get(produto.idItem)?.criterios ?? [];
                return (
                  <section key={produto.idItem}>
                    {conferidos.length > 1 ? (
                      <dl className="mb-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
                        <Fato rotulo="Código" valor={produto.codigoProduto ?? '—'} />
                        <Fato rotulo="Descrição" valor={produto.descricaoProduto ?? '—'} largo />
                        <Fato rotulo="Pedido de compra" valor={textoPedidos(produto).pedido} />
                        <Fato rotulo="Quantidade pedida" valor={textoPedidos(produto).qtde} />
                      </dl>
                    ) : null}
                    {criterios.length === 0 ? (
                      <p className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-6 text-center text-sm text-slate-600 dark:border-slate-600 dark:bg-slate-900/50 dark:text-slate-300">
                        O código {produto.codigoProduto ?? 'deste item'} não tem características de inspeção no Nomus.
                        Não há pontos para preencher nesta entrada.
                      </p>
                    ) : (
                      <div className="grid gap-3 md:grid-cols-2">
                        {criterios.map((criterio, indice) => (
                          <div
                            key={criterio.idCaracteristica}
                            className={criterio.modo === 'sim_nao' ? '' : 'md:col-span-2'}
                          >
                            <CriterioCard
                              indice={indice + 1}
                              criterio={criterio}
                              salvando={salvandoChave === `${produto.idItem}:${criterio.idCaracteristica}`}
                              onResponder={(valor, conforme) =>
                                onResponder(produto.idItem, criterio.idCaracteristica, valor, conforme)
                              }
                            />
                          </div>
                        ))}
                      </div>
                    )}
                    {(() => {
                      const avaliacao = avaliacaoDaTela(criterios, porItem.get(produto.idItem)?.avaliacao);
                      if (!avaliacao) return null;
                      return (
                        <AvaliacaoFinalCard
                          avaliacao={avaliacao}
                          salvando={salvandoChave === `avaliacao:${produto.idItem}`}
                          onEscolher={(codigo, observacao) =>
                            void onEscolherAvaliacao(produto.idItem, codigo, observacao)
                          }
                          onObservacao={(observacao) => {
                            const escolhida = porItem.get(produto.idItem)?.avaliacao?.escolhida;
                            if (!escolhida) return;
                            void onEscolherAvaliacao(produto.idItem, escolhida, observacao);
                          }}
                        />
                      );
                    })()}
                  </section>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-slate-200 px-5 py-3 dark:border-slate-600">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {total === 0
              ? 'Nenhum ponto para preencher.'
              : respondidos < total
                ? `Faltam ${total - respondidos} ${total - respondidos === 1 ? 'ponto' : 'pontos'}.`
                : faltaAvaliacao
                  ? 'Escolha a avaliação final para concluir a inspeção.'
                  : 'Inspeção pronta. Concluir devolve o documento à Mesa.'}
          </p>
          <button
            type="button"
            className="shrink-0 rounded-lg bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-700"
            onClick={() => {
              if (!rotuloFechar && !pendente) onConcluir();
              else onFechar();
            }}
          >
            {rotuloFechar ?? (pendente ? 'Voltar à conferência' : 'Concluir inspeção')}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
