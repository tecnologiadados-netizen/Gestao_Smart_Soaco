import { useState, useRef, useEffect, useMemo, useId } from 'react';
import { CLASSE_INPUT_BUSCA_DROPDOWN, criarPropsInputBuscaDropdown } from '../utils/inputBuscaDropdown';
import { criarMatcherTextoLivre } from '../utils/textoLivreBusca';

export interface OptionItem {
  id: number;
  nome: string;
  descricao?: string | null;
  /** Chave única na lista quando `id` pode repetir entre tipos diferentes. */
  uniqueKey?: string;
  /** Dados extras (ex.: tipo de vínculo na finalização da coleta). */
  meta?: Record<string, unknown>;
}

export interface SingleSelectWithSearchProps {
  label: string;
  placeholder?: string;
  options: OptionItem[];
  value: OptionItem | null;
  onChange: (value: OptionItem | null) => void;
  labelClass: string;
  inputClass: string;
  minWidth?: string;
  /** Se true, limpa a seleção ao clicar no mesmo item. */
  clearable?: boolean;
  /** @deprecated Preferir onSearchAsync — busca no servidor com estado no pai. */
  onSearchChange?: (term: string) => void;
  /** @deprecated Usar com onSearchAsync interno. */
  searchLoading?: boolean;
  /** Busca assíncrona (typeahead) — opções e loading ficam no componente. */
  onSearchAsync?: (term: string) => Promise<OptionItem[]>;
  /** Mínimo de caracteres para busca no servidor (padrão: 2 quando há busca async). */
  minSearchChars?: number;
  /** Altura máxima da área da lista (ex: "180px"). */
  listMaxHeight?: string;
  /** z-index do painel dropdown (útil dentro de modais). */
  dropdownZIndex?: number;
  /** Ocupa 100% da largura do pai (grades/modais). */
  fillContainer?: boolean;
  /** Abre a lista no fluxo (não sobrepõe). Evita corte em modais com rolagem. */
  dropdownInFlow?: boolean;
  /** Permite arrastar para redimensionar a lista e exibe o texto completo das opções. */
  dropdownRedimensionavel?: boolean;
  searchPlaceholder?: string;
}

const SEARCH_DEBOUNCE_MS = 350;

function optionKey(opt: OptionItem): string {
  return opt.uniqueKey ?? String(opt.id);
}

