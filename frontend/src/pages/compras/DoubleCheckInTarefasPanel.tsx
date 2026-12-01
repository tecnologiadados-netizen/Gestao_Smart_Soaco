import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Plus, Send, Trash2, X } from 'lucide-react';
import {
  criarDoubleCheckInTarefa,
  fetchDoubleCheckInTarefas,
  fetchDoubleCheckInTarefaSugestoes,
  fetchDoubleCheckInTarefaUsuarios,
  type DoubleCheckInTarefaItem,
  type DoubleCheckInTarefaSugestaoNota,
  type DoubleCheckInTarefaUsuario,
} from '../../api/compras';
import { PLACEHOLDER_BUSCA_TEXTO_LIVRE, criarMatcherTextoLivre } from '../../utils/textoLivreBusca';

const inputClass =
  'rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-800 dark:text-slate-100';
const labelClass = 'block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1';
const btnPrimary =
  'inline-flex items-center gap-1.5 rounded-lg bg-primary-600 px-3 py-2 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-50';
const btnSecondary =
  'inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50';

type LinhaDraft = {
  key: string;
  numeroNf: string;
  nomeFornecedor: string;
  valorTotal: number | null;
  lancada: boolean;
  gerarContasPagar: '' | 'sim' | 'nao';
  observacao: string;
};

function linhaVazia(): LinhaDraft {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    numeroNf: '',
    nomeFornecedor: '',
    valorTotal: null,
    lancada: false,
    gerarContasPagar: '',
    observacao: '',
  };
}

function normNumeroNf(valor: string): string {
  return valor.replace(/\D/g, '').replace(/^0+/, '');
}

function fmtMoeda(valor: number | null | undefined): string {
  if (valor == null || !Number.isFinite(valor)) return '';
  return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function fmtQuando(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('pt-BR');
}

function fmtDataCurta(ymd: string | null): string {
  if (!ymd) return '';
  const [y, m, d] = ymd.slice(0, 10).split('-');
  if (!y || !m || !d) return ymd;
  return `${d}/${m}/${y}`;
}

function CampoSugestaoNota({
  value,
  lancada,
  onChange,
  onNota,
}: {
  value: string;
  lancada: boolean;
  onChange: (numero: string) => void;
  onNota: (nota: DoubleCheckInTarefaSugestaoNota) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const onNotaRef = useRef(onNota);
  onNotaRef.current = onNota;
  const [aberto, setAberto] = useState(false);
  const [sugestoes, setSugestoes] = useState<DoubleCheckInTarefaSugestaoNota[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [box, setBox] = useState<{ top: number; left: number; width: number } | null>(null);

  const posicionar = useCallback(() => {
    const el = inputRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setBox({ top: r.bottom + 4, left: r.left, width: Math.max(r.width, 280) });
  }, []);

  useEffect(() => {
    if (!aberto) return;
    const q = value.trim();
    if (q.length < 1) {
      setSugestoes([]);
      setBuscando(false);
      setErro(null);
      return;
    }
    let cancelado = false;
    setBuscando(true);
    const timer = window.setTimeout(() => {
      void fetchDoubleCheckInTarefaSugestoes(q).then((r) => {
        if (cancelado) return;
        setSugestoes(r.notas);
        setErro(r.erro ?? null);
        setBuscando(false);
        const alvo = normNumeroNf(q);
        const exata = alvo ? r.notas.find((nota) => normNumeroNf(nota.numero) === alvo) : undefined;
        if (exata) onNotaRef.current(exata);
      });
    }, 250);
    return () => {
      cancelado = true;
      window.clearTimeout(timer);
    };
  }, [aberto, value]);

  useEffect(() => {
    if (!aberto) return;
    posicionar();
    const atualizar = () => posicionar();
    window.addEventListener('scroll', atualizar, true);
    window.addEventListener('resize', atualizar);
    return () => {
      window.removeEventListener('scroll', atualizar, true);
      window.removeEventListener('resize', atualizar);
    };
  }, [aberto, value, posicionar]);

  const escolher = (nota: DoubleCheckInTarefaSugestaoNota) => {
    onNotaRef.current(nota);
    setAberto(false);
  };

  return (
    <>
      <input
        ref={inputRef}
        className={`${inputClass} w-full ${lancada ? 'border-amber-500 dark:border-amber-400' : ''}`}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setAberto(true);
        }}
        onFocus={() => setAberto(true)}
        onBlur={() => window.setTimeout(() => setAberto(false), 160)}
        placeholder="Número ou fornecedor"
        aria-label="Número da nota fiscal"
        aria-autocomplete="list"
        aria-expanded={aberto}
        autoComplete="off"
      />
      {lancada ? (
        <p className="mt-1 text-xs font-semibold text-amber-700 dark:text-amber-300">Já lançada</p>
      ) : null}
      {aberto && value.trim() && box
        ? createPortal(
            <ul
              className="max-h-56 overflow-auto rounded-lg border border-slate-200 bg-white py-1 shadow-xl dark:border-slate-600 dark:bg-slate-800"
              style={{ position: 'fixed', top: box.top, left: box.left, width: box.width, zIndex: 80 }}
              role="listbox"
            >
              {buscando ? (
                <li className="px-3 py-2 text-sm text-slate-500">Buscando…</li>
              ) : erro ? (
                <li className="px-3 py-2 text-sm text-rose-600">{erro}</li>
              ) : sugestoes.length === 0 ? (
                <li className="px-3 py-2 text-sm text-slate-500">Nenhuma nota destinada com esse filtro.</li>
              ) : (
                sugestoes.map((nota) => (
                  <li key={`${nota.id}-${nota.numero}`}>
                    <button
                      type="button"
                      className="flex w-full flex-col px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-slate-700"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => escolher(nota)}
                    >
                      <span className="flex items-center gap-2 text-sm font-medium text-slate-800 dark:text-slate-100">
                        <span>{nota.numero}</span>
                        {nota.lancada ? (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
                            Já lançada
                          </span>
                        ) : null}
                      </span>
                      <span className="truncate text-xs text-slate-500">
                        {[nota.nomeFornecedor, fmtMoeda(nota.valorTotal), fmtDataCurta(nota.dataEmissao)]
                          .filter(Boolean)
                          .join(' · ') || '—'}
                      </span>
                    </button>
                  </li>
                ))
              )}
            </ul>,
            document.body
          )
        : null}
    </>
  );
}

