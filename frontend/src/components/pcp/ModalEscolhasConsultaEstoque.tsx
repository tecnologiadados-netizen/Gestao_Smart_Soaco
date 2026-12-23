import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import MultiSelectWithSearch from '../MultiSelectWithSearch';

const labelClass = 'block text-xs text-slate-500 dark:text-slate-400 mb-1';
const inputClass =
  'w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-800 dark:border-slate-500 dark:bg-slate-700 dark:text-slate-100';

export type OpcaoEscolhaConsulta<T extends string> = {
  valor: T;
  titulo: string;
  descricao?: string;
};

type Props<TModo extends string, TEscopo extends string> = {
  open: boolean;
  zIndex: number;
  /** Linha de contexto no topo (ex.: "Pedido PD 50126" ou "Produto filtrado"). */
  contexto: React.ReactNode;
  perguntaModo: string;
  opcoesModo: OpcaoEscolhaConsulta<TModo>[];
  modoSelecionado: TModo | null;
  onSelecionarModo: (modo: TModo) => void;
  perguntaEscopo: string;
  opcoesEscopo: OpcaoEscolhaConsulta<TEscopo>[];
  onConfirmar: (escopo: TEscopo) => void;
  onCancelar: () => void;
  /** Enquanto true, desabilita escolhas (ex.: checando BOM). */
  carregando?: boolean;
  /** Aviso sob as opções de visualização (ex.: item sem ficha técnica). */
  avisoModo?: string | null;
  /**
   * Quando o escopo não precisa ser perguntado (já determinado pelos filtros anteriores),
   * o Continuar confirma com este valor.
   */
  escopoAutomatico?: TEscopo;
  /** Explica por que a pergunta de empenho foi omitida. */
  avisoEscopo?: string | null;
  /** Exibe a pergunta de tipos de material (modo componentes). */
  perguntarTiposMaterial?: boolean;
  perguntaTiposMaterial?: string;
  opcoesTiposMaterial?: string[];
  tiposMaterialSelecionados?: string;
  onTiposMaterialChange?: (valor: string) => void;
  tiposMaterialCarregando?: boolean;
};

/**
 * Modal de perguntas (como visualizar / tipos de material / como calcular o empenho)
 * usado tanto pelo filtro de pedido de venda quanto pelo filtro por produto da Consulta de Estoque.
 */
export default function ModalEscolhasConsultaEstoque<
  TModo extends string,
  TEscopo extends string,
