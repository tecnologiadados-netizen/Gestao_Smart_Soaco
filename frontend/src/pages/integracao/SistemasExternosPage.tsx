import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '../../contexts/AuthContext';
import { PERMISSOES } from '../../config/permissoes';
import { ComoLerBtn } from '../../components/AjudaTelaModal';
import { criarMatcherTextoLivre } from '../../utils/textoLivreBusca';
import {
  atualizarSistemaExterno,
  capturarPreviewSistemaExterno,
  criarSistemaExterno,
  definirAtivoSistemaExterno,
  enviarPreviewSistemaExterno,
  excluirSistemaExterno,
  listarSistemasExternosAdmin,
  previewSistemaSrc,
  rotuloOrigemSistema,
  type OrigemSistemaRotina,
  type SistemaExterno,
} from '../../api/sistemasExternos';
import SistemasExternosAjudaModal from './SistemasExternosAjudaModal';

type FormState = {
  nome: string;
  url: string;
  descricao: string;
  ordem: string;
  ativo: boolean;
  origem: OrigemSistemaRotina;
};

const FORM_VAZIO: FormState = { nome: '', url: '', descricao: '', ordem: '', ativo: true, origem: 'interno' };

function MenuAcoesSistema({
  item,
  aberto,
  ocupado,
  onAlternar,
  onFechar,
  onEditar,
  onAlternarAtivo,
  onCapturar,
  onEnviarPrevia,
  onExcluir,
}: {
  item: SistemaExterno;
  aberto: boolean;
  ocupado: boolean;
  onAlternar: () => void;
  onFechar: () => void;
  onEditar: () => void;
  onAlternarAtivo: () => void;
  onCapturar: () => void;
  onEnviarPrevia: (arquivo: File | undefined) => void;
  onExcluir: () => void;
}) {
  const botaoRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const arquivoRef = useRef<HTMLInputElement>(null);
  const [pos, setPos] = useState({ top: 0, left: 0, abrirParaCima: false });

  useEffect(() => {
    if (!aberto) return;
    const atualizar = () => {
      const rect = botaoRef.current?.getBoundingClientRect();
      if (!rect) return;
      const alturaMenu = 220;
      const abrirParaCima = rect.bottom + alturaMenu > window.innerHeight - 8;
      setPos({
        top: abrirParaCima ? rect.top - 4 : rect.bottom + 4,
        left: rect.right,
        abrirParaCima,
      });
    };
    atualizar();
    const fecharFora = (e: MouseEvent) => {
      const alvo = e.target as Node;
      if (botaoRef.current?.contains(alvo) || menuRef.current?.contains(alvo)) return;
      onFechar();
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onFechar();
    };
    window.addEventListener('resize', atualizar);
    window.addEventListener('scroll', atualizar, true);
    document.addEventListener('mousedown', fecharFora);
    document.addEventListener('keydown', tecla);
    return () => {
      window.removeEventListener('resize', atualizar);
      window.removeEventListener('scroll', atualizar, true);
      document.removeEventListener('mousedown', fecharFora);
      document.removeEventListener('keydown', tecla);
    };
  }, [aberto, onFechar]);

  const itemClass =
    'flex w-full px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:text-slate-200 dark:hover:bg-slate-700';

  return (
    <>
      <button
        ref={botaoRef}
        type="button"
        className="btn-secondary inline-flex items-center gap-1.5 text-xs"
        aria-expanded={aberto}
        aria-haspopup="menu"
        aria-label={`Ações de ${item.nome}`}
        disabled={ocupado}
        onClick={onAlternar}
      >
        {ocupado ? 'Aguarde...' : 'Ações'}
        <svg
          className={`h-3.5 w-3.5 transition-transform ${aberto ? 'rotate-180' : ''}`}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 9l6 6 6-6" />
        </svg>
      </button>
      <input
        ref={arquivoRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          onEnviarPrevia(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      {aberto &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            className="fixed z-[11000] w-48 rounded-lg border border-slate-200 bg-white py-1 shadow-lg dark:border-slate-600 dark:bg-slate-800"
            style={{
              top: pos.top,
              left: pos.left,
              transform: pos.abrirParaCima ? 'translate(-100%, -100%)' : 'translateX(-100%)',
            }}
          >
            <button
              type="button"
              role="menuitem"
              className={itemClass}
              onClick={() => {
                onFechar();
                onEditar();
              }}
            >
              Editar
            </button>
            <button
              type="button"
              role="menuitem"
              className={itemClass}
              onClick={() => {
                onFechar();
                onAlternarAtivo();
              }}
            >
              {item.ativo ? 'Inativar' : 'Ativar'}
            </button>
            <button
              type="button"
              role="menuitem"
              className={itemClass}
              onClick={() => {
                onFechar();
                onCapturar();
              }}
            >
              Atualizar prévia
            </button>
            <button
              type="button"
              role="menuitem"
              className={itemClass}
              onClick={() => {
                onFechar();
                arquivoRef.current?.click();
              }}
            >
              Enviar prévia
            </button>
            <button
              type="button"
              role="menuitem"
              className={`${itemClass} text-rose-600 dark:text-rose-400`}
              onClick={() => {
                onFechar();
                onExcluir();
              }}
            >
              Excluir
            </button>
          </div>,
          document.body,
        )}
    </>
  );
}

export default function SistemasExternosPage() {
  const { hasPermission, isMaster } = useAuth();
  const podeEditar = isMaster || hasPermission(PERMISSOES.INTEGRACAO_EDITAR);
  const [itens, setItens] = useState<SistemaExterno[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [busca, setBusca] = useState('');
  const [ajudaAberta, setAjudaAberta] = useState(false);
  const [editando, setEditando] = useState<SistemaExterno | null>(null);
  const [formAberto, setFormAberto] = useState(false);
  const [form, setForm] = useState<FormState>(FORM_VAZIO);
  const [salvando, setSalvando] = useState(false);
  const [capturandoId, setCapturandoId] = useState<number | null>(null);
  const [alternandoId, setAlternandoId] = useState<number | null>(null);
  const [excluindo, setExcluindo] = useState<SistemaExterno | null>(null);
  const [senhaExclusao, setSenhaExclusao] = useState('');
  const [erroExclusao, setErroExclusao] = useState<string | null>(null);
  const [confirmandoExclusao, setConfirmandoExclusao] = useState(false);
  const [acoesAbertoId, setAcoesAbertoId] = useState<number | null>(null);
  const fecharAcoes = useCallback(() => setAcoesAbertoId(null), []);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    try {
      setItens(await listarSistemasExternosAdmin());
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível carregar os sistemas.');
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const filtrados = useMemo(() => {
    const match = criarMatcherTextoLivre(busca);
    if (!busca.trim()) return itens;
    return itens.filter(
      (s) =>
        match(s.nome) ||
        match(s.url) ||
        match(s.descricao ?? '') ||
        match(rotuloOrigemSistema(s.origem)),
    );
  }, [busca, itens]);

  function abrirNovo() {
    setEditando(null);
    setForm(FORM_VAZIO);
    setFormAberto(true);
  }

  function abrirEdicao(item: SistemaExterno) {
    setEditando(item);
    setForm({
      nome: item.nome,
      url: item.url,
      descricao: item.descricao ?? '',
      ordem: String(item.ordem),
      ativo: item.ativo,
      origem: item.origem === 'externo' ? 'externo' : 'interno',
    });
    setFormAberto(true);
  }

  async function salvar() {
    setSalvando(true);
    setErro(null);
    try {
      const body = {
        nome: form.nome,
        url: form.url,
        descricao: form.descricao,
        ordem: form.ordem ? Number(form.ordem) : undefined,
        ativo: form.ativo,
        origem: form.origem,
      };
      if (editando) await atualizarSistemaExterno(editando.id, body);
      else await criarSistemaExterno(body);
      setFormAberto(false);
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar o sistema.');
    } finally {
      setSalvando(false);
    }
  }

  async function capturar(id: number) {
    setCapturandoId(id);
    setErro(null);
    try {
      await capturarPreviewSistemaExterno(id);
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível capturar a prévia.');
    } finally {
      setCapturandoId(null);
    }
  }

  async function enviarArquivo(id: number, arquivo: File | undefined) {
    if (!arquivo) return;
    setCapturandoId(id);
    setErro(null);
    try {
      await enviarPreviewSistemaExterno(id, arquivo);
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível enviar a prévia.');
    } finally {
      setCapturandoId(null);
    }
  }

  async function alternarAtivo(item: SistemaExterno) {
    setAlternandoId(item.id);
    setErro(null);
    try {
      await definirAtivoSistemaExterno(item.id, !item.ativo);
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível alterar o status do sistema.');
    } finally {
      setAlternandoId(null);
    }
  }

  function abrirExclusao(item: SistemaExterno) {
    setExcluindo(item);
    setSenhaExclusao('');
    setErroExclusao(null);
  }

  function fecharExclusao() {
    if (confirmandoExclusao) return;
    setExcluindo(null);
    setSenhaExclusao('');
    setErroExclusao(null);
  }

  async function confirmarExclusao() {
    if (!excluindo) return;
    const senha = senhaExclusao.trim();
    if (!senha) {
      setErroExclusao('Digite sua senha.');
      return;
    }
    setConfirmandoExclusao(true);
    setErroExclusao(null);
    try {
      await excluirSistemaExterno(excluindo.id, senha);
      setExcluindo(null);
      setSenhaExclusao('');
      await carregar();
    } catch (e) {
      setErroExclusao(e instanceof Error ? e.message : 'Não foi possível excluir o sistema.');
    } finally {
      setConfirmandoExclusao(false);
    }
  }

  return (
    <div className="px-1 py-2 md:px-2">
      <div className="mx-auto max-w-6xl space-y-5">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-slate-800 dark:text-white">Sistemas externos</h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-white/60">
              Cadastre o nome e o link. O Gestão captura a prévia da tela de login para o card da tela inicial.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ComoLerBtn onClick={() => setAjudaAberta(true)} title="Como ler Sistemas externos" />
            {podeEditar && (
              <button type="button" className="btn-primary" onClick={abrirNovo}>
                Novo sistema
              </button>
            )}
          </div>
        </header>

        <input
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar sistema... (% permitido)"
          className="input-app w-full max-w-md"
        />

        {erro && <p className="text-sm text-amber-600 dark:text-amber-400">{erro}</p>}
        {carregando && <p className="text-sm text-slate-500 dark:text-white/60">Carregando sistemas...</p>}

        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/10">
          <table className="min-w-full text-sm">
            <thead className="table-head-brand">
              <tr>
                <th className="px-3 py-2 text-left">Prévia</th>
                <th className="px-3 py-2 text-left">Nome</th>
                <th className="px-3 py-2 text-left">URL</th>
                <th className="px-3 py-2 text-left">Classificação</th>
                <th className="px-3 py-2 text-left">Status</th>
                <th className="px-3 py-2 text-left">Ações</th>
              </tr>
            </thead>
            <tbody>
              {filtrados.map((item) => {
                const preview = previewSistemaSrc(item.previewUrl);
                return (
                  <tr key={item.id} className="border-t border-slate-200 dark:border-white/10">
                    <td className="px-3 py-2">
                      {preview ? (
                        <img src={preview} alt="" className="h-14 w-24 rounded object-cover object-top" />
                      ) : (
                        <span className="text-xs text-slate-400">Sem prévia</span>
                      )}
                    </td>
                    <td className="px-3 py-2 font-medium text-slate-800 dark:text-white">{item.nome}</td>
                    <td className="px-3 py-2 text-slate-500 dark:text-white/60">{item.url}</td>
                    <td className="px-3 py-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs ${
                          item.origem === 'externo'
                            ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            : 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                        }`}
                      >
                        {rotuloOrigemSistema(item.origem)}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs ${
                          item.ativo
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-slate-500/15 text-slate-500'
                        }`}
                      >
                        {item.ativo ? 'Ativo' : 'Inativo'}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      {podeEditar && (
                        <MenuAcoesSistema
                          item={item}
                          aberto={acoesAbertoId === item.id}
                          ocupado={alternandoId === item.id || capturandoId === item.id}
                          onAlternar={() => setAcoesAbertoId((atual) => (atual === item.id ? null : item.id))}
                          onFechar={fecharAcoes}
                          onEditar={() => abrirEdicao(item)}
                          onAlternarAtivo={() => void alternarAtivo(item)}
                          onCapturar={() => void capturar(item.id)}
                          onEnviarPrevia={(arquivo) => void enviarArquivo(item.id, arquivo)}
                          onExcluir={() => abrirExclusao(item)}
                        />
                      )}
                    </td>
                  </tr>
                );
              })}
              {!carregando && filtrados.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-8 text-center text-slate-500">
                    Nenhum sistema cadastrado.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {formAberto && (
        <div className="fixed inset-0 z-[12000] flex items-center justify-center bg-black/70 p-4">
          <div className="card-panel w-full max-w-lg p-5">
            <h2 className="text-lg font-semibold text-slate-800 dark:text-white">
              {editando ? 'Editar sistema' : 'Novo sistema'}
            </h2>
            <div className="mt-4 space-y-3">
              <label className="block text-xs text-slate-500">
                Nome do sistema
                <input
                  className="input-app mt-1 w-full"
                  value={form.nome}
                  onChange={(e) => setForm((f) => ({ ...f, nome: e.target.value }))}
                />
              </label>
              <label className="block text-xs text-slate-500">
                Link de acesso
                <input
                  className="input-app mt-1 w-full"
                  value={form.url}
                  onChange={(e) => setForm((f) => ({ ...f, url: e.target.value }))}
                  placeholder="https://..."
                />
              </label>
              <label className="block text-xs text-slate-500">
                Descrição
                <textarea
                  className="input-app mt-1 w-full"
                  rows={3}
                  value={form.descricao}
                  onChange={(e) => setForm((f) => ({ ...f, descricao: e.target.value }))}
                />
              </label>
              <fieldset className="block text-xs text-slate-500">
                Classificação
                <div className="mt-2 flex gap-4 text-sm text-slate-700 dark:text-white">
                  <label className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="origem-sistema"
                      checked={form.origem === 'interno'}
                      onChange={() => setForm((f) => ({ ...f, origem: 'interno' }))}
                    />
                    Interno
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="origem-sistema"
                      checked={form.origem === 'externo'}
                      onChange={() => setForm((f) => ({ ...f, origem: 'externo' }))}
                    />
                    Externo
                  </label>
                </div>
              </fieldset>
              <label className="block text-xs text-slate-500">
                Ordem na tela inicial
                <input
                  className="input-app mt-1 w-full"
                  value={form.ordem}
                  onChange={(e) => setForm((f) => ({ ...f, ordem: e.target.value }))}
                />
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-white">
                <input
                  type="checkbox"
                  checked={form.ativo}
                  onChange={(e) => setForm((f) => ({ ...f, ativo: e.target.checked }))}
                />
                Ativo
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setFormAberto(false)}>
                Cancelar
              </button>
              <button type="button" className="btn-primary" disabled={salvando} onClick={() => void salvar()}>
                {salvando ? 'Salvando...' : 'Salvar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {excluindo && (
        <div
          className="fixed inset-0 z-[12000] flex items-center justify-center bg-black/70 p-4"
          onClick={fecharExclusao}
        >
          <div
            className="card-panel w-full max-w-md p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-semibold text-slate-800 dark:text-white">Excluir sistema</h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-white/70">
              O card <strong>{excluindo.nome}</strong> será removido da Início e do cadastro. Digite sua senha
              para confirmar.
            </p>
            <label className="mt-4 block text-xs text-slate-500">
              Senha
              <input
                type="password"
                className="input-app mt-1 w-full"
                value={senhaExclusao}
                onChange={(e) => {
                  setSenhaExclusao(e.target.value);
                  setErroExclusao(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void confirmarExclusao();
                }}
                autoFocus
                autoComplete="current-password"
              />
            </label>
            {erroExclusao && <p className="mt-2 text-sm text-rose-600 dark:text-rose-400">{erroExclusao}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" className="btn-secondary" disabled={confirmandoExclusao} onClick={fecharExclusao}>
                Cancelar
              </button>
              <button
                type="button"
                className="btn-primary"
                disabled={confirmandoExclusao || !senhaExclusao.trim()}
                onClick={() => void confirmarExclusao()}
              >
                {confirmandoExclusao ? 'Excluindo...' : 'Excluir'}
              </button>
            </div>
          </div>
        </div>
      )}

      <SistemasExternosAjudaModal aberto={ajudaAberta} onClose={() => setAjudaAberta(false)} />
    </div>
  );
}
