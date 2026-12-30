import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import SingleSelectWithSearch, { type OptionItem } from '../../components/SingleSelectWithSearch';
import {
  fetchAlmoxKitsSolicitacao,
  postAlmoxKitsCancelarSolicitacao,
  type AlmoxKitSetorEstoque,
  type AlmoxKitSolicitacao,
  type AlmoxKitSolicitacaoItem,
} from '../../api/almoxKits';

export type AvisoAtendimentoKit = {
  titulo: string;
  mensagem: string;
  linhas?: { rotulo: string; valor: string; destaque?: boolean }[];
  dica?: string;
};

type Props = {
  solicitacoes: AlmoxKitSolicitacao[];
  setores: AlmoxKitSetorEstoque[];
  podeAtender: boolean;
  onAtender: (solicitacao: AlmoxKitSolicitacao, item: AlmoxKitSolicitacaoItem, setorId: number, quantidade: number) => void;
  onEstornar: (item: AlmoxKitSolicitacaoItem, saida: AlmoxKitSolicitacaoItem['saidas'][number]) => void;
  onErro: (mensagem: string) => void;
  erro?: string | null;
  titulo?: string;
  /** Só lista e abre o detalhe, sem atender nem estornar. */
  somenteConsulta?: boolean;
  podeCancelar?: boolean;
  onCancelada?: (solicitacao: AlmoxKitSolicitacao) => void;
  aviso?: AvisoAtendimentoKit | null;
  onFecharAviso?: () => void;
};

function fmtQtde(n: number): string {
  if (!Number.isFinite(n)) return '0';
  return n.toLocaleString('pt-BR', { maximumFractionDigits: 6 });
}

function fmtNumero(numero: number): string {
  if (!Number.isFinite(numero) || numero <= 0) return '—';
  return String(Math.trunc(numero)).padStart(2, '0');
}