function ListaEmails({
  titulo,
  usuarios,
  ids,
  onToggle,
}: {
  titulo: string;
  usuarios: DoubleCheckInTarefaUsuario[];
  ids: number[];
  onToggle: (id: number) => void;
}) {
  const [busca, setBusca] = useState('');
  const match = criarMatcherTextoLivre(busca);
  const porId = useMemo(() => new Map(usuarios.map((u) => [u.id, u])), [usuarios]);
  const selecionados = ids
    .map((id) => porId.get(id))
    .filter((u): u is DoubleCheckInTarefaUsuario => Boolean(u));
  const escolhidos = new Set(ids);
  const filtrados = usuarios.filter(
    (u) =>
      !escolhidos.has(u.id) &&
      (!busca.trim() || match(u.nome ?? '') || match(u.login) || match(u.email ?? ''))
  );
  return (
    <div className="min-w-0 flex-1">
      <label className={labelClass}>{titulo}</label>
      <div className="mb-2 rounded-lg border border-slate-300 bg-white px-2 py-2 dark:border-slate-600 dark:bg-slate-800">
        {selecionados.length > 0 ? (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {selecionados.map((u) => {
              const nome = u.nome?.trim() || u.login;
              return (
                <span
                  key={u.id}
                  className="inline-flex max-w-full items-center gap-1.5 rounded-md bg-primary-100 px-2 py-1 text-xs font-medium text-primary-900 dark:bg-primary-900/50 dark:text-primary-100"
                >
                  <span className="truncate">{nome}</span>
                  <span className="truncate font-normal text-primary-800/80 dark:text-primary-200/80">{u.email}</span>
                  <button
                    type="button"
                    className="rounded p-0.5 text-primary-800 hover:bg-primary-200 dark:text-primary-100 dark:hover:bg-primary-800"
                    aria-label={`Retirar ${nome}`}
                    onClick={() => onToggle(u.id)}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </span>
              );
            })}
          </div>
        ) : null}
        <input
          className="w-full bg-transparent px-1 py-1 text-sm text-slate-800 outline-none placeholder:text-slate-400 dark:text-slate-100"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder={selecionados.length > 0 ? 'Buscar outro…' : PLACEHOLDER_BUSCA_TEXTO_LIVRE}
          aria-label={`Buscar ${titulo}`}
        />
      </div>
      <ul className="max-h-48 space-y-1 overflow-auto rounded-lg border border-slate-200 p-2 dark:border-slate-700">
        {filtrados.length === 0 ? (
          <li className="px-2 py-1 text-sm text-slate-500">
            {usuarios.length === 0 ? 'Nenhum usuário com e-mail.' : 'Nenhum usuário para adicionar.'}
          </li>
        ) : (
          filtrados.map((u) => (
            <li key={u.id}>
              <label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800">
                <input type="checkbox" className="h-4 w-4" checked={false} onChange={() => onToggle(u.id)} />
                <span>
                  {u.nome?.trim() || u.login}
                  <span className="ml-2 text-xs text-slate-400">{u.email}</span>
                </span>
              </label>
            </li>
          ))
        )}
      </ul>
    </div>
  );
}

