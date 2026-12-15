import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import SingleSelectWithSearch, { type OptionItem } from '../../components/SingleSelectWithSearch';
import type {
  RecebimentoAvaliacaoFinal,
  RecebimentoInspecaoCriterio,
  RecebimentoInspecaoItem,
  RecebimentoProdutoConferente,
  RecebimentoRncDisponivel,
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
                  Qualquer data antes da previsão é conforme. Até {criterio.prazo.toleranciaDias}{' '}
                  {criterio.prazo.toleranciaDias === 1 ? 'dia' : 'dias'} depois também.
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
    qtdeReprovada: salva?.qtdeReprovada ?? null,
    anexoNome: salva?.anexoNome ?? null,
    anexos: salva?.anexos ?? [],
    rncRegistroId: salva?.rncRegistroId ?? null,
    rncNumero: salva?.rncNumero ?? null,
    tratativa: salva?.tratativa ?? null,
  };
}

function opcoesQuantidadeDocumento(total: number): OptionItem[] {
  if (!(total > 0)) return [];
  const inteiro = Math.abs(total - Math.round(total)) < 0.0001;
  const limite = inteiro ? Math.round(total) : Math.floor(total);
  const opcoes: OptionItem[] = [];
  for (let n = 1; n <= limite; n += 1) {
    opcoes.push({ id: n, nome: fmtQtde.format(n), uniqueKey: `q-${n}`, meta: { qtde: n } });
  }
  if (!inteiro) {
    opcoes.push({
      id: limite + 1,
      nome: fmtQtde.format(total),
      uniqueKey: 'q-exata',
      meta: { qtde: total },
    });
  }
  return opcoes;
}

function qtdeDaOpcao(opcao: OptionItem | null): number | null {
  const valor = opcao?.meta?.qtde;
  return typeof valor === 'number' && valor > 0 ? valor : null;
}

function reprovacaoIncompleta(avaliacao: RecebimentoAvaliacaoFinal | null): boolean {
  if (avaliacao?.escolhida !== 'reprovado') return false;
  return !avaliacao.observacao?.trim() || !(avaliacao.qtdeReprovada != null && avaliacao.qtdeReprovada > 0);
}