export default function SingleSelectWithSearch({
  label,
  placeholder = 'Selecione...',
  options,
  value,
  onChange,
  labelClass,
  inputClass,
  minWidth = '260px',
  clearable = true,
  onSearchChange,
  searchLoading = false,
  onSearchAsync,
  minSearchChars,
  listMaxHeight = '180px',
  dropdownZIndex = 200,
  fillContainer = false,
  dropdownInFlow = false,
  dropdownRedimensionavel = false,
  searchPlaceholder = 'Pesquisar...',
}: SingleSelectWithSearchProps) {
  const buscaServidor = Boolean(onSearchAsync ?? onSearchChange);
  const minCharsBusca = minSearchChars ?? (buscaServidor ? 2 : 0);
  const inputId = useId();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [buscaEditavel, setBuscaEditavel] = useState(false);
  const [asyncOptions, setAsyncOptions] = useState<OptionItem[]>([]);
  const [asyncLoading, setAsyncLoading] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [tamanhoDropdown, setTamanhoDropdown] = useState<{ largura: number; altura: number } | null>(null);
  const arrasteRef = useRef<{
    pointerId: number;
    x: number;
    y: number;
    largura: number;
    altura: number;
  } | null>(null);
  const inputSearchRef = useRef<HTMLInputElement>(null);
  const onSearchChangeRef = useRef(onSearchChange);
  onSearchChangeRef.current = onSearchChange;
  const onSearchAsyncRef = useRef(onSearchAsync);
  onSearchAsyncRef.current = onSearchAsync;

  const propsBusca = criarPropsInputBuscaDropdown(() => setBuscaEditavel(true), {
    id: inputId,
    readOnly: !buscaEditavel,
  });

  const listOptions = useMemo(() => {
    if (onSearchAsync) {
      const merged = new Map<string, OptionItem>();
      for (const o of asyncOptions) merged.set(optionKey(o), o);
      if (value) merged.set(optionKey(value), value);
      return [...merged.values()];
    }
    if (onSearchChange) return options;
    if (!search.trim()) return options;
    const match = criarMatcherTextoLivre(search);
    return options.filter((o) => match(o.nome ?? '') || match(o.descricao ?? ''));
  }, [options, search, onSearchChange, onSearchAsync, asyncOptions, value]);

  const listaCarregando = onSearchAsync ? asyncLoading : searchLoading;

  useEffect(() => {
    if (!onSearchAsyncRef.current || !open) return;
    const q = search.trim();
    if (q.length < minCharsBusca) {
      setAsyncOptions([]);
      setAsyncLoading(false);
      return;
    }
    let cancelled = false;
    setAsyncLoading(true);
    const t = window.setTimeout(() => {
      void onSearchAsyncRef.current?.(q).then((list) => {
        if (!cancelled) {
          setAsyncOptions(list);
          setAsyncLoading(false);
        }
      });
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [search, open, minCharsBusca]);

  useEffect(() => {
    if (!onSearchChangeRef.current || onSearchAsync || !open) return;
    const termo = search.trim();
    if (termo.length < minCharsBusca) return;
    const t = window.setTimeout(() => {
      onSearchChangeRef.current?.(termo);
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(t);
  }, [search, open, minCharsBusca, onSearchAsync]);

  useEffect(() => {
    if (!open) {
      setBuscaEditavel(false);
      return;
    }
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    const raf = window.requestAnimationFrame(() => {
      inputSearchRef.current?.focus({ preventScroll: true });
    });
    return () => {
      document.removeEventListener('mousedown', handler);
      window.cancelAnimationFrame(raf);
    };
  }, [open]);

  const limitarTamanhoDropdown = (largura: number, altura: number) => {
    const el = dropdownRef.current;
    if (!el) return { largura, altura };
    const rect = el.getBoundingClientRect();
    const area = el.closest<HTMLElement>('[data-app-main-scroll]');
    const direitaArea = area
      ? area.getBoundingClientRect().left + area.clientLeft + area.clientWidth
      : window.innerWidth;
    const direita = Math.min(document.documentElement.clientWidth || window.innerWidth, direitaArea);
    const larguraBase = ref.current?.getBoundingClientRect().width ?? rect.width;
    const maxLargura = Math.max(1, Math.floor(direita - rect.left - 8));
    const minLargura = Math.min(240, larguraBase, maxLargura);
    const maxAltura = Math.max(200, window.innerHeight - 100);
    return {
      largura: Math.min(maxLargura, Math.max(minLargura, largura)),
      altura: Math.min(maxAltura, Math.max(120, altura)),
    };
  };
  const limitarTamanhoRef = useRef(limitarTamanhoDropdown);
  limitarTamanhoRef.current = limitarTamanhoDropdown;

  useEffect(() => {
    if (!open || !dropdownRedimensionavel) {
      arrasteRef.current = null;
      return;
    }
    const ajustar = () => {
      setTamanhoDropdown((atual) => {
        if (!atual) return atual;
        const novo = limitarTamanhoRef.current(atual.largura, atual.altura);
        return novo.largura === atual.largura && novo.altura === atual.altura ? atual : novo;
      });
    };
    ajustar();
    window.addEventListener('resize', ajustar);
    return () => window.removeEventListener('resize', ajustar);
  }, [open, dropdownRedimensionavel]);

  const iniciarRedimensionamento = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !dropdownRef.current) return;
    e.preventDefault();
    const rect = dropdownRef.current.getBoundingClientRect();
    arrasteRef.current = {
      pointerId: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      largura: rect.width,
      altura: rect.height,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const moverRedimensionamento = (e: React.PointerEvent<HTMLDivElement>) => {
    const arraste = arrasteRef.current;
    if (!arraste || arraste.pointerId !== e.pointerId) return;
    const dx = e.clientX - arraste.x;
    const dy = e.clientY - arraste.y;
    if (dx === 0 && dy === 0) return;
    setTamanhoDropdown(limitarTamanhoDropdown(arraste.largura + dx, arraste.altura + dy));
  };

  const finalizarRedimensionamento = (e: React.PointerEvent<HTMLDivElement>) => {
    if (arrasteRef.current?.pointerId !== e.pointerId) return;
    arrasteRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const redimensionarPeloTeclado = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const passos: Record<string, [number, number]> = {
      ArrowLeft: [-40, 0],
      ArrowRight: [40, 0],
      ArrowUp: [0, -40],
      ArrowDown: [0, 40],
    };
    const passo = passos[e.key];
    if (!passo || !dropdownRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = dropdownRef.current.getBoundingClientRect();
    setTamanhoDropdown(limitarTamanhoDropdown(rect.width + passo[0], rect.height + passo[1]));
  };

  const isSameOption = (a: OptionItem | null, b: OptionItem) => {
    if (!a) return false;
    if (a.uniqueKey != null && b.uniqueKey != null) return a.uniqueKey === b.uniqueKey;
    return a.id === b.id;
  };

  const handleSelect = (opt: OptionItem) => {
    if (clearable && value && isSameOption(value, opt)) {
      onChange(null);
    } else {
      onChange(opt);
    }
    setOpen(false);
  };

  const handleClear = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onChange(null);
    setOpen(false);
    setSearch('');
  };

  const handleToggleOpen = () => {
    if (open) {
      setOpen(false);
      return;
    }
    setSearch('');
    setBuscaEditavel(false);
    setOpen(true);
  };

  const labelText = value ? value.nome : placeholder;
  const termoCurto = buscaServidor && search.trim().length < minCharsBusca;
  const listMaxPx = parseInt(String(listMaxHeight).replace(/px$/i, ''), 10) || 180;
  const mostrarLimpar = clearable && value != null;

  return (
    <div
      className={
        fillContainer ? 'relative w-full min-w-0 max-w-full' : 'relative shrink-0 max-w-full'
      }
      style={{ minWidth }}
      ref={ref}
    >
      <span className={labelClass}>{label}</span>
      <div className="relative flex w-full min-w-0 items-center gap-1">
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={handleToggleOpen}
          className={
            inputClass +
            ' min-w-0 flex-1 text-left flex items-center justify-between gap-2'
          }
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-label={label}
        >
          <span
            className={
              dropdownRedimensionavel && value
                ? 'min-w-0 flex-1 whitespace-normal [overflow-wrap:anywhere]'
                : 'min-w-0 flex-1 truncate'
            }
          >
            {labelText}
          </span>
          <span className="text-slate-400 shrink-0">{open ? '▲' : '▼'}</span>
        </button>
        {mostrarLimpar && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleClear}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-300 text-lg leading-none text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:border-slate-500 dark:text-slate-300 dark:hover:bg-slate-600 dark:hover:text-slate-100"
            aria-label={`Limpar ${label}`}
            title="Limpar"
          >
            ×
          </button>
        )}
      </div>
      {open && (
        <div
          className={
            dropdownInFlow
              ? 'relative mt-1 flex w-full min-w-0 flex-col overflow-hidden rounded-lg border border-slate-300 bg-white shadow-lg dark:border-slate-600 dark:bg-slate-700'
              : 'absolute left-0 top-full mt-1 flex w-full min-w-0 flex-col overflow-hidden rounded-lg border border-slate-300 bg-white shadow-lg dark:border-slate-600 dark:bg-slate-700'
          }
          ref={dropdownRef}
          style={{
            zIndex: dropdownZIndex,
            maxHeight: listMaxPx + (dropdownRedimensionavel ? 80 : 52),
            ...(dropdownRedimensionavel && tamanhoDropdown
              ? {
                  width: tamanhoDropdown.largura,
                  height: tamanhoDropdown.altura,
                  maxHeight: 'none',
                  boxSizing: 'border-box' as const,
                }
              : {}),
          }}
          role="listbox"
        >
          <form
            autoComplete="off"
            className="shrink-0 border-b border-slate-200 p-2 dark:border-slate-600"
            onSubmit={(e) => e.preventDefault()}
          >
            <input type="text" name="chrome-autofill-decoy" className="hidden" tabIndex={-1} aria-hidden readOnly />
            <input
              {...propsBusca}
              ref={inputSearchRef}
              name="ssws-filter-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.stopPropagation()}
              placeholder={searchPlaceholder}
              aria-label={label ? `Buscar em ${label}` : 'Buscar'}
              role="combobox"
              aria-autocomplete="list"
              className={CLASSE_INPUT_BUSCA_DROPDOWN}
            />
          </form>
          <div
            className={
              dropdownRedimensionavel
                ? 'min-h-0 flex-1 overflow-y-auto overflow-x-hidden py-1 [overflow-anchor:none]'
                : 'overflow-y-auto overflow-x-hidden py-1 [overflow-anchor:none]'
            }
            style={
              dropdownRedimensionavel && tamanhoDropdown
                ? { minHeight: 0 }
                : { maxHeight: listMaxPx, minHeight: '2.5rem' }
            }
          >
            {termoCurto ? (
              <p className="px-3 py-2 text-sm text-slate-500 dark:text-slate-400">
                Digite pelo menos {minCharsBusca} caracteres para buscar.
              </p>
            ) : listaCarregando ? (
              <p className="px-3 py-4 text-center text-sm text-slate-500 dark:text-slate-400">Carregando…</p>
            ) : listOptions.length === 0 ? (
              <p className="px-3 py-2 text-sm text-slate-500 dark:text-slate-400">Nenhum resultado</p>
            ) : (
              listOptions.map((opt) => (
                <button
                  key={optionKey(opt)}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleSelect(opt)}
                  className={`w-full px-3 py-1.5 text-left text-sm ${
                    value && isSameOption(value, opt)
                      ? 'bg-primary-100 font-medium text-primary-800 dark:bg-primary-900/40 dark:text-primary-200'
                      : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-600'
                  }`}
                  role="option"
                  aria-selected={value ? isSameOption(value, opt) : false}
                >
                  <span
                    className={
                      dropdownRedimensionavel
                        ? 'block whitespace-normal [overflow-wrap:anywhere]'
                        : 'block truncate'
                    }
                  >
                    {opt.nome}
                  </span>
                  {opt.descricao && (
                    <span
                      className={`${
                        dropdownRedimensionavel
                          ? 'block whitespace-normal [overflow-wrap:anywhere]'
                          : 'block truncate'
                      } text-xs text-slate-500 dark:text-slate-400`}
                    >
                      {opt.descricao}
                    </span>
                  )}
                </button>
              ))
            )}
          </div>
          {dropdownRedimensionavel && (
            <div
              role="separator"
              tabIndex={0}
              aria-label={`Redimensionar lista de ${label}`}
              aria-orientation="horizontal"
              title="Arraste para aumentar ou diminuir a lista. Clique duas vezes para restaurar o tamanho inicial."
              onPointerDown={iniciarRedimensionamento}
              onPointerMove={moverRedimensionamento}
              onPointerUp={finalizarRedimensionamento}
              onPointerCancel={finalizarRedimensionamento}
              onLostPointerCapture={() => {
                arrasteRef.current = null;
              }}
              onKeyDown={redimensionarPeloTeclado}
              onDoubleClick={() => setTamanhoDropdown(null)}
              className="flex h-7 shrink-0 cursor-nwse-resize touch-none select-none items-center justify-between gap-2 border-t border-slate-200 px-2 text-xs text-slate-500 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-600"
            >
              <span className="truncate">Arraste para redimensionar</span>
              <svg
                aria-hidden="true"
                width="14"
                height="14"
                viewBox="0 0 14 14"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                className="shrink-0"
              >
                <path d="M12 4 4 12M12 8l-4 4M12 12h.01" />
              </svg>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