type Aba = 'pendente' | 'concluida';

export default function DoubleCheckInTarefasPanel({
  podeListar,
  podeCriar,
}: {
  podeListar: boolean;
  podeCriar: boolean;
}) {
  const [aba, setAba] = useState<Aba>('pendente');
  const [itens, setItens] = useState<DoubleCheckInTarefaItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [erroLista, setErroLista] = useState<string | null>(null);
  const [linhas, setLinhas] = useState<LinhaDraft[]>([linhaVazia()]);
  const [usuarios, setUsuarios] = useState<DoubleCheckInTarefaUsuario[]>([]);
  const [destIds, setDestIds] = useState<number[]>([]);
  const [copiaIds, setCopiaIds] = useState<number[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [erroEnvio, setErroEnvio] = useState<string | null>(null);
  const [avisoEmail, setAvisoEmail] = useState<string | null>(null);
  const [okEnvio, setOkEnvio] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    if (!podeListar) return;
    setLoading(true);
    setErroLista(null);
    try {
      const r = await fetchDoubleCheckInTarefas();
      if (r.erro) {
        setErroLista(r.erro);
        setItens([]);
        return;
      }
      setItens(r.itens);
    } finally {
      setLoading(false);
    }
  }, [podeListar]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  useEffect(() => {
    if (!podeCriar) return;
    void fetchDoubleCheckInTarefaUsuarios().then((r) => {
      if (!r.erro) setUsuarios(r.usuarios);
    });
  }, [podeCriar]);

  const visiveis = useMemo(
    () => itens.filter((item) => item.status === aba),
    [itens, aba]
  );
  const comEmail = useMemo(
    () => usuarios.filter((u) => Boolean(u.email?.includes('@'))),
    [usuarios]
  );

  const atualizarLinha = (key: string, patch: Partial<LinhaDraft>) => {
    setLinhas((prev) => prev.map((linha) => (linha.key === key ? { ...linha, ...patch } : linha)));
  };

  const enviar = async () => {
    setErroEnvio(null);
    setAvisoEmail(null);
    setOkEnvio(null);
    const preenchidas = linhas.filter(
      (linha) => linha.numeroNf.trim() || linha.gerarContasPagar || linha.observacao.trim()
    );
    if (preenchidas.length === 0) {
      setErroEnvio('Informe ao menos uma nota fiscal.');
      return;
    }
    if (preenchidas.some((linha) => !linha.numeroNf.trim() || !linha.gerarContasPagar)) {
      setErroEnvio('Cada linha precisa do número da nota e de Sim ou Não em contas a pagar.');
      return;
    }
    if (destIds.length === 0) {
      setErroEnvio('Selecione quem recebe o e-mail.');
      return;
    }
    setEnviando(true);
    try {
      const r = await criarDoubleCheckInTarefa({
        itens: preenchidas.map((linha) => ({
          numeroNf: linha.numeroNf.trim(),
          nomeFornecedor: linha.nomeFornecedor.trim() || null,
          valorTotal: linha.valorTotal,
          gerarContasPagar: linha.gerarContasPagar === 'sim',
          observacao: linha.observacao.trim(),
        })),
        usuarioIds: destIds,
        copiaIds,
      });
      if (!r.ok || r.erro) {
        setErroEnvio(r.erro ?? 'Não foi possível gravar a tarefa.');
        return;
      }
      setLinhas([linhaVazia()]);
      setDestIds([]);
      setCopiaIds([]);
      setOkEnvio('Tarefa gravada. As notas ficam pendentes até a conferência da pré-entrada.');
      if (r.emailErro) setAvisoEmail(`A tarefa foi gravada, mas o e-mail não saiu: ${r.emailErro}`);
      setAba('pendente');
      await carregar();
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="space-y-4">
      {podeCriar ? (
        <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900/40">
          <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">Nova tarefa</h3>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Informe as notas, se gera contas a pagar e a observação. Fornecedor e valor vêm da nota destinada ao escolher o número. O e-mail leva esse resumo para quem você selecionar.
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[58rem] text-sm">
              <thead>
                <tr className="text-left text-[11px] font-medium uppercase tracking-wide text-slate-500">
                  <th className="px-2 py-2">Nota fiscal</th>
                  <th className="px-2 py-2">Fornecedor</th>
                  <th className="px-2 py-2">Valor total</th>
                  <th className="px-2 py-2">Gerar contas a pagar</th>
                  <th className="px-2 py-2">Observação</th>
                  <th className="w-10 px-2 py-2" />
                </tr>
              </thead>
              <tbody>
                {linhas.map((linha) => (
                  <tr key={linha.key} className="border-t border-slate-100 dark:border-slate-800">
                    <td className="px-2 py-2 align-top">
                      <CampoSugestaoNota
                        value={linha.numeroNf}
                        lancada={linha.lancada}
                        onChange={(numeroNf) =>
                          atualizarLinha(linha.key, {
                            numeroNf,
                            nomeFornecedor: '',
                            valorTotal: null,
                            lancada: false,
                          })
                        }
                        onNota={(nota) =>
                          atualizarLinha(linha.key, {
                            numeroNf: nota.numero,
                            nomeFornecedor: nota.nomeFornecedor ?? '',
                            valorTotal: nota.valorTotal,
                            lancada: nota.lancada === true,
                          })
                        }
                      />
                    </td>
                    <td className="px-2 py-2 align-top">
                      <input
                        className={`${inputClass} w-full min-w-[12rem] bg-slate-50 text-slate-600 dark:bg-slate-900/60 dark:text-slate-300`}
                        value={linha.nomeFornecedor}
                        readOnly
                        tabIndex={-1}
                        placeholder="Ao selecionar a nota"
                        aria-label="Fornecedor da nota"
                      />
                    </td>
                    <td className="px-2 py-2 align-top">
                      <input
                        className={`${inputClass} w-full min-w-[8rem] bg-slate-50 tabular-nums text-slate-600 dark:bg-slate-900/60 dark:text-slate-300`}
                        value={fmtMoeda(linha.valorTotal)}
                        readOnly
                        tabIndex={-1}
                        placeholder="Ao selecionar a nota"
                        aria-label="Valor total da nota"
                      />
                    </td>
                    <td className="px-2 py-2 align-top">
                      <select
                        className={`${inputClass} w-full`}
                        value={linha.gerarContasPagar}
                        onChange={(e) =>
                          atualizarLinha(linha.key, {
                            gerarContasPagar: e.target.value as LinhaDraft['gerarContasPagar'],
                          })
                        }
                        aria-label="Gerar contas a pagar"
                      >
                        <option value="">Selecione</option>
                        <option value="sim">Sim</option>
                        <option value="nao">Não</option>
                      </select>
                    </td>
                    <td className="px-2 py-2 align-top">
                      <input
                        className={`${inputClass} w-full`}
                        value={linha.observacao}
                        onChange={(e) => atualizarLinha(linha.key, { observacao: e.target.value })}
                        placeholder="Observação"
                        aria-label="Observação"
                      />
                    </td>
                    <td className="px-2 py-2 align-top">
                      <button
                        type="button"
                        className="rounded-md p-2 text-slate-400 hover:bg-slate-100 hover:text-rose-600 dark:hover:bg-slate-800"
                        aria-label="Remover linha"
                        disabled={linhas.length === 1}
                        onClick={() => setLinhas((prev) => prev.filter((l) => l.key !== linha.key))}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            type="button"
            className={`${btnSecondary} mt-2`}
            onClick={() => setLinhas((prev) => [...prev, linhaVazia()])}
          >
            <Plus className="h-4 w-4" />
            Adicionar nota
          </button>

          <div className="mt-4 flex flex-col gap-4 lg:flex-row">
            <ListaEmails
              titulo="Enviar e-mail para"
              usuarios={comEmail}
              ids={destIds}
              onToggle={(id) => {
                setDestIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
                setCopiaIds((prev) => prev.filter((item) => item !== id));
              }}
            />
            <ListaEmails
              titulo="Cópia"
              usuarios={comEmail}
              ids={copiaIds}
              onToggle={(id) => {
                setCopiaIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
                setDestIds((prev) => prev.filter((item) => item !== id));
              }}
            />
          </div>

          {erroEnvio ? (
            <p className="mt-3 text-sm text-rose-600" role="alert">
              {erroEnvio}
            </p>
          ) : null}
          {okEnvio ? <p className="mt-3 text-sm text-emerald-700 dark:text-emerald-300">{okEnvio}</p> : null}
          {avisoEmail ? (
            <p className="mt-2 text-sm text-amber-700 dark:text-amber-300" role="alert">
              {avisoEmail}
            </p>
          ) : null}
          <button type="button" className={`${btnPrimary} mt-3`} disabled={enviando} onClick={() => void enviar()}>
            <Send className="h-4 w-4" />
            {enviando ? 'Enviando…' : 'Enviar'}
          </button>
        </section>
      ) : null}

      {podeListar ? (
        <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900/40">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
            <button
              type="button"
              className={aba === 'pendente' ? btnPrimary : btnSecondary}
              onClick={() => setAba('pendente')}
            >
              Pendentes
            </button>
            <button
              type="button"
              className={aba === 'concluida' ? btnPrimary : btnSecondary}
              onClick={() => setAba('concluida')}
            >
              Concluídas
            </button>
            {loading ? <span className="text-xs text-slate-400">Carregando…</span> : null}
          </div>
          {erroLista ? (
            <p className="px-4 py-3 text-sm text-rose-600" role="alert">
              {erroLista}
            </p>
          ) : null}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[48rem] text-sm">
              <thead className="bg-[#f3f4f6] text-left text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:bg-[#141414] dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2">Nota</th>
                  <th className="px-4 py-2">Fornecedor</th>
                  <th className="px-4 py-2">Valor</th>
                  <th className="px-4 py-2">Contas a pagar</th>
                  <th className="px-4 py-2">Observação</th>
                  <th className="px-4 py-2">Registrado</th>
                  <th className="px-4 py-2">Destinatários</th>
                  {aba === 'concluida' ? <th className="px-4 py-2">Baixa</th> : null}
                </tr>
              </thead>
              <tbody>
                {visiveis.length === 0 ? (
                  <tr>
                    <td colSpan={aba === 'concluida' ? 8 : 7} className="px-4 py-8 text-center text-slate-500">
                      {aba === 'pendente' ? 'Nenhuma tarefa pendente.' : 'Nenhuma tarefa concluída.'}
                    </td>
                  </tr>
                ) : (
                  visiveis.map((item) => (
                    <tr key={item.id} className="border-t border-slate-100 dark:border-slate-800">
                      <td className="px-4 py-3 font-medium tabular-nums text-slate-800 dark:text-slate-100">
                        {item.numeroNf}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{item.nomeFornecedor?.trim() || '—'}</td>
                      <td className="px-4 py-3 tabular-nums text-slate-600 dark:text-slate-300">
                        {fmtMoeda(item.valorTotal) || '—'}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-md px-2 py-1 text-xs font-semibold ${
                            item.gerarContasPagar
                              ? 'bg-sky-100 text-sky-800 dark:bg-sky-950/50 dark:text-sky-200'
                              : 'bg-amber-100 text-amber-900 dark:bg-amber-950/40 dark:text-amber-100'
                          }`}
                        >
                          {item.gerarContasPagar ? 'Gerar' : 'Não gerar'}
                        </span>
                      </td>
                      <td className="max-w-xs px-4 py-3 text-slate-600 dark:text-slate-300">
                        {item.observacao?.trim() || '—'}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                        <div>{item.criadoPor}</div>
                        <div className="text-xs text-slate-400">{fmtQuando(item.criadoEm)}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                        <div>{item.destinatarios.join(', ') || '—'}</div>
                        {(item.copias ?? []).length > 0 ? (
                          <div className="text-xs text-slate-400">Cópia: {item.copias.join(', ')}</div>
                        ) : null}
                      </td>
                      {aba === 'concluida' ? (
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                          <div>{item.concluidoPor ?? '—'}</div>
                          <div className="text-xs text-slate-400">
                            {fmtQuando(item.concluidoEm)}
                            {item.idDocumentoEstoque ? ` · doc ${item.idDocumentoEstoque}` : ''}
                          </div>
                        </td>
                      ) : null}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}