function CampoAnexoReprovacao({
  anexos,
  liberado,
  salvando,
  onAnexo,
  onExcluir,
}: {
  anexos: Array<{ id: number; nome: string }>;
  liberado: boolean;
  salvando: boolean;
  onAnexo: (file: File) => Promise<{ id: number; nome: string } | null | void>;
  onExcluir: (anexoId: number) => Promise<void>;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [locais, setLocais] = useState<
    Array<{ chave: string; url: string; imagem: boolean; pdf: boolean; nome: string; anexoId: number | null }>
  >([]);
  const locaisRef = useRef(locais);
  locaisRef.current = locais;
  useEffect(() => {
    return () => {
      for (const item of locaisRef.current) {
        if (item.url) URL.revokeObjectURL(item.url);
      }
    };
  }, []);

  const escolher = (files: File[]) => {
    const pares = files.map((file, index) => {
      const imagem = file.type.startsWith('image/');
      const pdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
      return {
        file,
        local: {
          chave: `${file.name}-${file.size}-${file.lastModified}-${Date.now()}-${index}`,
          url: imagem || pdf ? URL.createObjectURL(file) : '',
          imagem,
          pdf,
          nome: file.name,
          anexoId: null as number | null,
        },
      };
    });
    setLocais((atual) => [...atual, ...pares.map((par) => par.local)]);
    void (async () => {
      for (const par of pares) {
        const criado = await onAnexo(par.file);
        if (criado?.id) {
          setLocais((atual) =>
            atual.map((item) => (item.chave === par.local.chave ? { ...item, anexoId: criado.id } : item))
          );
        }
      }
    })();
  };

  const excluir = async (alvo: { chave?: string; nome: string; anexoId: number | null }) => {
    const id = alvo.anexoId ?? anexos.find((anexo) => anexo.nome === alvo.nome)?.id ?? null;
    if (id != null) await onExcluir(id);
    if (!alvo.chave) return;
    setLocais((atual) => {
      const item = atual.find((candidato) => candidato.chave === alvo.chave);
      if (item?.url) URL.revokeObjectURL(item.url);
      return atual.filter((candidato) => candidato.chave !== alvo.chave);
    });
  };

  const nomesLocais = new Set(locais.map((item) => item.nome));
  const salvosSemPreview = anexos.filter((anexo) => !nomesLocais.has(anexo.nome));

  return (
    <div>
      <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Anexos</span>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,image/*"
        className="hidden"
        disabled={!liberado || salvando}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          if (files.length > 0) escolher(files);
        }}
      />
      <button
        type="button"
        disabled={!liberado || salvando}
        onClick={() => inputRef.current?.click()}
        className="mt-1 flex w-full items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-700"
      >
        Adicionar arquivo
      </button>
      {!liberado ? (
        <p className="mt-1 text-xs text-slate-500">Grave a reprovação para anexar os arquivos.</p>
      ) : (
        <p className="mt-1 text-xs text-slate-500">Pode adicionar mais de um arquivo.</p>
      )}
      {locais.length > 0 || salvosSemPreview.length > 0 ? (
        <ul className="mt-2 space-y-3">
          {locais.map((item) => (
            <li key={item.chave}>
              <div className="mb-1 flex items-center justify-between gap-3">
                <p className="min-w-0 truncate text-xs text-slate-500">{item.nome}</p>
                <button
                  type="button"
                  disabled={!liberado || salvando}
                  onClick={() => void excluir(item)}
                  className="shrink-0 text-xs font-medium text-rose-600 hover:underline disabled:cursor-not-allowed disabled:opacity-50 dark:text-rose-300"
                >
                  Excluir
                </button>
              </div>
              {item.imagem ? (
                <img
                  src={item.url}
                  alt={item.nome}
                  className="max-h-52 w-full rounded-lg border border-slate-200 bg-slate-100 object-contain dark:border-slate-600 dark:bg-slate-900"
                />
              ) : null}
              {item.pdf ? (
                <iframe
                  src={item.url}
                  title={item.nome}
                  className="h-52 w-full rounded-lg border border-slate-200 bg-white dark:border-slate-600"
                />
              ) : null}
            </li>
          ))}
          {salvosSemPreview.map((anexo) => (
            <li key={anexo.id} className="flex items-center justify-between gap-3">
              <p className="min-w-0 truncate text-xs text-slate-500">{anexo.nome}</p>
              <button
                type="button"
                disabled={!liberado || salvando}
                onClick={() => void excluir({ nome: anexo.nome, anexoId: anexo.id })}
                className="shrink-0 text-xs font-medium text-rose-600 hover:underline disabled:cursor-not-allowed disabled:opacity-50 dark:text-rose-300"
              >
                Excluir
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function AvaliacaoFinalCard({
  avaliacao,
  qtdeConferida,
  unidade,
  salvando,
  podeVincularRnc,
  rncs,
  onEscolher,
  onAnexo,
  onExcluirAnexo,
  onVincularRnc,
  onReprovacaoIncompleta,
}: {
  avaliacao: RecebimentoAvaliacaoFinal;
  qtdeConferida: number;
  unidade: string | null;
  salvando: boolean;
  podeVincularRnc: boolean;
  rncs: RecebimentoRncDisponivel[];
  onEscolher: (codigo: CodigoAvaliacao, observacao: string, qtdeReprovada: number | null) => void;
  onAnexo: (file: File) => Promise<{ id: number; nome: string } | null | void>;
  onExcluirAnexo: (anexoId: number) => Promise<void>;
  onVincularRnc: (registroId: number) => void;
  onReprovacaoIncompleta?: (incompleta: boolean) => void;
}) {
  const pronta = avaliacao.sugestao != null;
  const [texto, setTexto] = useState(avaliacao.observacao ?? '');
  const [qtde, setQtde] = useState(avaliacao.qtdeReprovada != null ? String(avaliacao.qtdeReprovada) : '');
  const [avisoLocal, setAvisoLocal] = useState<string | null>(null);
  const [escolha, setEscolha] = useState<CodigoAvaliacao | null>(avaliacao.escolhida);
  const escolhaRef = useRef<CodigoAvaliacao | null>(avaliacao.escolhida);
  const ignorarBlur = useRef(false);
  useEffect(() => {
    setTexto(avaliacao.observacao ?? '');
  }, [avaliacao.observacao]);
  useEffect(() => {
    setQtde(avaliacao.qtdeReprovada != null ? String(avaliacao.qtdeReprovada) : '');
  }, [avaliacao.qtdeReprovada]);
  useEffect(() => {
    if (escolhaRef.current == null || escolhaRef.current === avaliacao.escolhida) {
      escolhaRef.current = avaliacao.escolhida;
      setEscolha(avaliacao.escolhida);
    }
  }, [avaliacao.escolhida]);
  const qtdeNumero = Number(String(qtde).replace(',', '.'));
  const qtdeValida = Number.isFinite(qtdeNumero) && qtdeNumero > 0 && qtdeNumero <= qtdeConferida + 0.0001;
  const opcoesQtde = useMemo(() => opcoesQuantidadeDocumento(qtdeConferida), [qtdeConferida]);
  const opcaoQtde =
    opcoesQtde.find((opcao) => {
      const valor = qtdeDaOpcao(opcao);
      return valor != null && Math.abs(valor - qtdeNumero) < 0.0001;
    }) ?? null;
  const unidadeTexto = unidade?.trim() ? ` ${unidade.trim()}` : '';
  const qtdeLiberada = qtdeValida ? qtdeConferida - qtdeNumero : null;
  const mostrandoReprovacao = escolha === 'reprovado';
  const reprovacaoIncompletaLocal =
    escolha === 'reprovado' &&
    (avaliacao.escolhida !== 'reprovado' || !texto.trim() || !qtdeValida);
  useEffect(() => {
    onReprovacaoIncompleta?.(reprovacaoIncompletaLocal);
  }, [onReprovacaoIncompleta, reprovacaoIncompletaLocal]);
  const marcar = (codigo: CodigoAvaliacao) => {
    escolhaRef.current = codigo;
    setEscolha(codigo);
  };
  const escolher = (codigo: CodigoAvaliacao) => {
    marcar(codigo);
    if (codigo !== 'reprovado') {
      setAvisoLocal(null);
      void onEscolher(codigo, texto, null);
      return;
    }
    if (!texto.trim() || !qtdeValida) {
      setAvisoLocal('Informe a quantidade reprovada e a observação. A quantidade não pode passar da conferida.');
      return;
    }
    setAvisoLocal(null);
    void onEscolher(codigo, texto, qtdeNumero);
  };
  return (
    <section className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-600 dark:bg-slate-900/60">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Avaliação final</h4>
        <p className="text-xs text-slate-400">{escolha && !reprovacaoIncompletaLocal ? 'Escolhida' : 'Pendente'}</p>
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
          const ativa = escolha === opcao.id;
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
              onMouseDown={() => {
                ignorarBlur.current = true;
              }}
              onClick={() => escolher(opcao.id)}
            >
              {opcao.rotulo}
              {sugerida ? <span className="ml-1 text-[11px] font-medium opacity-80">· sugerida</span> : null}
            </button>
          );
        })}
      </div>
      {mostrandoReprovacao ? (
        <div className="mt-3">
          <SingleSelectWithSearch
            label="Quantidade reprovada"
            placeholder="Selecione a quantidade…"
            options={opcoesQtde}
            value={opcaoQtde}
            onChange={(opcao) => {
              const escolhida = qtdeDaOpcao(opcao);
              setQtde(escolhida == null ? '' : String(escolhida));
              setAvisoLocal(null);
              if (escolha === 'reprovado' && escolhida != null && texto.trim()) {
                marcar('reprovado');
                onEscolher('reprovado', texto, escolhida);
              }
            }}
            labelClass="text-[11px] font-semibold uppercase tracking-wide text-slate-400"
            inputClass="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
            minWidth="0"
            fillContainer
            dropdownInFlow
            dropdownZIndex={10250}
            listMaxHeight="220px"
            clearable={false}
          />
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            {qtdeLiberada != null
              ? `${fmtQtde.format(qtdeNumero)}${unidadeTexto} não conforme, fica guardada. ${fmtQtde.format(qtdeLiberada)}${unidadeTexto} segue liberada.`
              : `A lista vai de 1 até ${fmtQtde.format(qtdeConferida)}${unidadeTexto} do documento. O restante fica liberado.`}
          </p>
        </div>
      ) : null}
      <label className="mt-3 block">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
          Observações{mostrandoReprovacao ? ' · obrigatória na reprovação' : ''}
        </span>
        <textarea
          className="mt-1 min-h-[4.5rem] w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
          value={texto}
          maxLength={1000}
          placeholder={mostrandoReprovacao ? 'Descreva o motivo da reprovação' : 'Opcional'}
          disabled={salvando}
          onChange={(e) => setTexto(e.target.value)}
          onBlur={() => {
            if (ignorarBlur.current) {
              ignorarBlur.current = false;
              return;
            }
            if (!escolha) return;
            if (escolha === 'reprovado') {
              if (!texto.trim() || !qtdeValida) return;
              if (
                avaliacao.escolhida === 'reprovado' &&
                texto.trim() === (avaliacao.observacao ?? '').trim() &&
                qtdeNumero === avaliacao.qtdeReprovada
              ) {
                return;
              }
              onEscolher('reprovado', texto, qtdeNumero);
              return;
            }
            if (avaliacao.escolhida === escolha && texto.trim() === (avaliacao.observacao ?? '').trim()) return;
            onEscolher(escolha, texto, null);
          }}
        />
      </label>
      {mostrandoReprovacao ? (
        <div className="mt-3 space-y-3 rounded-lg border border-rose-200 bg-white p-3 dark:border-rose-900 dark:bg-slate-800">
          <CampoAnexoReprovacao
            anexos={avaliacao.anexos ?? []}
            liberado={avaliacao.escolhida === 'reprovado'}
            salvando={salvando}
            onAnexo={onAnexo}
            onExcluir={onExcluirAnexo}
          />
          {podeVincularRnc ? (
            <label className="block">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">RNC</span>
              <select
                className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm dark:border-slate-600 dark:bg-slate-900"
                value={avaliacao.rncRegistroId ?? ''}
                disabled={salvando || avaliacao.escolhida !== 'reprovado'}
                onChange={(e) => {
                  const id = Number(e.target.value);
                  if (id > 0) onVincularRnc(id);
                }}
              >
                <option value="">{avaliacao.rncNumero ? avaliacao.rncNumero : 'Selecione a RNC…'}</option>
                {rncs.map((rnc) => (
                  <option key={rnc.id} value={rnc.id}>
                    {rnc.numero} · {rnc.statusLabel}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {avaliacao.rncNumero
                ? `RNC ${avaliacao.rncNumero} vinculada.`
                : 'A Qualidade vincula a RNC. Quem faz isso é quem recebe o e-mail da qualidade.'}
            </p>
          )}
          {avisoLocal ? <p className="text-sm text-rose-700 dark:text-rose-300">{avisoLocal}</p> : null}
        </div>
      ) : null}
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
  podeVincularRnc,
  rncs,
  onResponder,
  onEscolherAvaliacao,
  onAnexo,
  onExcluirAnexo,
  onVincularRnc,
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
  podeVincularRnc: boolean;
  rncs: RecebimentoRncDisponivel[];
  onResponder: (
    idItem: number,
    idCaracteristica: number,
    valor: string | null,
    conforme: boolean | null
  ) => Promise<void>;
  onEscolherAvaliacao: (
    idItem: number,
    avaliacao: CodigoAvaliacao,
    observacao: string,
    qtdeReprovada: number | null
  ) => Promise<void>;
  onAnexo: (idItem: number, file: File) => Promise<{ id: number; nome: string } | null | void>;
  onExcluirAnexo: (idItem: number, anexoId: number) => Promise<void>;
  onVincularRnc: (idItem: number, registroId: number) => Promise<void>;
  onConcluir: () => void;
}) {
  const conferidos = produtos.filter((p) => p.conferido);
  const [reprovacaoAberta, setReprovacaoAberta] = useState<Record<number, boolean>>({});
  if (!aberta || typeof document === 'undefined') return null;
  const porItem = new Map(inspecoes.map((item) => [item.idItem, item]));
  const pontos = conferidos.flatMap((produto) => porItem.get(produto.idItem)?.criterios ?? []);
  const respondidos = pontos.filter(criterioInspecaoRespondido).length;
  const total = pontos.length;
  const faltaAvaliacao = conferidos.some((produto) => {
    const item = porItem.get(produto.idItem);
    const criterios = item?.criterios ?? [];
    const avaliacao = avaliacaoDaTela(criterios, item?.avaliacao);
    return (
      (avaliacao?.sugestao != null && avaliacao.escolhida == null) ||
      reprovacaoIncompleta(avaliacao) ||
      reprovacaoAberta[produto.idItem] === true
    );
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
            <div className={conferidos.length > 1 ? 'space-y-3' : 'space-y-5'}>
              {conferidos.map((produto, indiceItem) => {
                const criterios = porItem.get(produto.idItem)?.criterios ?? [];
                const varios = conferidos.length > 1;
                const corpo = (
                  <>
                    {criterios.length === 0 ? (
                      <p className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600 dark:border-slate-600 dark:bg-slate-900/50 dark:text-slate-300">
                        Este material não tem características de inspeção no Nomus.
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
                          qtdeConferida={produto.qtdeInformada ?? 0}
                          unidade={produto.unidadeMedida}
                          salvando={salvandoChave === `avaliacao:${produto.idItem}`}
                          podeVincularRnc={podeVincularRnc}
                          rncs={rncs}
                          onEscolher={(codigo, observacao, qtdeReprovada) =>
                            void onEscolherAvaliacao(produto.idItem, codigo, observacao, qtdeReprovada)
                          }
                          onAnexo={(file) => onAnexo(produto.idItem, file)}
                          onExcluirAnexo={(anexoId) => onExcluirAnexo(produto.idItem, anexoId)}
                          onVincularRnc={(registroId) => void onVincularRnc(produto.idItem, registroId)}
                          onReprovacaoIncompleta={(incompleta) =>
                            setReprovacaoAberta((atual) =>
                              atual[produto.idItem] === incompleta
                                ? atual
                                : { ...atual, [produto.idItem]: incompleta }
                            )
                          }
                        />
                      );
                    })()}
                  </>
                );
                if (!varios) return <section key={produto.idItem}>{corpo}</section>;
                const pedidos = textoPedidos(produto);
                return (
                  <section
                    key={produto.idItem}
                    className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-600"
                  >
                    <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 border-b border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-600 dark:bg-slate-900/60">
                      <div className="flex min-w-0 items-start gap-3">
                        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-200 text-xs font-semibold text-slate-700 dark:bg-slate-700 dark:text-slate-100">
                          {indiceItem + 1}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {produto.codigoProduto ?? 'Item'}
                          </p>
                          <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">
                            {produto.descricaoProduto ?? '—'}
                          </p>
                        </div>
                      </div>
                      <dl className="flex shrink-0 gap-6">
                        <div>
                          <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Pedido</dt>
                          <dd className="text-sm font-medium text-slate-800 dark:text-slate-100">{pedidos.pedido}</dd>
                        </div>
                        <div>
                          <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                            Qtde pedida
                          </dt>
                          <dd className="text-sm font-medium text-slate-800 dark:text-slate-100">{pedidos.qtde}</dd>
                        </div>
                      </dl>
                    </header>
                    <div className="space-y-3 p-4">{corpo}</div>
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
                  ? 'Escolha a avaliação final. Na reprovação, informe a quantidade guardada e a observação.'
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
