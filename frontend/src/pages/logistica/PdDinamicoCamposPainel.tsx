import {
  CAMPOS_FILTRO_PADRAO,
  CAMPOS_LINHA_PADRAO,
  CAMPOS_PD_DINAMICO,
  type CampoPdDinamicoId,
} from '../../utils/pdDinamicoPivot';

type Papel = 'linha' | 'filtro' | 'oculto';

type Props = {
  linha: CampoPdDinamicoId[];
  filtro: CampoPdDinamicoId[];
  onChange: (linha: CampoPdDinamicoId[], filtro: CampoPdDinamicoId[]) => void;
  onRestaurar: () => void;
};

function papelDe(id: CampoPdDinamicoId, linha: CampoPdDinamicoId[], filtro: CampoPdDinamicoId[]): Papel {
  if (linha.includes(id)) return 'linha';
  if (filtro.includes(id)) return 'filtro';
  return 'oculto';
}

export default function PdDinamicoCamposPainel({ linha, filtro, onChange, onRestaurar }: Props) {
  const ocultos = CAMPOS_PD_DINAMICO.map((c) => c.id).filter((id) => !linha.includes(id) && !filtro.includes(id));
  const ordem = [...linha, ...filtro, ...ocultos];

  const definirPapel = (id: CampoPdDinamicoId, papel: Papel) => {
    const sem = (lista: CampoPdDinamicoId[]) => lista.filter((item) => item !== id);
    let novaLinha = sem(linha);
    let novoFiltro = sem(filtro);
    if (papel === 'linha') novaLinha = [...novaLinha, id];
    if (papel === 'filtro') novoFiltro = [...novoFiltro, id];
    if (novaLinha.length === 0) return;
    onChange(novaLinha, novoFiltro);
  };

  const mover = (id: CampoPdDinamicoId, direcao: -1 | 1) => {
    const lista = linha.includes(id) ? linha : filtro.includes(id) ? filtro : null;
    if (!lista) return;
    const indice = lista.indexOf(id);
    const destino = indice + direcao;
    if (destino < 0 || destino >= lista.length) return;
    const next = [...lista];
    const atual = next[indice];
    const outro = next[destino];
    if (!atual || !outro) return;
    next[indice] = outro;
    next[destino] = atual;
    if (linha.includes(id)) onChange(next, filtro);
    else onChange(linha, next);
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-700 dark:bg-slate-800">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">Campos</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Linha vira coluna da grade. Filtro entra na faixa abaixo dos cartões. Oculto fica de fora até você precisar.
          </p>
        </div>
        <button
          type="button"
          onClick={onRestaurar}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 dark:hover:bg-slate-600"
        >
          Restaurar padrão
        </button>
      </div>
      <ul className="grid gap-1.5 sm:grid-cols-2">
        {ordem.map((id) => {
          const campo = CAMPOS_PD_DINAMICO.find((c) => c.id === id);
          const papel = papelDe(id, linha, filtro);
          const lista = papel === 'linha' ? linha : papel === 'filtro' ? filtro : [];
          const indice = lista.indexOf(id);
          const unicoNaLinha = papel === 'linha' && linha.length === 1;
          return (
            <li
              key={id}
              className="flex items-center gap-2 rounded-lg border border-slate-200 px-2 py-1.5 dark:border-slate-700"
            >
              <span className="min-w-0 flex-1 truncate text-sm text-slate-800 dark:text-slate-100">
                {campo?.label ?? id}
              </span>
              <select
                aria-label={`Papel de ${campo?.label ?? id}`}
                value={papel}
                onChange={(e) => definirPapel(id, e.target.value as Papel)}
                className="rounded-md border border-slate-300 bg-white px-1.5 py-1 text-xs text-slate-800 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100"
              >
                <option value="linha">Linha</option>
                <option value="filtro" disabled={unicoNaLinha}>
                  Filtro
                </option>
                <option value="oculto" disabled={unicoNaLinha}>
                  Oculto
                </option>
              </select>
              <button
                type="button"
                disabled={papel === 'oculto' || indice <= 0}
                onClick={() => mover(id, -1)}
                className="rounded px-1.5 py-0.5 text-xs text-slate-600 hover:bg-slate-100 disabled:opacity-30 dark:text-slate-300 dark:hover:bg-slate-700"
                aria-label={`Subir ${campo?.label ?? id}`}
              >
                ↑
              </button>
              <button
                type="button"
                disabled={papel === 'oculto' || indice < 0 || indice >= lista.length - 1}
                onClick={() => mover(id, 1)}
                className="rounded px-1.5 py-0.5 text-xs text-slate-600 hover:bg-slate-100 disabled:opacity-30 dark:text-slate-300 dark:hover:bg-slate-700"
                aria-label={`Descer ${campo?.label ?? id}`}
              >
                ↓
              </button>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-[11px] text-slate-400 dark:text-slate-500">
        Padrão de linha: {CAMPOS_LINHA_PADRAO.length} campos. Padrão de filtro: {CAMPOS_FILTRO_PADRAO.length} campos.
      </p>
    </div>
  );
}
