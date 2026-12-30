import { useState, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  listarUsuarios,
  listarColaboradoresAtivos,
  criarUsuario,
  atualizarUsuario,
  excluirUsuario,
  type Usuario,
  type ColaboradorOrganicoAtivo,
} from '../api/usuarios';
import SingleSelectWithSearch, { type OptionItem } from '../components/SingleSelectWithSearch';
import { listarGrupos, listarPermissoes, criarGrupo, atualizarGrupo, excluirGrupo, duplicarGrupo, obterRhPermissoesGrupo, type Grupo, type PermissaoItem } from '../api/grupos';
import GrupoRhPermissoesPanel, { createDefaultRhGroupPermissions } from '../components/rh/GrupoRhPermissoesPanel';
import { QualidadeGrupoPermissoes } from '../components/usuarios/QualidadeGrupoPermissoes';
import type { RhGroupPermissions } from '@rh/lib/rh-permissions';
import { cloneGroupPermissions } from '@rh/lib/rh-permissions';
import { OPCOES_TELA_PRINCIPAL, mensagemSeTelaPrincipalInvalidaParaGrupo } from '../config/telaPrincipalGrupo';
import { useAuth } from '../contexts/AuthContext';
import { PERMISSOES } from '../config/permissoes';
import { isGrupoMasterNome } from '../config/grupoMaster';
import {
  isPermissaoPrioridadePendenciasUsuario,
  LABELS_PRIORIDADE_PENDENCIAS_COMPRADOR,
  PERMISSOES_PRIORIDADE_PENDENCIAS_COMPRADOR,
  prioridadePendenciasDePermissoesUsuario,
} from '../utils/pendenciasComprasPermissao';
import { OPCOES_TIME_COMERCIAL, parseTimeComercial, rotuloTimeComercial, type TimeComercial } from '../utils/timeComercial';
import { z } from 'zod';

const MAX_FOTO_BASE64 = 700000;
const PHONE_DIGITS_MAX = 11;

const criarUsuarioSchema = z.object({
  login: z.string().min(1, 'Login é obrigatório').max(50),
  senha: z.string().min(4, 'Senha deve ter no mínimo 4 caracteres').max(100),
  nome: z.string().min(1, 'Nome é obrigatório').max(100),
  email: z.string().email('E-mail inválido').optional().nullable(),
  telefone: z.string().max(20).optional().nullable(),
  matricula: z.string().max(40).optional().nullable(),
  grupoId: z.number().int().positive('Grupo é obrigatório'),
  ativo: z.boolean().optional(),
  timeComercial: z.enum(['nao', 'so_aco', 'lojas']).optional(),
  fotoUrl: z.string().max(MAX_FOTO_BASE64).optional().nullable(),
});

const atualizarUsuarioSchema = z.object({
  senha: z.string().min(4, 'Senha deve ter no mínimo 4 caracteres').max(100).optional(),
  nome: z.string().max(100).optional().nullable(),
  email: z.string().email('E-mail inválido').optional().nullable(),
  telefone: z.string().max(20).optional().nullable(),
  matricula: z.string().max(40).optional().nullable(),
  grupoId: z.number().int().positive().optional().nullable(),
  ativo: z.boolean().optional(),
  timeComercial: z.enum(['nao', 'so_aco', 'lojas']).optional(),
  permissoes: z.array(z.string()).optional(),
  fotoUrl: z.string().max(MAX_FOTO_BASE64).optional().nullable(),
});

const SECOES_PERMISSOES: Record<string, string> = {
  kpis: 'KPIs',
  comercial: 'KPIs',
  producao: 'Produção',
  pcp: 'PCP',
  usuarios: 'Usuários',
  grupos: 'Grupos de usuários',
  comunicacao: 'COMUNICAÇÃO INTERNA (Comunicação PD)',
  suporte: 'Suporte',
  dashboard: 'Dashboard',
  heatmap: 'Roteirizador',
  fluxos: 'Fluxos Decisórios',
  compras: 'Compras',
  divergencias: 'Divergências',
  recebimento: 'Recebimento',
  precificacao: 'Engenharia',
  qualidade: 'Qualidade',
  relatorios: 'Relatórios',
  integracao: 'Integração',
  financeiro: 'Financeiro',
  loja: 'Loja',
  almox: 'Almoxarifado kits',
  logistica: 'Logística',
  rh: 'RH',
  sistema: 'Sistema',
};

const ORDEM_SECOES_PERMISSOES = [
  'KPIs',
  'Produção',
  'PCP',
  'Usuários',
  'Grupos de usuários',
  'COMUNICAÇÃO INTERNA (Comunicação PD)',
  'Suporte',
  'Dashboard',
  'Roteirizador',
  'Fluxos Decisórios',
  'Compras',
  'Divergências',
  'Recebimento',
  'Engenharia',
  'Qualidade',
  'Relatórios',
  'Integração',
  'Financeiro',
  'Loja',
  'Almoxarifado kits',
  'Logística',
  'RH',
  'Sistema',
];

function agruparPermissoes(permissoes: PermissaoItem[]): { secao: string; itens: PermissaoItem[] }[] {
  const map = new Map<string, PermissaoItem[]>();
  for (const p of permissoes) {
    if (isPermissaoPrioridadePendenciasUsuario(p.codigo)) continue;
    if (
      p.codigo === PERMISSOES.LOJA_KITS_VER
      || p.codigo === PERMISSOES.LOJA_KITS_MOVIMENTAR
      || p.codigo === PERMISSOES.LOJA_KITS_INVENTARIO
    ) {
      if (!map.has('Loja')) map.set('Loja', []);
      continue;
    }
    if (
      p.codigo === PERMISSOES.RECEBIMENTO_MESA
      || p.codigo === PERMISSOES.RECEBIMENTO_CONFERENTE
      || p.codigo === PERMISSOES.RECEBIMENTO_TOTAL
      || p.codigo === PERMISSOES.RECEBIMENTO_USUARIO_CONFERENTE
    ) {
      if (!map.has('Recebimento')) map.set('Recebimento', []);
      continue;
    }
    if (p.codigo.startsWith('qualidade.')) {
      if (!map.has('Qualidade')) map.set('Qualidade', []);
      continue;
    }
    const prefix = p.codigo.split('.')[0] ?? '';
    const secao = SECOES_PERMISSOES[prefix];
    if (!secao) continue;
    if (!map.has(secao)) map.set(secao, []);
    map.get(secao)!.push(p);
  }
  for (const [secao, itens] of map.entries()) {
    itens.sort((a, b) => a.label.localeCompare(b.label));
    map.set(secao, itens);
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => (ORDEM_SECOES_PERMISSOES.indexOf(a) - ORDEM_SECOES_PERMISSOES.indexOf(b)) || a.localeCompare(b))
    .map(([secao, itens]) => ({ secao, itens }));
}

function somenteDigitos(v: string): string {
  return v.replace(/\D/g, '').slice(0, PHONE_DIGITS_MAX);
}

function opcoesMatricula(colaboradores: ColaboradorOrganicoAtivo[], matriculaAtual = ''): OptionItem[] {
  const lista = [...colaboradores];
  if (matriculaAtual && !lista.some((c) => c.matricula === matriculaAtual)) {
    lista.unshift({
      matricula: matriculaAtual,
      nome: 'Vínculo atual',
      setor: '',
      status: '',
    });
  }
  return lista.map((c, i) => ({
    id: Number(c.matricula) || i + 1,
    uniqueKey: c.matricula,
    nome: `${c.matricula} — ${c.nome}`,
    descricao: c.setor || null,
    meta: { matricula: c.matricula, nome: c.nome, setor: c.setor },
  }));
}

function colaboradorDaOpcao(opcao: OptionItem | null): { matricula: string; nome: string; setor: string } | null {
  if (!opcao) return null;
  const matricula = String(opcao.meta?.matricula ?? opcao.uniqueKey ?? '');
  return {
    matricula,
    nome: String(opcao.meta?.nome ?? ''),
    setor: String(opcao.meta?.setor ?? ''),
  };
}

