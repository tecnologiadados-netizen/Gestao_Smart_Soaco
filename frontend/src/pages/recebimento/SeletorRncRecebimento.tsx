import { useMemo } from 'react';
import SingleSelectWithSearch, { type OptionItem } from '../../components/SingleSelectWithSearch';
import type { RecebimentoRncDisponivel } from '../../api/recebimento';

export default function SeletorRncRecebimento({
  rncs,
  value,
  onChange,
  disabled = false,
  label = 'RNC em andamento',
}: {
  rncs: RecebimentoRncDisponivel[];
  value: number | '';
  onChange: (id: number | '') => void;
  disabled?: boolean;
  label?: string;
}) {
  const options = useMemo<OptionItem[]>(
    () =>
      rncs.map((rnc) => ({
        id: rnc.id,
        nome: rnc.numero,
        descricao: rnc.statusLabel,
      })),
    [rncs]
  );
  const selecionada = options.find((opcao) => opcao.id === value) ?? null;

  return (
    <div className={disabled ? 'pointer-events-none opacity-60' : undefined}>
      <SingleSelectWithSearch
        label={label}
        placeholder="Pesquisar RNC…"
        options={options}
        value={selecionada}
        onChange={(opcao) => onChange(opcao?.id ?? '')}
        labelClass="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1"
        inputClass="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
        minWidth="0"
        fillContainer
        dropdownInFlow
        dropdownZIndex={10150}
        listMaxHeight="220px"
        clearable
      />
      {rncs.length === 0 ? (
        <p className="mt-1 text-xs text-slate-500">Não há RNC em andamento.</p>
      ) : null}
    </div>
  );
}
