import { useEffect, useState } from 'react';
import {
  BANDEIRAS_TAXA,
  PRODUTOS_TAXA,
  ROTULO_BANDEIRA,
  ROTULO_PRODUTO,
  type TaxasCartao,
} from '../../utils/conciliacaoCartoesTaxa';

function pctParaInput(v: number | null): string {
  if (v == null) return '';
  return v.toFixed(2).replace('.', ',');
}

function inputParaPct(v: string): number | null | typeof Number.NaN {
  const t = v.trim();
  if (!t || t === '-') return null;
  const n = Number(t.replace(',', '.'));
  if (!Number.isFinite(n) || n < 0 || n > 100) return Number.NaN;
  return Math.round(n * 1000) / 1000;
}

export default function ConciliacaoCartoesTaxasModal({
  aberto,
  taxas,
  salvando,
  onClose,
  onSalvar,
}: {
  aberto: boolean;
  taxas: TaxasCartao | null;
  salvando: boolean;
  onClose: () => void;
  onSalvar: (taxas: TaxasCartao) => Promise<void>;
}) {
  const [rascunho, setRascunho] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!aberto || !taxas) return;
    const next: Record<string, string> = {};
    for (const produto of PRODUTOS_TAXA) {
      for (const bandeira of BANDEIRAS_TAXA) {
        next[`${produto}:${bandeira}`] = pctParaInput(taxas.tabela[produto][bandeira]);
      }
    }
    setRascunho(next);
    setErro(null);
  }, [aberto, taxas]);

  if (!aberto) return null;

  async function salvar() {
    if (!taxas) return;
    const tabela = structuredClone(taxas.tabela);
    for (const produto of PRODUTOS_TAXA) {
      for (const bandeira of BANDEIRAS_TAXA) {
        const pct = inputParaPct(rascunho[`${produto}:${bandeira}`] ?? '');
        if (Number.isNaN(pct)) {
          setErro(`Taxa inválida em ${ROTULO_PRODUTO[produto]} / ${ROTULO_BANDEIRA[bandeira]}.`);
          return;
        }
        tabela[produto][bandeira] = pct;
      }
    }
    setErro(null);
    await onSalvar({ vigencia: 'promocional', tabela, atualizadoEm: taxas.atualizadoEm });
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/40 p-3" onClick={onClose}>
      <div
        className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl bg-white shadow-xl dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-700">
          <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">Taxas promocionais Cielo</h2>
          <p className="mt-1 text-xs text-slate-500">
            Percentual por produto e bandeira. Taxas com incentivo, válidas ao atingir R$ 100.000,00/mês. Amex débito fica
            sem taxa, como na tabela.
          </p>
        </div>
        <div className="overflow-auto px-4 py-3">
          <table className="min-w-full text-left text-xs">
            <thead className="sticky top-0 bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500 dark:bg-slate-800">
              <tr>
                <th className="px-2 py-2">Produto</th>
                {BANDEIRAS_TAXA.map((b) => (
                  <th key={b} className="px-2 py-2">
                    {ROTULO_BANDEIRA[b]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {PRODUTOS_TAXA.map((produto) => (
                <tr key={produto} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="px-2 py-1.5 font-medium text-slate-700 dark:text-slate-200">{ROTULO_PRODUTO[produto]}</td>
                  {BANDEIRAS_TAXA.map((bandeira) => (
                    <td key={bandeira} className="px-2 py-1">
                      <input
                        value={rascunho[`${produto}:${bandeira}`] ?? ''}
                        onChange={(e) =>
                          setRascunho((atual) => ({ ...atual, [`${produto}:${bandeira}`]: e.target.value }))
                        }
                        inputMode="decimal"
                        placeholder="—"
                        className="w-[72px] rounded-md border border-slate-300 bg-white px-2 py-1 text-right text-sm dark:border-slate-600 dark:bg-slate-800"
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {erro ? <p className="mt-2 text-sm text-rose-700">{erro}</p> : null}
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-200 px-4 py-3 dark:border-slate-700">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700"
          >
            Fechar
          </button>
          <button
            type="button"
            disabled={salvando || !taxas}
            onClick={() => void salvar()}
            className="rounded-lg bg-teal-700 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-60"
          >
            {salvando ? 'Salvando…' : 'Salvar taxas'}
          </button>
        </div>
      </div>
    </div>
  );
}