function formatarTelefoneInput(v: string): string {
  const d = somenteDigitos(v);
  if (d.length <= 2) return d.length ? `(${d}` : '';
  if (d.length <= 7) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7, 11)}`;
}

function normalizarTelefoneParaSalvar(v: string): string {
  const d = somenteDigitos(v);
  if (!d) return '';
  return formatarTelefoneInput(d);
}

function QuadroPrioridadePendenciasGrupo({
  editandoGrupoId,
  usuariosDoGrupo,
  prioridadePendenciasPorUsuario,
  editandoGrupoMaster,
  onToggle,
}: {
  editandoGrupoId: number | null;
  usuariosDoGrupo: Usuario[];
  prioridadePendenciasPorUsuario: Record<number, string[]>;
  editandoGrupoMaster: boolean;
  onToggle: (usuarioId: number, codigo: string) => void;
}) {
  if (!editandoGrupoId) return null;

  return (
    <div className="mt-3 border-t border-slate-200 pt-3 dark:border-slate-600">
      <div className="text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1 uppercase tracking-wide">
        Pendências compras — prioridade fixa por usuário
      </div>
      <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
        Por usuário (não pelo grupo). Marque quem pode editar a prioridade fixa de cada comprador.
      </p>
      {usuariosDoGrupo.length === 0 ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Nenhum usuário neste grupo. Atribua usuários ao grupo para configurar.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-600 dark:border-slate-600 dark:text-slate-400">
                <th className="py-2 pr-3 font-semibold">Usuário</th>
                {PERMISSOES_PRIORIDADE_PENDENCIAS_COMPRADOR.map((codigo) => (
                  <th key={codigo} className="py-2 px-2 text-center font-semibold whitespace-nowrap">
                    {LABELS_PRIORIDADE_PENDENCIAS_COMPRADOR[codigo]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {usuariosDoGrupo.map((u) => (
                <tr key={u.id} className="border-b border-slate-100 dark:border-slate-700/80">
                  <td className="py-2 pr-3 text-slate-800 dark:text-slate-100">
                    <span className="font-medium">{u.login}</span>
                    {u.nome ? <span className="ml-1 text-slate-500 dark:text-slate-400">({u.nome})</span> : null}
                  </td>
                  {PERMISSOES_PRIORIDADE_PENDENCIAS_COMPRADOR.map((codigo) => (
                    <td key={codigo} className="py-2 px-2 text-center">
                      <input
                        type="checkbox"
                        disabled={editandoGrupoMaster}
                        checked={(prioridadePendenciasPorUsuario[u.id] ?? []).includes(codigo)}
                        onChange={() => onToggle(u.id, codigo)}
                        aria-label={`${u.login} — ${LABELS_PRIORIDADE_PENDENCIAS_COMPRADOR[codigo]}`}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function useTravarScrollDaTela() {
  useEffect(() => {
    const html = document.documentElement;
    html.classList.add('app-modal-scroll-lock');
    return () => {
      html.classList.remove('app-modal-scroll-lock');
    };
  }, []);
}

function ModalContainer({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  useTravarScrollDaTela();

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[10050] flex items-center justify-center p-4 bg-black/75"
      onClick={onClose}
      role="presentation"
    >
      <div
        className={`w-full ${wide ? 'max-w-6xl' : 'max-w-2xl'} max-h-[92vh] overflow-hidden rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 shadow-xl`}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-600 flex items-center justify-between">
          <h3 className="text-base font-semibold text-slate-800 dark:text-slate-100">{title}</h3>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700">✕</button>
        </div>
        <div className={`p-5 overflow-y-auto ${wide ? 'max-h-[calc(92vh-64px)]' : 'max-h-[calc(88vh-64px)]'}`}>{children}</div>
      </div>
    </div>,
    document.body,
  );
}

export default function UsuariosPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const inGrupos = location.pathname.startsWith('/usuarios/grupos');
  const { hasPermission, isMaster } = useAuth();

  const podeAtribuirGrupoMaster =
    isMaster ||
    hasPermission(PERMISSOES.USUARIOS_GRUPO_MASTER_ATRIBUIR) ||
    hasPermission(PERMISSOES.USUARIOS_TOTAL) ||
    hasPermission(PERMISSOES.USUARIOS_GERENCIAR);

  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [grupos, setGrupos] = useState<Grupo[]>([]);
  const [permissoesLista, setPermissoesLista] = useState<PermissaoItem[]>([]);
  const [colaboradores, setColaboradores] = useState<ColaboradorOrganicoAtivo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [filtroUsuario, setFiltroUsuario] = useState('');
  const [filtroGrupo, setFiltroGrupo] = useState<number | ''>('');
  const [filtroTime, setFiltroTime] = useState<'todos' | TimeComercial>('todos');

  const [modalCriarUsuarioOpen, setModalCriarUsuarioOpen] = useState(false);
  const [modalEditarUsuarioOpen, setModalEditarUsuarioOpen] = useState(false);
  const [modalGrupoOpen, setModalGrupoOpen] = useState(false);
  const [modalDuplicarGrupoOpen, setModalDuplicarGrupoOpen] = useState(false);
  const [grupoOrigemDuplicar, setGrupoOrigemDuplicar] = useState<Grupo | null>(null);
  const [duplicarNome, setDuplicarNome] = useState('');
  const [duplicarDescricao, setDuplicarDescricao] = useState('');
  const [salvandoDuplicar, setSalvandoDuplicar] = useState(false);
  const [formErrorDuplicar, setFormErrorDuplicar] = useState('');

  const [login, setLogin] = useState('');
  const [senha, setSenha] = useState('');
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [telefone, setTelefone] = useState('');
  const [matricula, setMatricula] = useState('');
  const [setor, setSetor] = useState('');
  const [grupoId, setGrupoId] = useState<number | ''>('');
  const [ativoNovo, setAtivoNovo] = useState(true);
  const [timeComercialNovo, setTimeComercialNovo] = useState<TimeComercial>('nao');
  const [fotoPreview, setFotoPreview] = useState<string | null>(null);
  const [fotoBase64, setFotoBase64] = useState<string | null>(null);
  const [salvandoUsuario, setSalvandoUsuario] = useState(false);
  const [formErrorUsuario, setFormErrorUsuario] = useState('');

  const [editandoUsuarioId, setEditandoUsuarioId] = useState<number | null>(null);
  const [editLogin, setEditLogin] = useState<string>('');
  const [editSenha, setEditSenha] = useState<string>('');
  const [editNome, setEditNome] = useState<string>('');
  const [editEmail, setEditEmail] = useState<string>('');
  const [editTelefone, setEditTelefone] = useState<string>('');
  const [editMatricula, setEditMatricula] = useState<string>('');
  const [editSetor, setEditSetor] = useState<string>('');
  const [editGrupoId, setEditGrupoId] = useState<number | ''>('');
  const [editFotoPreview, setEditFotoPreview] = useState<string | null>(null);
  const [editAtivo, setEditAtivo] = useState(true);
  const [editTimeComercial, setEditTimeComercial] = useState<TimeComercial>('nao');
  const [editFotoBase64, setEditFotoBase64] = useState<string | null | undefined>(undefined);
  const [salvandoEditarUsuario, setSalvandoEditarUsuario] = useState(false);
  const [formErrorEditarUsuario, setFormErrorEditarUsuario] = useState('');

  const [grupoNome, setGrupoNome] = useState('');
  const [grupoDescricao, setGrupoDescricao] = useState('');
  const [grupoPermissoes, setGrupoPermissoes] = useState<string[]>([]);
  const [grupoRhPermissoes, setGrupoRhPermissoes] = useState<RhGroupPermissions>(() => createDefaultRhGroupPermissions());
  const [grupoRhPermissoesLoading, setGrupoRhPermissoesLoading] = useState(false);
  const [grupoAtivo, setGrupoAtivo] = useState(true);
  const [grupoTelaPrincipal, setGrupoTelaPrincipal] = useState('');
  const [grupoLogoutMinutos, setGrupoLogoutMinutos] = useState('');
  const [editandoGrupoId, setEditandoGrupoId] = useState<number | null>(null);
  const [prioridadePendenciasPorUsuario, setPrioridadePendenciasPorUsuario] = useState<Record<number, string[]>>({});
  const [salvandoGrupo, setSalvandoGrupo] = useState(false);
  const [formErrorGrupo, setFormErrorGrupo] = useState('');

  const carregar = useCallback(async () => {
    setLoading(true);
    setError(null);
    setForbidden(false);
    try {
      const [u, g, p, c] = await Promise.all([
        listarUsuarios(),
        listarGrupos(),
        listarPermissoes(),
        listarColaboradoresAtivos().catch(() => [] as ColaboradorOrganicoAtivo[]),
      ]);
      setUsuarios(u);
      setGrupos(g);
      setPermissoesLista(p);
      setColaboradores(c);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao carregar';
      setError(msg);
      if (msg.includes('permissão') || msg.includes('403')) setForbidden(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const showToast = (message: string) => {
    setToast(message);
    setTimeout(() => setToast(null), 3000);
  };

  const gruposParaSelect = useMemo(() => {
    return grupos.filter((g) => !isGrupoMasterNome(g.nome) || podeAtribuirGrupoMaster);
  }, [grupos, podeAtribuirGrupoMaster]);

  const logoutMinutosGrupoSelecionado = useMemo(() => {
    if (editGrupoId === '') return null;
    const g = grupos.find((x) => x.id === Number(editGrupoId));
    return g?.logoutInatividadeMinutos ?? null;
  }, [grupos, editGrupoId]);

  const logoutMinutosGrupoNovo = useMemo(() => {
    if (grupoId === '') return null;
    const g = grupos.find((x) => x.id === Number(grupoId));
    return g?.logoutInatividadeMinutos ?? null;
  }, [grupos, grupoId]);

  const editandoGrupoMaster = isGrupoMasterNome(grupoNome);

  const usuariosDoGrupoEditando = useMemo(() => {
    if (editandoGrupoId == null) return [];
    return usuarios.filter((u) => u.grupoId === editandoGrupoId);
  }, [usuarios, editandoGrupoId]);

  const usuariosFiltrados = useMemo(() => {
    return usuarios.filter((u) => {
      const q = filtroUsuario.trim().toLowerCase();
      if (q) {
        const alvo = `${u.login} ${u.nome ?? ''} ${u.matricula ?? ''} ${u.setor ?? ''}`.toLowerCase();
        if (!alvo.includes(q)) return false;
      }
      if (filtroGrupo !== '' && u.grupoId !== filtroGrupo) return false;
      if (filtroTime !== 'todos' && parseTimeComercial(u.timeComercial ?? (u.isCommercialTeam ? 'so_aco' : 'nao')) !== filtroTime) {
        return false;
      }
      return true;
    });
  }, [usuarios, filtroUsuario, filtroGrupo, filtroTime]);

  const limparFormCriarUsuario = () => {
    setLogin('');
    setSenha('');
    setNome('');
    setEmail('');
    setTelefone('');
    setMatricula('');
    setSetor('');
    setGrupoId('');
    setAtivoNovo(true);
    setTimeComercialNovo('nao');
    setFotoPreview(null);
    setFotoBase64(null);
    setFormErrorUsuario('');
  };

  const handleFotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setFormErrorUsuario('Selecione uma imagem (JPG, PNG ou GIF).');
      return;
    }
    if (file.size > 400_000) {
      setFormErrorUsuario('Imagem deve ter no máximo ~400 KB.');
      return;
    }
    setFormErrorUsuario('');
    const reader = new FileReader();
    reader.onload = () => {
      const data = reader.result as string;
      setFotoPreview(data);
      setFotoBase64(data);
    };
    reader.readAsDataURL(file);
  };

  const handleEditFotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setFormErrorEditarUsuario('Selecione uma imagem (JPG, PNG ou GIF).');
      return;
    }
    if (file.size > 400_000) {
      setFormErrorEditarUsuario('Imagem deve ter no máximo ~400 KB.');
      return;
    }
    setFormErrorEditarUsuario('');
    const reader = new FileReader();
    reader.onload = () => {
      const data = reader.result as string;
      setEditFotoPreview(data);
      setEditFotoBase64(data);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitUsuario = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErrorUsuario('');
    const parsed = criarUsuarioSchema.safeParse({
      login: login.trim(),
      senha,
      nome: nome.trim(),
      email: email.trim() ? email.trim() : null,
      telefone: telefone.trim() ? normalizarTelefoneParaSalvar(telefone) : null,
      matricula: matricula.trim() || null,
      grupoId: grupoId === '' ? undefined : grupoId,
      ativo: ativoNovo,
      timeComercial: timeComercialNovo,
      fotoUrl: fotoBase64 || undefined,
    });
    if (!parsed.success) {
      setFormErrorUsuario(parsed.error.flatten().formErrors.join(' ') || 'Preencha os campos obrigatórios.');
      return;
    }
    setSalvandoUsuario(true);
    try {
      const novo = await criarUsuario(parsed.data);
      setUsuarios((prev) => [...prev, novo].sort((a, b) => a.login.localeCompare(b.login)));
      limparFormCriarUsuario();
      setModalCriarUsuarioOpen(false);
      showToast('Usuário criado com sucesso.');
    } catch (err) {
      setFormErrorUsuario(err instanceof Error ? err.message : 'Erro ao criar usuário.');
    } finally {
      setSalvandoUsuario(false);
    }
  };

  const abrirEditarUsuario = (u: Usuario) => {
    setEditandoUsuarioId(u.id);
    setEditLogin(u.login);
    setEditSenha('');
    setEditNome(u.nome ?? '');
    setEditEmail(u.email ?? '');
    setEditTelefone(u.telefone ?? '');
    setEditMatricula(u.matricula ?? '');
    setEditSetor(u.setor ?? '');
    setEditGrupoId(u.grupoId ?? '');
    setEditAtivo(u.ativo);
    setEditTimeComercial(parseTimeComercial(u.timeComercial ?? (u.isCommercialTeam ? 'so_aco' : 'nao')));
    setEditFotoPreview(u.fotoUrl ?? null);
    setEditFotoBase64(undefined);
    setFormErrorEditarUsuario('');
    setModalEditarUsuarioOpen(true);
  };

  const fecharFormEditarUsuario = () => {
    setEditandoUsuarioId(null);
    setEditLogin('');
    setEditSenha('');
    setEditNome('');
    setEditEmail('');
    setEditTelefone('');
    setEditMatricula('');
    setEditSetor('');
    setEditGrupoId('');
    setEditFotoPreview(null);
    setEditFotoBase64(undefined);
    setFormErrorEditarUsuario('');
    setSalvandoEditarUsuario(false);
    setEditAtivo(true);
    setEditTimeComercial('nao');
    setModalEditarUsuarioOpen(false);
  };

  const handleSubmitEditarUsuario = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editandoUsuarioId) return;
    setFormErrorEditarUsuario('');

    const payloadBase: Record<string, unknown> = {
      nome: editNome.trim() === '' ? null : editNome.trim(),
      email: editEmail.trim() === '' ? null : editEmail.trim(),
      telefone: editTelefone.trim() === '' ? null : normalizarTelefoneParaSalvar(editTelefone),
      matricula: editMatricula.trim() || null,
      grupoId: editGrupoId === '' ? null : Number(editGrupoId),
      ativo: editAtivo,
      timeComercial: editTimeComercial,
    };
    if (editSenha.trim()) payloadBase.senha = editSenha.trim();
    if (editFotoBase64 !== undefined) payloadBase.fotoUrl = editFotoBase64;

    const parsed = atualizarUsuarioSchema.safeParse(payloadBase);
    if (!parsed.success) {
      setFormErrorEditarUsuario(parsed.error.flatten().formErrors.join(' ') || 'Preencha os campos.');
      return;
    }

    setSalvandoEditarUsuario(true);
    try {
      await atualizarUsuario(editandoUsuarioId, parsed.data);
      await carregar();
      showToast('Usuário atualizado com sucesso.');
      fecharFormEditarUsuario();
    } catch (err) {
      setFormErrorEditarUsuario(err instanceof Error ? err.message : 'Erro ao atualizar usuário.');
    } finally {
      setSalvandoEditarUsuario(false);
    }
  };

  const abrirNovoGrupo = () => {
    setEditandoGrupoId(null);
    setGrupoNome('');
    setGrupoDescricao('');
    setGrupoPermissoes([]);
    setGrupoRhPermissoes(createDefaultRhGroupPermissions());
    setGrupoRhPermissoesLoading(false);
    setGrupoAtivo(true);
    setGrupoTelaPrincipal('');
    setGrupoLogoutMinutos('');
    setPrioridadePendenciasPorUsuario({});
    setFormErrorGrupo('');
    setModalGrupoOpen(true);
  };

  const abrirEditarGrupo = (g: Grupo) => {
    setEditandoGrupoId(g.id);
    setGrupoNome(g.nome);
    setGrupoDescricao(g.descricao ?? '');
    setGrupoPermissoes((g.permissoes ?? []).filter((p) => !isPermissaoPrioridadePendenciasUsuario(p)));
    setGrupoRhPermissoes(createDefaultRhGroupPermissions());
    setGrupoRhPermissoesLoading(true);
    void obterRhPermissoesGrupo(g.id)
      .then((permissions) => {
        setGrupoRhPermissoes(cloneGroupPermissions(permissions as RhGroupPermissions));
      })
      .catch(() => {
        setGrupoRhPermissoes(createDefaultRhGroupPermissions());
      })
      .finally(() => {
        setGrupoRhPermissoesLoading(false);
      });
    const matrix: Record<number, string[]> = {};
    for (const u of usuarios.filter((x) => x.grupoId === g.id)) {
      matrix[u.id] = prioridadePendenciasDePermissoesUsuario(u.permissoes);
    }
    setPrioridadePendenciasPorUsuario(matrix);
    setGrupoAtivo(g.ativo);
    setGrupoTelaPrincipal(g.telaPrincipalInicial ?? '');
    setGrupoLogoutMinutos(g.logoutInatividadeMinutos != null ? String(g.logoutInatividadeMinutos) : '');
    setFormErrorGrupo('');
    setModalGrupoOpen(true);
  };

  const fecharFormGrupo = () => {
    setEditandoGrupoId(null);
    setGrupoNome('');
    setGrupoDescricao('');
    setGrupoPermissoes([]);
    setGrupoRhPermissoes(createDefaultRhGroupPermissions());
    setGrupoRhPermissoesLoading(false);
    setGrupoAtivo(true);
    setGrupoTelaPrincipal('');
    setGrupoLogoutMinutos('');
    setPrioridadePendenciasPorUsuario({});
    setFormErrorGrupo('');
    setModalGrupoOpen(false);
  };

  const togglePermissao = (codigo: string) => {
    if (editandoGrupoMaster || isPermissaoPrioridadePendenciasUsuario(codigo)) return;
    setGrupoPermissoes((prev) => (prev.includes(codigo) ? prev.filter((p) => p !== codigo) : [...prev, codigo]));
  };

  const temHistoricoRequisicoes = grupoPermissoes.includes(PERMISSOES.ALMOX_KITS_REQUISICOES_HISTORICO)
    || grupoPermissoes.includes(PERMISSOES.ALMOX_KITS_REQUISICOES_HISTORICO_TODOS);
  const historicoRequisicoesTodos = grupoPermissoes.includes(PERMISSOES.ALMOX_KITS_REQUISICOES_HISTORICO_TODOS);

  const toggleHistoricoRequisicoes = () => {
    if (editandoGrupoMaster) return;
    setGrupoPermissoes((prev) => {
      if (prev.includes(PERMISSOES.ALMOX_KITS_REQUISICOES_HISTORICO) || prev.includes(PERMISSOES.ALMOX_KITS_REQUISICOES_HISTORICO_TODOS)) {
        return prev.filter(
          (p) => p !== PERMISSOES.ALMOX_KITS_REQUISICOES_HISTORICO && p !== PERMISSOES.ALMOX_KITS_REQUISICOES_HISTORICO_TODOS,
        );
      }
      return [...prev, PERMISSOES.ALMOX_KITS_REQUISICOES_HISTORICO];
    });
  };

  const escolherEscopoHistorico = (todos: boolean) => {
    if (editandoGrupoMaster) return;
    setGrupoPermissoes((prev) => {
      const semEscopo = prev.filter((p) => p !== PERMISSOES.ALMOX_KITS_REQUISICOES_HISTORICO_TODOS);
      const comHistorico = semEscopo.includes(PERMISSOES.ALMOX_KITS_REQUISICOES_HISTORICO)
        ? semEscopo
        : [...semEscopo, PERMISSOES.ALMOX_KITS_REQUISICOES_HISTORICO];
      return todos ? [...comHistorico, PERMISSOES.ALMOX_KITS_REQUISICOES_HISTORICO_TODOS] : comHistorico;
    });
  };

  const temLojaKitsModulo = grupoPermissoes.includes(PERMISSOES.LOJA_KITS_VER)
    || grupoPermissoes.includes(PERMISSOES.LOJA_KITS_MOVIMENTAR);
  const temLojaKitsInventario = grupoPermissoes.includes(PERMISSOES.LOJA_KITS_INVENTARIO);

  const temRecebimentoTotal = grupoPermissoes.includes(PERMISSOES.RECEBIMENTO_TOTAL);
  const temRecebimentoMesa =
    temRecebimentoTotal || grupoPermissoes.includes(PERMISSOES.RECEBIMENTO_MESA);
  const temRecebimentoDigitacao =
    temRecebimentoTotal || grupoPermissoes.includes(PERMISSOES.RECEBIMENTO_CONFERENTE);
  const temUsuarioConferente = grupoPermissoes.includes(PERMISSOES.RECEBIMENTO_USUARIO_CONFERENTE);

  const setPermissaoGrupo = (codigo: string, ligado: boolean, prev: string[]) => {
    if (ligado) return prev.includes(codigo) ? prev : [...prev, codigo];
    return prev.filter((p) => p !== codigo);
  };

  const toggleRecebimentoMesa = () => {
    if (editandoGrupoMaster) return;
    setGrupoPermissoes((prev) => {
      const ligado = prev.includes(PERMISSOES.RECEBIMENTO_TOTAL) || prev.includes(PERMISSOES.RECEBIMENTO_MESA);
      if (ligado) {
        return prev.filter((p) => p !== PERMISSOES.RECEBIMENTO_MESA && p !== PERMISSOES.RECEBIMENTO_TOTAL);
      }
      return setPermissaoGrupo(PERMISSOES.RECEBIMENTO_MESA, true, prev);
    });
  };

  const toggleRecebimentoDigitacao = () => {
    if (editandoGrupoMaster) return;
    setGrupoPermissoes((prev) => {
      const ligado =
        prev.includes(PERMISSOES.RECEBIMENTO_TOTAL) || prev.includes(PERMISSOES.RECEBIMENTO_CONFERENTE);
      if (ligado) {
        return prev.filter(
          (p) =>
            p !== PERMISSOES.RECEBIMENTO_CONFERENTE
            && p !== PERMISSOES.RECEBIMENTO_TOTAL
            && p !== PERMISSOES.RECEBIMENTO_USUARIO_CONFERENTE
        );
      }
      return setPermissaoGrupo(PERMISSOES.RECEBIMENTO_CONFERENTE, true, prev);
    });
  };

  const toggleUsuarioConferente = () => {
    if (editandoGrupoMaster) return;
    setGrupoPermissoes((prev) => {
      if (prev.includes(PERMISSOES.RECEBIMENTO_USUARIO_CONFERENTE)) {
        return prev.filter((p) => p !== PERMISSOES.RECEBIMENTO_USUARIO_CONFERENTE);
      }
      const comAcesso = prev.includes(PERMISSOES.RECEBIMENTO_TOTAL)
        ? prev
        : setPermissaoGrupo(PERMISSOES.RECEBIMENTO_CONFERENTE, true, prev);
      return setPermissaoGrupo(PERMISSOES.RECEBIMENTO_USUARIO_CONFERENTE, true, comAcesso);
    });
  };

  const toggleRecebimentoTotal = () => {
    if (editandoGrupoMaster) return;
    setGrupoPermissoes((prev) => {
      if (prev.includes(PERMISSOES.RECEBIMENTO_TOTAL)) {
        return prev.filter((p) => p !== PERMISSOES.RECEBIMENTO_TOTAL);
      }
      return [
        ...new Set([
          ...prev,
          PERMISSOES.RECEBIMENTO_MESA,
          PERMISSOES.RECEBIMENTO_CONFERENTE,
          PERMISSOES.RECEBIMENTO_TOTAL,
        ]),
      ];
    });
  };

  const toggleLojaKitsModulo = () => {
    if (editandoGrupoMaster) return;
    setGrupoPermissoes((prev) => {
      const ligado = prev.includes(PERMISSOES.LOJA_KITS_VER) || prev.includes(PERMISSOES.LOJA_KITS_MOVIMENTAR);
      if (ligado) {
        return prev.filter(
          (p) =>
            p !== PERMISSOES.LOJA_KITS_VER
            && p !== PERMISSOES.LOJA_KITS_MOVIMENTAR
            && p !== PERMISSOES.LOJA_KITS_INVENTARIO,
        );
      }
      return [...new Set([...prev, PERMISSOES.LOJA_KITS_VER, PERMISSOES.LOJA_KITS_MOVIMENTAR])];
    });
  };

  const toggleLojaKitsInventario = () => {
    if (editandoGrupoMaster) return;
    setGrupoPermissoes((prev) => {
      if (prev.includes(PERMISSOES.LOJA_KITS_INVENTARIO)) {
        return prev.filter((p) => p !== PERMISSOES.LOJA_KITS_INVENTARIO);
      }
      return [
        ...new Set([
          ...prev,
          PERMISSOES.LOJA_KITS_VER,
          PERMISSOES.LOJA_KITS_MOVIMENTAR,
          PERMISSOES.LOJA_KITS_INVENTARIO,
        ]),
      ];
    });
  };

  const togglePrioridadePendenciasUsuario = (usuarioId: number, codigo: string) => {
    if (editandoGrupoMaster) return;
    setPrioridadePendenciasPorUsuario((prev) => {
      const atual = prev[usuarioId] ?? [];
      const next = atual.includes(codigo) ? atual.filter((p) => p !== codigo) : [...atual, codigo];
      return { ...prev, [usuarioId]: next };
    });
  };

  const parseLogoutMinutosPayload = (): number | null => {
    const raw = grupoLogoutMinutos.trim();
    if (!raw) return null;
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 1 || n > 24 * 60) return null;
    return n;
  };

  const handleSubmitGrupo = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErrorGrupo('');
    if (!grupoNome.trim()) {
      setFormErrorGrupo('Nome do grupo é obrigatório.');
      return;
    }
    if (grupoTelaPrincipal) {
      const msg = mensagemSeTelaPrincipalInvalidaParaGrupo(grupoTelaPrincipal, grupoPermissoes);
      if (msg) {
        setFormErrorGrupo(msg);
        return;
      }
    }
    const logoutPayload = parseLogoutMinutosPayload();
    if (grupoLogoutMinutos.trim() && logoutPayload === null) {
      setFormErrorGrupo('Logout automático: informe um número inteiro de minutos entre 1 e 1440.');
      return;
    }
    setSalvandoGrupo(true);
    try {
      const telaPayload = grupoTelaPrincipal || null;
      const permsGrupoSalvar = grupoPermissoes.filter((p) => !isPermissaoPrioridadePendenciasUsuario(p));
      if (editandoGrupoId) {
        await atualizarGrupo(editandoGrupoId, {
          nome: grupoNome.trim(),
          descricao: grupoDescricao.trim() || null,
          permissoes: permsGrupoSalvar,
          rhPermissoes: cloneGroupPermissions(grupoRhPermissoes),
          ativo: grupoAtivo,
          telaPrincipalInicial: telaPayload,
          logoutInatividadeMinutos: logoutPayload,
        });
        for (const u of usuariosDoGrupoEditando) {
          await atualizarUsuario(u.id, {
            permissoes: prioridadePendenciasPorUsuario[u.id] ?? [],
            timeComercial: parseTimeComercial(u.timeComercial ?? (u.isCommercialTeam ? 'so_aco' : 'nao')),
          });
        }
        await carregar();
        showToast('Grupo e prioridades por usuário atualizados.');
      } else {
        await criarGrupo({
          nome: grupoNome.trim(),
          descricao: grupoDescricao.trim() || null,
          permissoes: permsGrupoSalvar,
          rhPermissoes: cloneGroupPermissions(grupoRhPermissoes),
          ativo: grupoAtivo,
          telaPrincipalInicial: telaPayload,
          logoutInatividadeMinutos: logoutPayload,
        });
        await carregar();
        showToast('Grupo criado com sucesso.');
      }
      fecharFormGrupo();
    } catch (err) {
      setFormErrorGrupo(err instanceof Error ? err.message : 'Erro ao salvar grupo.');
    } finally {
      setSalvandoGrupo(false);
    }
  };

  const handleExcluirUsuario = async (u: Usuario) => {
    if (!window.confirm(`Excluir o usuário "${u.login}"?`)) return;
    try {
      await excluirUsuario(u.id);
      await carregar();
      showToast('Usuário excluído.');
      if (editandoUsuarioId === u.id) fecharFormEditarUsuario();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao excluir usuário.');
    }
  };

  const handleExcluirGrupo = async (g: Grupo) => {
    if (g.isGrupoMaster || isGrupoMasterNome(g.nome)) {
      showToast('O grupo Master não pode ser excluído.');
      return;
    }
    if (!window.confirm(`Excluir o grupo "${g.nome}"?`)) return;
    try {
      await excluirGrupo(g.id);
      await carregar();
      showToast('Grupo excluído.');
      if (editandoGrupoId === g.id) fecharFormGrupo();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao excluir grupo.');
    }
  };

  const abrirDuplicarGrupo = (g: Grupo) => {
    setGrupoOrigemDuplicar(g);
    setDuplicarNome(`${g.nome} (cópia)`);
    setDuplicarDescricao(`Cópia de ${g.nome}`);
    setFormErrorDuplicar('');
    setModalDuplicarGrupoOpen(true);
  };

  const fecharDuplicarGrupo = () => {
    setModalDuplicarGrupoOpen(false);
    setGrupoOrigemDuplicar(null);
    setDuplicarNome('');
    setDuplicarDescricao('');
    setFormErrorDuplicar('');
    setSalvandoDuplicar(false);
  };

  const handleSubmitDuplicarGrupo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!grupoOrigemDuplicar) return;
    setFormErrorDuplicar('');
    const nome = duplicarNome.trim();
    if (!nome) {
      setFormErrorDuplicar('Nome do novo grupo é obrigatório.');
      return;
    }
    if (isGrupoMasterNome(nome)) {
      setFormErrorDuplicar('O nome Master é reservado ao grupo de acesso total do sistema.');
      return;
    }
    setSalvandoDuplicar(true);
    try {
      const origemNome = grupoOrigemDuplicar.nome;
      const novo = await duplicarGrupo(grupoOrigemDuplicar.id, {
        nome,
        descricao: duplicarDescricao.trim() || null,
      });
      await carregar();
      fecharDuplicarGrupo();
      showToast(`Grupo duplicado. Permissões herdadas de "${origemNome}".`);
      abrirEditarGrupo(novo);
    } catch (err) {
      setFormErrorDuplicar(err instanceof Error ? err.message : 'Erro ao duplicar grupo.');
    } finally {
      setSalvandoDuplicar(false);
    }
  };

  if (forbidden) {
    return (
      <div className="space-y-6">
        <h2 className="text-lg font-semibold text-slate-800 dark:text-slate-200">Gestão de usuários</h2>
        <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/20 p-6 text-center">
          <p className="text-amber-800 dark:text-amber-200 font-medium">Apenas usuários com permissão podem acessar esta página.</p>
        </div>
      </div>
    );
  }

  if (loading && usuarios.length === 0) {
    return <p className="text-slate-500 dark:text-slate-400">Carregando...</p>;
  }
  if (error && !forbidden) {
    return <p className="text-amber-600 dark:text-amber-400">{error}</p>;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-slate-800 dark:text-slate-200">{inGrupos ? 'Grupos de usuários' : 'Usuários cadastrados'}</h2>
        {inGrupos ? (
          <button type="button" onClick={abrirNovoGrupo} className="rounded-lg bg-primary-600 hover:bg-primary-700 text-white px-4 py-2 text-sm font-medium">
            Cadastrar novo grupo
          </button>
        ) : (
          <button type="button" onClick={() => { limparFormCriarUsuario(); setModalCriarUsuarioOpen(true); }} className="rounded-lg bg-primary-600 hover:bg-primary-700 text-white px-4 py-2 text-sm font-medium">
            Cadastrar novo usuário
          </button>
        )}
      </div>

      {!inGrupos && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-700/50 bg-white dark:bg-slate-800/50 p-4 grid grid-cols-1 md:grid-cols-4 gap-3">
          <input value={filtroUsuario} onChange={(e) => setFiltroUsuario(e.target.value)} placeholder="Filtrar por usuário" className="rounded-lg bg-slate-100 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 text-sm px-3 py-2" />
          <select value={filtroGrupo === '' ? '' : filtroGrupo} onChange={(e) => setFiltroGrupo(e.target.value === '' ? '' : Number(e.target.value))} className="rounded-lg bg-slate-100 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 text-sm px-3 py-2">
            <option value="">Todos os grupos</option>
            {grupos.map((g) => <option key={g.id} value={g.id}>{g.nome}</option>)}
          </select>
          <select value={filtroTime} onChange={(e) => setFiltroTime(e.target.value as typeof filtroTime)} className="rounded-lg bg-slate-100 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 text-sm px-3 py-2">
            <option value="todos">Todos os times</option>
            <option value="so_aco">Só Aço</option>
            <option value="lojas">Lojas</option>
            <option value="nao">Não</option>
          </select>
          <button type="button" onClick={() => { setFiltroUsuario(''); setFiltroGrupo(''); setFiltroTime('todos'); }} className="rounded-lg border border-slate-300 dark:border-slate-600 px-3 py-2 text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700">
            Limpar filtros
          </button>
        </div>
      )}

      {!inGrupos ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-700/50 bg-white dark:bg-slate-800/50 p-6 shadow-sm">
          <ul className="space-y-1">
            {usuariosFiltrados.map((u) => (
              <li key={u.id} className="flex items-center gap-3 py-3 px-3 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700/50 border-b border-slate-100 dark:border-slate-700/50 last:border-0">
                {u.fotoUrl ? (
                  <img src={u.fotoUrl} alt="" className="w-10 h-10 rounded-full object-cover border border-slate-200 dark:border-slate-600" />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-primary-100 dark:bg-primary-900/40 flex items-center justify-center text-primary-600 dark:text-primary-400 font-semibold text-sm">
                    {(u.nome || u.login).charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <span className="font-medium text-slate-800 dark:text-slate-200 block truncate">{u.login}</span>
                  <span className="text-xs text-slate-500 dark:text-slate-400 block truncate">
                    {u.nome || '—'} · {u.matricula ? `Mat. ${u.matricula}` : 'Sem matrícula'} · {u.setor || 'Sem setor'} · {u.grupo || 'Sem grupo'} · {u.ativo ? 'Ativo' : 'Inativo'} · Time comercial: {rotuloTimeComercial(parseTimeComercial(u.timeComercial ?? (u.isCommercialTeam ? 'so_aco' : 'nao')))}
                  </span>
                </div>
                <button type="button" onClick={() => abrirEditarUsuario(u)} className="shrink-0 text-primary-600 dark:text-primary-400 hover:underline text-sm">Editar</button>
                <button type="button" onClick={() => handleExcluirUsuario(u)} className="shrink-0 text-amber-600 dark:text-amber-400 hover:underline text-sm">Excluir</button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-700/50 bg-white dark:bg-slate-800/50 p-6">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-700">
                  <th className="text-left py-2 text-slate-500 dark:text-slate-400 font-medium">Nome</th>
                  <th className="text-left py-2 text-slate-500 dark:text-slate-400 font-medium">Descrição</th>
                  <th className="text-left py-2 text-slate-500 dark:text-slate-400 font-medium">Usuários</th>
                  <th className="text-left py-2 text-slate-500 dark:text-slate-400 font-medium">Ações</th>
                </tr>
              </thead>
              <tbody>
                {grupos.map((g) => (
                  <tr key={g.id} className="border-b border-slate-200 dark:border-slate-700 last:border-0">
                    <td className="py-2 text-slate-800 dark:text-slate-200 font-medium">{g.nome}</td>
                    <td className="py-2 text-slate-600 dark:text-slate-400">{g.descricao || '—'} · {g.ativo ? 'Ativo' : 'Inativo'}</td>
                    <td className="py-2 text-slate-600 dark:text-slate-400">{g.totalUsuarios ?? 0}</td>
                    <td className="py-2 flex flex-wrap gap-2">
                      <button type="button" onClick={() => abrirEditarGrupo(g)} className="text-primary-600 dark:text-primary-400 hover:underline text-sm">Editar</button>
                      <button type="button" onClick={() => abrirDuplicarGrupo(g)} className="text-emerald-700 dark:text-emerald-400 hover:underline text-sm" title="Cria um novo grupo herdando apenas as permissões">Duplicar</button>
                      {!(g.isGrupoMaster || isGrupoMasterNome(g.nome)) && (
                        <button type="button" onClick={() => handleExcluirGrupo(g)} className="text-amber-600 dark:text-amber-400 hover:underline text-sm">Excluir</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {modalCriarUsuarioOpen && (
        <ModalContainer title="Cadastrar novo usuário" onClose={() => setModalCriarUsuarioOpen(false)}>
          <form onSubmit={handleSubmitUsuario} className="space-y-4">
            <div className="flex gap-4 items-start">
              <div className="flex-shrink-0">
                <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">Foto</label>
                <label className="w-20 h-20 rounded-full border-2 border-dashed border-slate-300 dark:border-slate-600 flex items-center justify-center cursor-pointer hover:border-primary-500 dark:hover:border-primary-400 bg-slate-50 dark:bg-slate-700/50 text-slate-400 dark:text-slate-500 text-2xl">
                  {fotoPreview ? <img src={fotoPreview} alt="" className="w-20 h-20 rounded-full object-cover" /> : <span>👤</span>}
                  <input type="file" accept="image/jpeg,image/png,image/gif,image/webp" onChange={handleFotoChange} className="sr-only" />
                </label>
              </div>
              <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-3">
                <div><label className="block text-xs mb-1">Login</label><input value={login} onChange={(e) => setLogin(e.target.value)} className="w-full rounded-lg bg-slate-100 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 px-3 py-2 text-sm" /></div>
                <div className="md:col-span-2">
                  <SingleSelectWithSearch
                    label="Matrícula"
                    placeholder="Busque a matrícula ou o nome. Use % como curinga."
                    options={opcoesMatricula(colaboradores)}
                    value={opcoesMatricula(colaboradores).find((o) => o.uniqueKey === matricula) ?? null}
                    onChange={(opcao) => {
                      const colab = colaboradorDaOpcao(opcao);
                      setMatricula(colab?.matricula ?? '');
                      setSetor(colab?.setor ?? '');
                      if (colab?.nome) setNome(colab.nome);
                    }}
                    labelClass="block text-xs mb-1"
                    inputClass="w-full rounded-lg bg-slate-100 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 px-3 py-2 text-sm"
                    fillContainer
                    dropdownInFlow
                    listMaxHeight="180px"
                    dropdownZIndex={10070}
                  />
                </div>
                <div><label className="block text-xs mb-1">Nome *</label><input value={nome} onChange={(e) => setNome(e.target.value)} className="w-full rounded-lg bg-slate-100 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 px-3 py-2 text-sm" /></div>
                <div><label className="block text-xs mb-1">Setor</label><input value={setor} readOnly disabled className="w-full rounded-lg bg-slate-200/70 dark:bg-slate-900/80 border border-slate-300 dark:border-slate-600 px-3 py-2 text-sm text-slate-500" /></div>
                <div><label className="block text-xs mb-1">E-mail</label><input value={email} onChange={(e) => setEmail(e.target.value)} className="w-full rounded-lg bg-slate-100 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 px-3 py-2 text-sm" /></div>
                <div><label className="block text-xs mb-1">Telefone</label><input value={telefone} onChange={(e) => setTelefone(formatarTelefoneInput(e.target.value))} placeholder="(XX) XXXXX-XXXX" className="w-full rounded-lg bg-slate-100 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 px-3 py-2 text-sm" /></div>
                <div><label className="block text-xs mb-1">Senha *</label><input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} className="w-full rounded-lg bg-slate-100 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 px-3 py-2 text-sm" /></div>
                <div>
                  <label className="block text-xs mb-1">Grupo *</label>
                  <select value={grupoId === '' ? '' : grupoId} onChange={(e) => setGrupoId(e.target.value === '' ? '' : Number(e.target.value))} className="w-full rounded-lg bg-slate-100 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 px-3 py-2 text-sm">
                    <option value="">Selecione</option>
                    {gruposParaSelect.map((g) => <option key={g.id} value={g.id}>{g.nome}</option>)}
                  </select>
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs mb-1 text-slate-500 dark:text-slate-400">Logout automático por inatividade</label>
                  <p className="text-xs text-slate-600 dark:text-slate-400 rounded-lg bg-slate-50 dark:bg-slate-700/40 px-3 py-2 border border-slate-200 dark:border-slate-600">
                    {logoutMinutosGrupoNovo != null
                      ? `O grupo selecionado desconecta após ${logoutMinutosGrupoNovo} minuto(s) sem interação no sistema.`
                      : 'O grupo selecionado não define limite de inatividade (configure em Grupos de usuários).'}
                  </p>
                </div>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={ativoNovo} onChange={(e) => setAtivoNovo(e.target.checked)} /> Usuário ativo</label>
                <div>
                  <label className="block text-xs mb-1">Time comercial</label>
                  <select value={timeComercialNovo} onChange={(e) => setTimeComercialNovo(parseTimeComercial(e.target.value))} className="w-full rounded-lg bg-slate-100 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 px-3 py-2 text-sm">
                    {OPCOES_TIME_COMERCIAL.map((op) => (
                      <option key={op.value} value={op.value}>{op.label}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
            {formErrorUsuario && <p className="text-amber-600 dark:text-amber-400 text-sm">{formErrorUsuario}</p>}
            <div className="flex gap-2">
              <button type="submit" disabled={salvandoUsuario} className="rounded-lg bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white px-4 py-2 text-sm font-medium">{salvandoUsuario ? 'Criando...' : 'Criar usuário'}</button>
              <button type="button" onClick={() => setModalCriarUsuarioOpen(false)} className="rounded-lg border border-slate-300 dark:border-slate-600 px-4 py-2 text-sm">Cancelar</button>
            </div>
          </form>
        </ModalContainer>
      )}

      {modalEditarUsuarioOpen && (
        <ModalContainer title={`Editar usuário ${editLogin}`} onClose={fecharFormEditarUsuario}>
          <form onSubmit={handleSubmitEditarUsuario} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="md:col-span-2">
                <SingleSelectWithSearch
                  label="Matrícula"
                  placeholder="Busque a matrícula ou o nome. Use % como curinga."
                  options={opcoesMatricula(colaboradores, editMatricula)}
                  value={opcoesMatricula(colaboradores, editMatricula).find((o) => o.uniqueKey === editMatricula) ?? null}
                  onChange={(opcao) => {
                    const colab = colaboradorDaOpcao(opcao);
                    setEditMatricula(colab?.matricula ?? '');
                    setEditSetor(colab?.setor ?? '');
                    if (colab?.nome) setEditNome(colab.nome);
                  }}
                  labelClass="block text-xs mb-1"
                  inputClass="w-full rounded-lg bg-slate-100 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 px-3 py-2 text-sm"
                  fillContainer
                  dropdownInFlow
                  listMaxHeight="180px"
                  dropdownZIndex={10070}
                />
              </div>
              <div><label className="block text-xs mb-1">Nome</label><input value={editNome} onChange={(e) => setEditNome(e.target.value)} className="w-full rounded-lg bg-slate-100 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 px-3 py-2 text-sm" /></div>
              <div><label className="block text-xs mb-1">Setor</label><input value={editSetor} readOnly disabled className="w-full rounded-lg bg-slate-200/70 dark:bg-slate-900/80 border border-slate-300 dark:border-slate-600 px-3 py-2 text-sm text-slate-500" /></div>
              <div><label className="block text-xs mb-1">E-mail</label><input value={editEmail} onChange={(e) => setEditEmail(e.target.value)} className="w-full rounded-lg bg-slate-100 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 px-3 py-2 text-sm" /></div>
              <div><label className="block text-xs mb-1">Telefone</label><input value={editTelefone} onChange={(e) => setEditTelefone(formatarTelefoneInput(e.target.value))} placeholder="(XX) XXXXX-XXXX" className="w-full rounded-lg bg-slate-100 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 px-3 py-2 text-sm" /></div>
              <div><label className="block text-xs mb-1">Senha (opcional)</label><input type="password" value={editSenha} onChange={(e) => setEditSenha(e.target.value)} className="w-full rounded-lg bg-slate-100 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 px-3 py-2 text-sm" /></div>
              <div>
                <label className="block text-xs mb-1">Grupo</label>
                <select value={editGrupoId === '' ? '' : editGrupoId} onChange={(e) => setEditGrupoId(e.target.value === '' ? '' : Number(e.target.value))} className="w-full rounded-lg bg-slate-100 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 px-3 py-2 text-sm">
                  <option value="">Sem grupo</option>
                  {gruposParaSelect.map((g) => <option key={g.id} value={g.id}>{g.nome}</option>)}
                </select>
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs mb-1 text-slate-500 dark:text-slate-400">Logout automático por inatividade</label>
                <p className="text-xs text-slate-600 dark:text-slate-400 rounded-lg bg-slate-50 dark:bg-slate-700/40 px-3 py-2 border border-slate-200 dark:border-slate-600">
                  {logoutMinutosGrupoSelecionado != null
                    ? `O grupo selecionado desconecta após ${logoutMinutosGrupoSelecionado} minuto(s) sem interação no sistema.`
                    : 'O grupo selecionado não define limite de inatividade (configure em Grupos de usuários).'}
                </p>
              </div>
              <div className="flex items-center gap-5">
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={editAtivo} onChange={(e) => setEditAtivo(e.target.checked)} /> Usuário ativo</label>
                <div>
                  <label className="block text-xs mb-1">Time comercial</label>
                  <select value={editTimeComercial} onChange={(e) => setEditTimeComercial(parseTimeComercial(e.target.value))} className="w-full rounded-lg bg-slate-100 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 px-3 py-2 text-sm">
                    {OPCOES_TIME_COMERCIAL.map((op) => (
                      <option key={op.value} value={op.value}>{op.label}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs mb-1">Foto</label>
                <input type="file" accept="image/jpeg,image/png,image/gif,image/webp" onChange={handleEditFotoChange} className="w-full text-sm" />
                {editFotoPreview && <img src={editFotoPreview} alt="" className="w-14 h-14 mt-2 rounded-full object-cover" />}
              </div>
            </div>
            {formErrorEditarUsuario && <p className="text-amber-600 dark:text-amber-400 text-sm">{formErrorEditarUsuario}</p>}
            <div className="flex gap-2">
              <button type="submit" disabled={salvandoEditarUsuario} className="rounded-lg bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white px-4 py-2 text-sm font-medium">{salvandoEditarUsuario ? 'Salvando...' : 'Salvar alterações'}</button>
              <button type="button" onClick={fecharFormEditarUsuario} className="rounded-lg border border-slate-300 dark:border-slate-600 px-4 py-2 text-sm">Cancelar</button>
            </div>
          </form>
        </ModalContainer>
      )}

      {modalGrupoOpen && (
        <ModalContainer title={editandoGrupoId ? 'Editar grupo' : 'Cadastrar novo grupo'} onClose={fecharFormGrupo} wide>
          <form onSubmit={handleSubmitGrupo} className="space-y-4">
            <div><label className="block text-xs mb-1">Nome do grupo</label><input value={grupoNome} onChange={(e) => setGrupoNome(e.target.value)} disabled={editandoGrupoMaster} className="w-full rounded-lg bg-slate-100 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 px-3 py-2 text-sm" /></div>
            <div><label className="block text-xs mb-1">Descrição</label><input value={grupoDescricao} onChange={(e) => setGrupoDescricao(e.target.value)} className="w-full rounded-lg bg-slate-100 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 px-3 py-2 text-sm" /></div>
            <div>
              <label className="block text-xs mb-1 text-slate-700 dark:text-slate-300">Tela principal ao iniciar</label>
              <select
                value={grupoTelaPrincipal}
                onChange={(e) => setGrupoTelaPrincipal(e.target.value)}
                className="w-full rounded-lg bg-slate-100 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 px-3 py-2 text-sm text-slate-800 dark:text-slate-100"
              >
                <option value="">Padrão do sistema</option>
                {OPCOES_TELA_PRINCIPAL.map((o) => (
                  <option key={o.key} value={o.key}>
                    {o.label}
                  </option>
                ))}
              </select>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Usuários deste grupo passam a abrir nesta tela ao entrar no sistema. É necessário que o grupo tenha permissão para acessar a área escolhida.
              </p>
            </div>
            <div>
              <label className="block text-xs mb-1 text-slate-700 dark:text-slate-300">Logout automático por inatividade (minutos)</label>
              <input
                type="number"
                min={1}
                max={1440}
                value={grupoLogoutMinutos}
                onChange={(e) => setGrupoLogoutMinutos(e.target.value)}
                placeholder="Vazio = sem logout automático"
                className="w-full rounded-lg bg-slate-100 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 px-3 py-2 text-sm"
              />
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Usuários deste grupo serão desconectados após esse tempo sem interação no sistema (medida de segurança).
              </p>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={grupoAtivo} onChange={(e) => setGrupoAtivo(e.target.checked)} /> Grupo ativo</label>
            <div className="space-y-3">
              <div className="text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wide">Permissões do Gestão Smart</div>
              {agruparPermissoes(permissoesLista).map(({ secao, itens }) => (
                <div key={secao} className="rounded-lg border border-slate-200 dark:border-slate-600/50 p-3 bg-slate-50/50 dark:bg-slate-800/30">
                  <div className="text-xs font-semibold text-slate-600 dark:text-slate-400 mb-2 uppercase tracking-wide">{secao}</div>
                  {secao === 'Recebimento' ? (
                    <div className="space-y-2">
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Módulos do menu Recebimento. Mesa delibera o conferente; Recebimento é a digitação às cegas.
                        Só quem está marcado como Usuário conferente aparece na lista de conferentes da Mesa.
                        O histórico das conferências enviadas é uma permissão à parte.
                      </p>
                      <label
                        className={`flex items-center gap-2 text-sm text-slate-800 dark:text-slate-100 ${
                          editandoGrupoMaster ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={temRecebimentoMesa}
                          onChange={toggleRecebimentoMesa}
                          disabled={editandoGrupoMaster}
                        />
                        Mesa
                      </label>
                      <label
                        className={`flex items-center gap-2 text-sm text-slate-800 dark:text-slate-100 ${
                          editandoGrupoMaster ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={temRecebimentoDigitacao}
                          onChange={toggleRecebimentoDigitacao}
                          disabled={editandoGrupoMaster}
                        />
                        Recebimento
                      </label>
                      <label
                        className={`ml-6 pl-3 border-l-2 border-slate-300 dark:border-slate-600 flex items-center gap-2 text-sm text-slate-800 dark:text-slate-100 ${
                          editandoGrupoMaster ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
                        }`}
                        title={
                          editandoGrupoMaster
                            ? 'O grupo Master não é classificado como conferente. Use um grupo próprio para os conferentes.'
                            : 'Os usuários deste grupo passam a aparecer na lista de conferentes da Mesa.'
                        }
                      >
                        <input
                          type="checkbox"
                          checked={!editandoGrupoMaster && temUsuarioConferente}
                          onChange={toggleUsuarioConferente}
                          disabled={editandoGrupoMaster}
                        />
                        Usuário conferente
                      </label>
                      <label
                        className={`flex items-center gap-2 text-sm text-slate-800 dark:text-slate-100 ${
                          editandoGrupoMaster ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={temRecebimentoTotal}
                          onChange={toggleRecebimentoTotal}
                          disabled={editandoGrupoMaster}
                        />
                        Permissão total
                      </label>
                      {itens.length > 0 ? (
                        <div className="flex flex-wrap gap-x-4 gap-y-2">
                          {itens.map((p) => (
                            <label key={p.codigo} className="flex items-center gap-2 text-sm cursor-pointer text-slate-800 dark:text-slate-100">
                              <input type="checkbox" checked={grupoPermissoes.includes(p.codigo)} onChange={() => togglePermissao(p.codigo)} disabled={editandoGrupoMaster} />
                              {p.label}
                            </label>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ) : secao === 'Qualidade' ? (
                    <QualidadeGrupoPermissoes
                      permissoes={grupoPermissoes}
                      disabled={editandoGrupoMaster}
                      onChange={setGrupoPermissoes}
                    />
                  ) : secao === 'KPIs' ? (
                    <div className="space-y-2">
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Cada checkbox libera exclusivamente o painel correspondente no hub KPIs. Permissões PCP/Produção não substituem estas permissões.
                      </p>
                      <div className="flex flex-wrap gap-x-4 gap-y-2">
                        {itens.map((p) => (
                          <label key={p.codigo} className="flex items-center gap-2 text-sm cursor-pointer text-slate-800 dark:text-slate-100">
                            <input type="checkbox" checked={grupoPermissoes.includes(p.codigo)} onChange={() => togglePermissao(p.codigo)} disabled={editandoGrupoMaster} />
                            {p.label}
                          </label>
                        ))}
                      </div>
                    </div>
                  ) : secao === 'Loja' ? (
                    <div className="space-y-2">
                      <div className="space-y-1">
                        <label className="flex items-center gap-2 text-sm cursor-pointer text-slate-800 dark:text-slate-100">
                          <input
                            type="checkbox"
                            checked={temLojaKitsModulo}
                            onChange={toggleLojaKitsModulo}
                            disabled={editandoGrupoMaster}
                          />
                          Controle de estoque de kits loja
                        </label>
                        <label
                          className={`ml-6 pl-3 border-l-2 border-slate-300 dark:border-slate-600 flex items-center gap-2 text-sm text-slate-800 dark:text-slate-100 ${
                            temLojaKitsModulo && !editandoGrupoMaster ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={temLojaKitsInventario}
                            onChange={toggleLojaKitsInventario}
                            disabled={editandoGrupoMaster || !temLojaKitsModulo}
                          />
                          Inventário
                        </label>
                      </div>
                      {itens.length > 0 ? (
                        <div className="flex flex-wrap gap-x-4 gap-y-2">
                          {itens.map((p) => (
                            <label key={p.codigo} className="flex items-center gap-2 text-sm cursor-pointer text-slate-800 dark:text-slate-100">
                              <input type="checkbox" checked={grupoPermissoes.includes(p.codigo)} onChange={() => togglePermissao(p.codigo)} disabled={editandoGrupoMaster} />
                              {p.label}
                            </label>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ) : secao === 'Almoxarifado kits' ? (
                    <div className="space-y-2">
                      <div className="flex flex-wrap gap-x-4 gap-y-2">
                        {itens
                          .filter((p) => p.codigo !== PERMISSOES.ALMOX_KITS_REQUISICOES_HISTORICO)
                          .map((p) => (
                            <label key={p.codigo} className="flex items-center gap-2 text-sm cursor-pointer text-slate-800 dark:text-slate-100">
                              <input type="checkbox" checked={grupoPermissoes.includes(p.codigo)} onChange={() => togglePermissao(p.codigo)} disabled={editandoGrupoMaster} />
                              {p.label}
                            </label>
                          ))}
                      </div>
                      <label
                        className={`flex items-center gap-2 text-sm text-slate-800 dark:text-slate-100 ${
                          editandoGrupoMaster ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={temHistoricoRequisicoes}
                          onChange={toggleHistoricoRequisicoes}
                          disabled={editandoGrupoMaster}
                        />
                        Ver histórico de requisições
                      </label>
                      {temHistoricoRequisicoes ? (
                        <div className="ml-6 space-y-1 border-l-2 border-slate-300 pl-3 dark:border-slate-600">
                          <label
                            className={`flex items-center gap-2 text-sm text-slate-800 dark:text-slate-100 ${
                              editandoGrupoMaster ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
                            }`}
                          >
                            <input
                              type="radio"
                              name="almox-kits-historico-escopo"
                              checked={historicoRequisicoesTodos}
                              onChange={() => escolherEscopoHistorico(true)}
                              disabled={editandoGrupoMaster}
                            />
                            Ver requisições de todos
                          </label>
                          <label
                            className={`flex items-center gap-2 text-sm text-slate-800 dark:text-slate-100 ${
                              editandoGrupoMaster ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
                            }`}
                          >
                            <input
                              type="radio"
                              name="almox-kits-historico-escopo"
                              checked={!historicoRequisicoesTodos}
                              onChange={() => escolherEscopoHistorico(false)}
                              disabled={editandoGrupoMaster}
                            />
                            Apenas as do próprio usuário
                          </label>
                        </div>
                      ) : null}
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-x-4 gap-y-2">
                      {itens.map((p) => (
                        <label key={p.codigo} className="flex items-center gap-2 text-sm cursor-pointer text-slate-800 dark:text-slate-100">
                          <input type="checkbox" checked={grupoPermissoes.includes(p.codigo)} onChange={() => togglePermissao(p.codigo)} disabled={editandoGrupoMaster} />
                          {p.label}
                        </label>
                      ))}
                    </div>
                  )}
                  {secao === 'Compras' ? (
                    <QuadroPrioridadePendenciasGrupo
                      editandoGrupoId={editandoGrupoId}
                      usuariosDoGrupo={usuariosDoGrupoEditando}
                      prioridadePendenciasPorUsuario={prioridadePendenciasPorUsuario}
                      editandoGrupoMaster={editandoGrupoMaster}
                      onToggle={togglePrioridadePendenciasUsuario}
                    />
                  ) : null}
                </div>
              ))}
            </div>
            {grupoRhPermissoesLoading ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-4 text-center">Carregando permissões RH…</p>
            ) : (
              <GrupoRhPermissoesPanel
                value={grupoRhPermissoes}
                onChange={setGrupoRhPermissoes}
                hasRhAccess={grupoPermissoes.includes(PERMISSOES.RH_VER)}
                onRhAccessChange={(enabled) =>
                  setGrupoPermissoes((prev) => setPermissaoGrupo(PERMISSOES.RH_VER, enabled, prev))
                }
                disabled={editandoGrupoMaster}
              />
            )}
            {formErrorGrupo && <p className="text-amber-600 dark:text-amber-400 text-sm">{formErrorGrupo}</p>}
            <div className="flex gap-2">
              <button type="submit" disabled={salvandoGrupo} className="rounded-lg bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white px-4 py-2 text-sm font-medium">
                {salvandoGrupo ? 'Salvando...' : editandoGrupoId ? 'Salvar alterações' : 'Criar grupo'}
              </button>
              <button type="button" onClick={fecharFormGrupo} className="rounded-lg border border-slate-300 dark:border-slate-600 px-4 py-2 text-sm">Cancelar</button>
            </div>
          </form>
        </ModalContainer>
      )}

      {modalDuplicarGrupoOpen && grupoOrigemDuplicar && (
        <ModalContainer title="Duplicar grupo" onClose={fecharDuplicarGrupo}>
          <form onSubmit={(e) => void handleSubmitDuplicarGrupo(e)} className="space-y-4">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              O novo grupo herda as <strong>permissões</strong> de{' '}
              <strong>{grupoOrigemDuplicar.nome}</strong> (incluindo permissões RH, se houver).
              Usuários, tela inicial e logout por inatividade <strong>não</strong> são copiados.
            </p>
            <div>
              <label className="block text-xs mb-1">Nome do novo grupo *</label>
              <input
                value={duplicarNome}
                onChange={(e) => setDuplicarNome(e.target.value)}
                className="w-full rounded-lg bg-slate-100 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 px-3 py-2 text-sm"
                autoFocus
              />
            </div>
            <div>
              <label className="block text-xs mb-1">Descrição</label>
              <input
                value={duplicarDescricao}
                onChange={(e) => setDuplicarDescricao(e.target.value)}
                className="w-full rounded-lg bg-slate-100 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 px-3 py-2 text-sm"
              />
            </div>
            {formErrorDuplicar && (
              <p className="text-amber-600 dark:text-amber-400 text-sm">{formErrorDuplicar}</p>
            )}
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={salvandoDuplicar}
                className="rounded-lg bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white px-4 py-2 text-sm font-medium"
              >
                {salvandoDuplicar ? 'Duplicando…' : 'Duplicar e editar'}
              </button>
              <button
                type="button"
                onClick={fecharDuplicarGrupo}
                className="rounded-lg border border-slate-300 dark:border-slate-600 px-4 py-2 text-sm"
              >
                Cancelar
              </button>
            </div>
          </form>
        </ModalContainer>
      )}

      {toast && (
        <div className="fixed bottom-4 right-4 rounded-lg bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 px-4 py-2 text-slate-800 dark:text-slate-100 shadow-lg z-50">
          {toast}
        </div>
      )}
    </div>
  );
}