>({
  open,
  zIndex,
  contexto,
  perguntaModo,
  opcoesModo,
  modoSelecionado,
  onSelecionarModo,
  perguntaEscopo,
  opcoesEscopo,
  onConfirmar,
  onCancelar,
  carregando = false,
  avisoModo,
  escopoAutomatico,
  avisoEscopo,
  perguntarTiposMaterial = false,
  perguntaTiposMaterial = 'Quais tipos de materiais considerar?',
  opcoesTiposMaterial = [],
  tiposMaterialSelecionados = '',
  onTiposMaterialChange,
  tiposMaterialCarregando = false,
}: Props<TModo, TEscopo>) {
  const [avisoEscolhaObrigatoria, setAvisoEscolhaObrigatoria] = useState(false);
  const [avisoTiposObrigatorios, setAvisoTiposObrigatorios] = useState(false);

  const tiposMaterialPreenchidos = tiposMaterialSelecionados
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean).length > 0;
  const tiposOk = !perguntarTiposMaterial || tiposMaterialPreenchidos;

  useEffect(() => {
    if (!open || modoSelecionado) setAvisoEscolhaObrigatoria(false);
  }, [open, modoSelecionado]);

  useEffect(() => {
    if (!open || tiposOk) setAvisoTiposObrigatorios(false);
  }, [open, tiposOk]);

  if (!open) return null;

  const perguntarEscopo = opcoesEscopo.length > 0;
  const exibirContinuar = !carregando && !perguntarEscopo && escopoAutomatico != null;
  const podeConfirmarEscopo = Boolean(modoSelecionado) && tiposOk && !tiposMaterialCarregando;

  const aoConfirmarEscopo = (escopo: TEscopo) => {
    if (!modoSelecionado) {
      setAvisoEscolhaObrigatoria(true);
      return;
    }
    if (!tiposOk) {
      setAvisoTiposObrigatorios(true);
      return;
    }
    onConfirmar(escopo);
  };

  const aoContinuar = () => {
    if (escopoAutomatico == null) return;
    aoConfirmarEscopo(escopoAutomatico);
  };

  return createPortal(
    <div className="fixed inset-0 flex items-center justify-center bg-black/70 p-4" style={{ zIndex }}>
      <div className="max-h-[min(100vh-2rem,40rem)] w-full max-w-xl overflow-y-auto rounded-xl bg-white p-5 shadow-xl dark:bg-slate-800">
        <p className="text-sm font-medium text-slate-800 dark:text-slate-100">{contexto}</p>
        {carregando ? (
          <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
            Verificando opções disponíveis…
          </p>
        ) : (
          <>
            <p className="mt-3 text-sm text-slate-700 dark:text-slate-200">{perguntaModo}</p>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              {opcoesModo.map((op) => (
                <button
                  key={op.valor}
                  type="button"
                  className={`flex-1 rounded-lg border px-3 py-2 text-sm text-left ${
                    modoSelecionado === op.valor
                      ? 'border-primary-500 bg-primary-50 dark:border-primary-500 dark:bg-primary-900/30'
                      : 'border-slate-300 hover:bg-slate-50 dark:border-slate-600 dark:hover:bg-slate-700'
                  }`}
                  onClick={() => {
                    setAvisoEscolhaObrigatoria(false);
                    onSelecionarModo(op.valor);
                  }}
                >
                  <span className="font-medium">{op.titulo}</span>
                  {op.descricao && (
                    <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
                      {op.descricao}
                    </span>
                  )}
                </button>
              ))}
            </div>
            {avisoModo && (
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{avisoModo}</p>
            )}

            {perguntarTiposMaterial && (
              <div className="mt-4">
                <p className="text-sm text-slate-700 dark:text-slate-200">
                  {perguntaTiposMaterial}
                  <span className="text-amber-700 dark:text-amber-300"> *</span>
                </p>
                <div className="mt-2">
                  <MultiSelectWithSearch
                    label="Tipo de material"
                    placeholder="Selecione..."
                    options={opcoesTiposMaterial}
                    value={tiposMaterialSelecionados}
                    onChange={(v) => {
                      setAvisoTiposObrigatorios(false);
                      onTiposMaterialChange?.(v);
                    }}
                    labelClass={labelClass}
                    inputClass={inputClass}
                    optionLabel="tipos de material"
                    valueSeparator="|"
                    fillContainer
                    dropdownPortal
                    dropdownZIndex={zIndex + 10}
                    optionsLoading={tiposMaterialCarregando}
                    disabled={tiposMaterialCarregando || !modoSelecionado}
                  />
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Obrigatório. Use “Selecionar todos” para considerar Todos os tipos.
                </p>
                {avisoTiposObrigatorios && (
                  <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">
                    Selecione os tipos de material. Use “Selecionar todos” para considerar Todos.
                  </p>
                )}
              </div>
            )}

            {perguntarEscopo ? (
              <>
                <p className="mt-4 text-sm text-slate-700 dark:text-slate-200">{perguntaEscopo}</p>
                <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                  {opcoesEscopo.map((op) => (
                    <button
                      key={op.valor}
                      type="button"
                      className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm text-left hover:bg-slate-50 disabled:opacity-50 dark:border-slate-600 dark:hover:bg-slate-700"
                      onClick={() => aoConfirmarEscopo(op.valor)}
                      disabled={!podeConfirmarEscopo}
                    >
                      <span className="font-medium">{op.titulo}</span>
                      {op.descricao && (
                        <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
                          {op.descricao}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
                {!modoSelecionado && (
                  <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">
                    Escolha primeiro como visualizar os produtos.
                  </p>
                )}
                {modoSelecionado && perguntarTiposMaterial && !tiposOk && (
                  <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">
                    Selecione os tipos de material antes de calcular o empenho.
                  </p>
                )}
              </>
            ) : (
              <>
                {avisoEscopo && (
                  <p className="mt-4 text-xs text-slate-600 dark:text-slate-300">{avisoEscopo}</p>
                )}
                {avisoEscolhaObrigatoria && !modoSelecionado && (
                  <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">
                    Escolha primeiro como visualizar os produtos.
                  </p>
                )}
                {avisoTiposObrigatorios && modoSelecionado && perguntarTiposMaterial && (
                  <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">
                    Selecione os tipos de material para continuar.
                  </p>
                )}
              </>
            )}
          </>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700"
            onClick={onCancelar}
          >
            Cancelar
          </button>
          {exibirContinuar && (
            <button
              type="button"
              className="rounded-lg bg-primary-600 px-3 py-1.5 text-sm text-white hover:bg-primary-700 disabled:opacity-50"
              onClick={aoContinuar}
              disabled={!podeConfirmarEscopo}
            >
              Continuar
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