function fmtDataHora(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function labelStatus(status: AlmoxKitSolicitacao['status']): string {
  if (status === 'cancelada') return 'Cancelada';
  if (status === 'atendida') return 'Atendida';
  if (status === 'parcial') return 'Parcial';
  return 'Pendente';
}

function classeStatus(status: AlmoxKitSolicitacao['status']): string {
  if (status === 'cancelada') return 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300';
  if (status === 'atendida') return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300';
  if (status === 'parcial') return 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300';
  return 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300';
}

function resumoKits(solicitacao: AlmoxKitSolicitacao): string {
  if (solicitacao.itens.length === 0) return '—';
  if (solicitacao.itens.length === 1) {
    const item = solicitacao.itens[0];
    return `${item.codigoKit} · ${fmtQtde(item.quantidade)} un`;
  }
  return `${solicitacao.itens.length} kits`;
}

function quantidadeAtivaItem(item: AlmoxKitSolicitacaoItem): number {
  if (typeof item.saidaQuantidadeAtiva === 'number') return item.saidaQuantidadeAtiva;
  return item.atendido ? item.quantidade : 0;
}

export default function AlmoxKitsSolicitacoesPainel({
  solicitacoes,
  setores,
  podeAtender,
  onAtender,
  onEstornar,
  onErro,
  erro,
  titulo = 'Solicitações de kits',
  somenteConsulta = false,
  podeCancelar = false,
  onCancelada,
  aviso = null,
  onFecharAviso,
}: Props) {
  const podeAgir = podeAtender && !somenteConsulta;
  const [detalhe, setDetalhe] = useState<AlmoxKitSolicitacao | null>(null);
  const [abrindo, setAbrindo] = useState(false);
  const [setorPorItem, setSetorPorItem] = useState<Record<number, number | ''>>({});
  const [quantidadePorItem, setQuantidadePorItem] = useState<Record<number, number>>({});
  const [cancelando, setCancelando] = useState(false);
  const [motivoCancelamento, setMotivoCancelamento] = useState('');
  const [gravandoCancelamento, setGravandoCancelamento] = useState(false);
  const [erroCancelamento, setErroCancelamento] = useState<string | null>(null);

  const opcoesSetor = useMemo<OptionItem[]>(
    () => setores.map((s) => ({ id: s.id, nome: s.nome })),
    [setores],
  );

  useEffect(() => {
    if (!detalhe) return;
    const atual = solicitacoes.find((s) => s.id === detalhe.id);
    if (atual) setDetalhe(atual);
  }, [solicitacoes, detalhe?.id]);

  const abrir = async (solicitacao: AlmoxKitSolicitacao) => {
    setAbrindo(true);
    setDetalhe(solicitacao);
    setSetorPorItem({});
    setQuantidadePorItem({});
    fecharCancelamento();
    try {
      const atual = await fetchAlmoxKitsSolicitacao(solicitacao.id);
      setDetalhe(atual);
    } catch (err) {
      onErro(err instanceof Error ? err.message : 'Erro ao abrir a solicitação.');
    } finally {
      setAbrindo(false);
    }
  };

  const fecharCancelamento = () => {
    setCancelando(false);
    setMotivoCancelamento('');
    setErroCancelamento(null);
  };

  const confirmarCancelamento = async () => {
    if (!detalhe) return;
    const motivo = motivoCancelamento.trim();
    if (!motivo) {
      setErroCancelamento('Informe o motivo do cancelamento.');
      return;
    }
    setGravandoCancelamento(true);
    setErroCancelamento(null);
    try {
      const atualizada = await postAlmoxKitsCancelarSolicitacao(detalhe.id, motivo);
      setDetalhe(atualizada);
      onCancelada?.(atualizada);
      fecharCancelamento();
    } catch (err) {
      setErroCancelamento(err instanceof Error ? err.message : 'Erro ao cancelar a solicitação.');
    } finally {
      setGravandoCancelamento(false);
    }
  };

  const avisoExibido: AvisoAtendimentoKit | null =
    aviso ?? (erro ? { titulo: 'Não foi possível atender', mensagem: erro } : null);
  const fecharAviso = () => {
    if (onFecharAviso) onFecharAviso();
    else onErro('');
  };

  const cancelada = detalhe?.status === 'cancelada';
  const setorRequisitanteNome = detalhe?.nomeSetorRequisitante?.trim() || '';
  const setorFixo = setorRequisitanteNome ? (detalhe?.idSetorRequisitante ?? 0) : null;
  const pendentes = detalhe && !cancelada ? detalhe.itens.filter((item) => !item.atendido) : [];
  const podeCancelarDetalhe =
    podeCancelar && !!detalhe && !cancelada && detalhe.itens.every((item) => item.quantidadeAtendida <= 1e-9);

  return (
    <>
      <div className="card-panel">
        <h2 className="mb-3 text-sm font-semibold">{titulo}</h2>
        {solicitacoes.length === 0 ? (
          <p className="text-sm text-slate-500">Nenhuma solicitação lançada ainda.</p>
        ) : (
          <div className="scrollbar-app max-h-[28rem] overflow-auto">
            <table className="min-w-full text-sm">
              <thead className="sticky top-0 z-10 bg-white text-left text-xs uppercase tracking-wide text-slate-500 dark:bg-soaco-graphite">
                <tr>
                  <th className="py-2 pr-3">Nº</th>
                  <th className="py-2 pr-3">Data/hora</th>
                  <th className="py-2 pr-3">Solicitante</th>
                  <th className="py-2 pr-3">Kits</th>
                  <th className="py-2 pr-3">Situação</th>
                  <th className="py-2 text-right">Ação</th>
                </tr>
              </thead>
              <tbody>
                {solicitacoes.map((s) => (
                  <tr
                    key={s.id}
                    className="cursor-pointer border-t border-slate-100 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800/60"
                    onClick={() => void abrir(s)}
                  >
                    <td className="py-2 pr-3 font-semibold tabular-nums">{fmtNumero(s.numero)}</td>
                    <td className="whitespace-nowrap py-2 pr-3 text-slate-500">{fmtDataHora(s.createdAt)}</td>
                    <td className="py-2 pr-3">{s.solicitanteNome}</td>
                    <td className="py-2 pr-3">{resumoKits(s)}</td>
                    <td className="py-2 pr-3">{labelStatus(s.status)}</td>
                    <td className="py-2 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void abrir(s);
                        }}
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:border-slate-600 dark:text-slate-200"
                      >
                        Abrir
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {detalhe &&
        createPortal(
          <div
            className="fixed inset-0 z-[10070] flex items-center justify-center bg-black/60 p-3"
            onClick={() => setDetalhe(null)}
          >
            <div
              className="max-h-[90vh] w-full max-w-3xl overflow-auto rounded-xl bg-white p-4 shadow-xl dark:bg-slate-800"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-semibold">Solicitação {fmtNumero(detalhe.numero)}</h2>
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${classeStatus(detalhe.status)}`}>
                      {labelStatus(detalhe.status)}
                    </span>
                    {abrindo && <span className="text-xs text-slate-500">Atualizando…</span>}
                  </div>
                  <p className="mt-1 text-sm text-slate-500">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">{detalhe.solicitanteNome}</span>
                    {' · '}
                    {new Date(detalhe.createdAt).toLocaleDateString('pt-BR')} às{' '}
                    {new Date(detalhe.createdAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                  </p>
                  {detalhe.nomeSetorRequisitante && (
                    <p className="mt-0.5 text-sm text-slate-500">
                      Setor requisitante:{' '}
                      <span className="font-semibold text-slate-700 dark:text-slate-200">{detalhe.nomeSetorRequisitante}</span>
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {podeCancelarDetalhe && (
                    <button
                      type="button"
                      onClick={() => {
                        setErroCancelamento(null);
                        setCancelando(true);
                      }}
                      className="rounded-lg border border-rose-300 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-700 dark:text-rose-300 dark:hover:bg-rose-900/30"
                    >
                      Cancelar solicitação
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setDetalhe(null)}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:border-slate-600 dark:text-slate-300"
                  >
                    Fechar
                  </button>
                </div>
              </div>

              {cancelada && (
                <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800 dark:border-rose-800 dark:bg-rose-900/20 dark:text-rose-200">
                  <p className="font-semibold">
                    Cancelada{detalhe.canceladaPorNome ? ` por ${detalhe.canceladaPorNome}` : ''}
                    {detalhe.canceladaEm
                      ? ` em ${new Date(detalhe.canceladaEm).toLocaleDateString('pt-BR')} às ${new Date(
                          detalhe.canceladaEm,
                        ).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
                      : ''}
                  </p>
                  {detalhe.motivoCancelamento && (
                    <p className="mt-1 whitespace-pre-wrap break-words">Motivo: {detalhe.motivoCancelamento}</p>
                  )}
                </div>
              )}

              {podeAgir && pendentes.length > 0 && !setorRequisitanteNome && setores.length === 0 && (
                <p className="mt-4 text-sm text-rose-600">Não foi possível carregar os setores de produção do Nomus.</p>
              )}

              <div className="mt-4 space-y-3">
                {detalhe.itens.map((item) => {
                  const ativo = quantidadeAtivaItem(item);
                  const setorId = setorFixo ?? setorPorItem[item.id] ?? '';
                  const setorSelecionado = opcoesSetor.find((s) => s.id === setorId) ?? null;
                  const restante = item.quantidadeRestante ?? Math.max(0, item.quantidade - (item.quantidadeAtendida ?? ativo));
                  const quantidadeAtender = quantidadePorItem[item.id] ?? restante;
                  const opcoesQuantidade = Array.from({ length: Math.floor(restante) }, (_, i) => i + 1);
                  if (restante > 0 && !opcoesQuantidade.some((q) => Math.abs(q - restante) < 1e-9)) {
                    opcoesQuantidade.push(restante);
                  }
                  const mostrarSituacaoItem = detalhe.itens.length > 1 && !cancelada;
                  return (
                    <div
                      key={item.id}
                      className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-700 dark:bg-slate-900/30"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-semibold text-primary-700 dark:text-accent-400">{item.codigoKit}</div>
                          <div className="text-sm text-slate-500">{item.descricaoKit}</div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          {mostrarSituacaoItem && (
                            <span
                              className={`rounded-full px-2 py-0.5 text-xs font-semibold ${classeStatus(
                                item.atendido ? 'atendida' : item.quantidadeAtendida > 0 ? 'parcial' : 'pendente',
                              )}`}
                            >
                              {item.atendido ? 'Atendido' : item.quantidadeAtendida > 0 ? 'Parcial' : 'Pendente'}
                            </span>
                          )}
                          <span className="rounded-lg bg-slate-200 px-2.5 py-1 text-sm font-semibold tabular-nums dark:bg-slate-700">
                            {fmtQtde(item.quantidade)} un
                          </span>
                        </div>
                      </div>

                      {item.finalidade?.trim() ? (
                        <p className="mt-2 whitespace-pre-wrap break-words text-sm">
                          <span className="text-xs uppercase tracking-wide text-slate-500">Finalidade: </span>
                          {item.finalidade}
                        </p>
                      ) : null}

                      {item.quantidadeAtendida > 0 && (
                        <div className="mt-3 space-y-2 border-t border-slate-200 pt-3 text-sm dark:border-slate-700">
                          <p className="font-medium">
                            Atendido: {fmtQtde(item.quantidadeAtendida)} de {fmtQtde(item.quantidade)} un
                          </p>
                          {item.saidas.filter((saida) => saida.quantidadeAtiva > 0).map((saida) => (
                            <div key={saida.id} className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-slate-600 dark:text-slate-300">
                                Saída {fmtNumero(saida.numero)} · {fmtQtde(saida.quantidadeAtiva)} un
                                {saida.nomeSetorDestino ? ` · ${saida.nomeSetorDestino}` : ''}
                              </span>
                              {podeAgir && (
                            <button
                              type="button"
                              onClick={() => onEstornar(item, saida)}
                              className="rounded-lg border border-rose-300 px-3 py-1.5 text-xs font-semibold text-rose-700"
                            >
                              Estornar
                            </button>
                          )}
                            </div>
                          ))}
                        </div>
                      )}

                      {!item.atendido && !cancelada && podeAgir && (
                        <div className="mt-3 flex flex-col gap-2 border-t border-slate-200 pt-3 sm:flex-row sm:items-end dark:border-slate-700">
                          <div className="min-w-0 flex-1">
                            {setorRequisitanteNome ? (
                              <label className="block">
                                <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                                  Setor de destino
                                </span>
                                <input
                                  value={setorRequisitanteNome}
                                  readOnly
                                  disabled
                                  className="input-app cursor-not-allowed !bg-slate-200/70 !text-slate-500 opacity-70 dark:!bg-slate-900/80 dark:!text-slate-300"
                                />
                              </label>
                            ) : (
                              <SingleSelectWithSearch
                                label="Setor de produção"
                                placeholder="Selecione o destino"
                                options={opcoesSetor}
                                value={setorSelecionado}
                                onChange={(opcao) =>
                                  setSetorPorItem((atual) => ({ ...atual, [item.id]: opcao ? opcao.id : '' }))
                                }
                                labelClass="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500"
                                inputClass="input-app"
                                fillContainer
                                dropdownInFlow
                                listMaxHeight="180px"
                                dropdownZIndex={10090}
                              />
                            )}
                          </div>
                          <label className="w-full sm:w-28">
                            <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                              Quantidade
                            </span>
                            <select
                              className="input-app w-full"
                              value={quantidadeAtender}
                              onChange={(e) =>
                                setQuantidadePorItem((atual) => ({ ...atual, [item.id]: Number(e.target.value) }))
                              }
                            >
                              {opcoesQuantidade.map((q) => (
                                <option key={q} value={q}>{fmtQtde(q)}</option>
                              ))}
                            </select>
                          </label>
                          <button
                            type="button"
                            disabled={setorId === ''}
                            onClick={() => {
                              if (setorId === '') return;
                              onAtender(detalhe, item, setorId, quantidadeAtender);
                            }}
                            className="btn-primary shrink-0 sm:w-32 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            Atender
                          </button>
                        </div>
                      )}

                      {!item.atendido && !cancelada && !podeAgir && (
                        <p className="mt-3 border-t border-slate-200 pt-3 text-xs text-slate-500 dark:border-slate-700">
                          {somenteConsulta
                            ? 'Aguardando atendimento em Movimentações › Solicitações.'
                            : 'Aguardando atendimento. Seu grupo só pode consultar.'}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>

            </div>
          </div>,
          document.body,
        )}

      {detalhe && avisoExibido &&
        createPortal(
          <div
            className="fixed inset-0 z-[10100] flex items-center justify-center bg-black/50 p-3"
            onClick={fecharAviso}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="aviso-atendimento-titulo"
          >
            <div
              className="w-full max-w-sm rounded-xl border border-rose-200 bg-white p-5 text-center shadow-2xl dark:border-rose-900/60 dark:bg-slate-800"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-100 text-2xl font-bold text-rose-600 dark:bg-rose-900/40 dark:text-rose-300">
                !
              </div>
              <h2 id="aviso-atendimento-titulo" className="mt-3 text-lg font-semibold">
                {avisoExibido.titulo}
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{avisoExibido.mensagem}</p>
              {avisoExibido.linhas && avisoExibido.linhas.length > 0 && (
                <dl className="mt-4 grid grid-cols-3 gap-2">
                  {avisoExibido.linhas.map((linha) => (
                    <div
                      key={linha.rotulo}
                      className={`rounded-lg px-2 py-2 ${
                        linha.destaque
                          ? 'bg-rose-50 text-rose-700 dark:bg-rose-900/30 dark:text-rose-300'
                          : 'bg-slate-100 dark:bg-slate-700/60'
                      }`}
                    >
                      <dt className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400">{linha.rotulo}</dt>
                      <dd className="mt-0.5 text-sm font-semibold tabular-nums">{linha.valor}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {avisoExibido.dica && <p className="mt-3 text-xs text-slate-500">{avisoExibido.dica}</p>}
              <button type="button" autoFocus onClick={fecharAviso} className="btn-primary mt-5 w-full">
                Entendi
              </button>
            </div>
          </div>,
          document.body,
        )}

      {detalhe && cancelando &&
        createPortal(
          <div
            className="fixed inset-0 z-[10090] flex items-center justify-center bg-black/60 p-3"
            onClick={() => {
              if (!gravandoCancelamento) fecharCancelamento();
            }}
          >
            <div
              className="w-full max-w-md rounded-xl bg-white p-4 shadow-xl dark:bg-slate-800"
              onClick={(e) => e.stopPropagation()}
            >
              <h2 className="text-lg font-semibold">Cancelar solicitação {fmtNumero(detalhe.numero)}</h2>
              <p className="mt-1 text-sm text-slate-500">
                Os kits não serão mais atendidos. A solicitação continua no histórico como cancelada.
              </p>
              <label className="mt-4 block text-xs font-medium uppercase tracking-wide text-slate-500" htmlFor="motivo-cancelamento-kit">
                Motivo
              </label>
              <textarea
                id="motivo-cancelamento-kit"
                value={motivoCancelamento}
                onChange={(e) => setMotivoCancelamento(e.target.value)}
                rows={3}
                maxLength={500}
                autoFocus
                className="input-app mt-1 w-full resize-y"
                placeholder="Por que a solicitação está sendo cancelada?"
              />
              {erroCancelamento && <p className="mt-2 text-sm text-rose-600">{erroCancelamento}</p>}
              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  disabled={gravandoCancelamento}
                  onClick={fecharCancelamento}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-600 dark:border-slate-600 dark:text-slate-300"
                >
                  Voltar
                </button>
                <button
                  type="button"
                  disabled={gravandoCancelamento || !motivoCancelamento.trim()}
                  onClick={() => void confirmarCancelamento()}
                  className="rounded-lg bg-rose-600 px-3 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {gravandoCancelamento ? 'Cancelando…' : 'Cancelar solicitação'}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
