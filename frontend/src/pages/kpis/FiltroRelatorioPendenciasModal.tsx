import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { OpcaoMotivoRelatorio } from './imprimirPendenciasDestinadas';

const btnPrimary =
  'inline-flex items-center gap-1.5 rounded-lg bg-primary-600 px-3 py-2 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-50';
const btnSecondary =
  'inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50';

type FiltroRelatorioPendenciasModalProps = {
  aberto: boolean;
  opcoes: OpcaoMotivoRelatorio[];
  imprimindo: boolean;
  onClose: () => void;
  onImprimir: (motivos: string[]) => void;
};

function textoQuantidade(quantidade: number): string {
  return quantidade === 1 ? '1 nota' : `${quantidade} notas`;
}

export default function FiltroRelatorioPendenciasModal({
  aberto,
  opcoes,
  imprimindo,
  onClose,
  onImprimir,
}: FiltroRelatorioPendenciasModalProps) {
  const [selecionados, setSelecionados] = useState<string[]>([]);

  useEffect(() => {
    if (aberto) setSelecionados(opcoes.map((opcao) => opcao.chave));
  }, [aberto, opcoes]);

  if (!aberto || typeof document === 'undefined') return null;

  const todos = opcoes.length > 0 && selecionados.length === opcoes.length;
  const algum = selecionados.length > 0 && !todos;

  function alternar(chave: string) {
    setSelecionados((atual) =>
      atual.includes(chave) ? atual.filter((item) => item !== chave) : [...atual, chave],
    );
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[10060] flex items-center justify-center bg-slate-900/55 p-4"
      role="presentation"
      onClick={() => !imprimindo && onClose()}
    >
      <div
        className="flex max-h-[min(32rem,calc(100vh-2rem))] w-full max-w-lg flex-col rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-600 dark:bg-slate-800"
        role="dialog"
        aria-modal="true"
        aria-labelledby="filtro-relatorio-pendencias-titulo"
        onClick={(evento) => evento.stopPropagation()}
      >
        <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-600">
          <h3 id="filtro-relatorio-pendencias-titulo" className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Imprimir relatório
          </h3>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Escolha por que a nota está parada. Pode marcar várias ou todas.
          </p>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
          <label className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 hover:bg-slate-50 dark:hover:bg-slate-700/60">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-slate-300"
              checked={todos}
              ref={(el) => {
                if (el) el.indeterminate = algum;
              }}
              onChange={() => setSelecionados(todos ? [] : opcoes.map((opcao) => opcao.chave))}
            />
            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">Selecionar todos</span>
          </label>
          <ul className="mt-1 space-y-0.5 border-t border-slate-200 pt-2 dark:border-slate-600">
            {opcoes.map((opcao) => (
              <li key={opcao.chave}>
                <label className="flex cursor-pointer items-start gap-3 rounded-lg px-2 py-2 hover:bg-slate-50 dark:hover:bg-slate-700/60">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 rounded border-slate-300"
                    checked={selecionados.includes(opcao.chave)}
                    onChange={() => alternar(opcao.chave)}
                  />
                  <span className="min-w-0 flex-1 text-sm text-slate-800 dark:text-slate-100">{opcao.chave}</span>
                  <span className="shrink-0 text-xs text-slate-500 dark:text-slate-400">
                    {textoQuantidade(opcao.quantidade)}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3 dark:border-slate-600">
          <button type="button" className={btnSecondary} disabled={imprimindo} onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className={btnPrimary}
            disabled={imprimindo || selecionados.length === 0}
            onClick={() => onImprimir(selecionados)}
          >
            {imprimindo ? 'Imprimindo…' : 'Imprimir'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
