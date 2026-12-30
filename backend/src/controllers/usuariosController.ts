import type { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { prisma } from '../config/prisma.js';
import { criarUsuarioSchema, atualizarUsuarioSchema } from '../validators/usuarios.js';
import { PERMISSOES } from '../config/permissoes.js';
import { getPermissoesUsuario } from '../middleware/requirePermission.js';
import {
  getGrupoMasterId,
  isGrupoMasterNome,
  podeGerenciarAtribuicaoGrupoMaster,
  podeGerenciarRemocaoGrupoMaster,
} from '../config/grupoMaster.js';
import {
  isCommercialTeamTime,
  parseTimeComercial,
  stripCommercialTeamFlags,
  timeComercialFromPerms,
  withTimeComercialFlag,
  type TimeComercial,
} from '../utils/timeComercial.js';
import {
  colaboradorOrganicoAtivo,
  listarColaboradoresOrganicoAtivos,
  obterColaboradorOrganico,
} from '../utils/usuarioOrganico.js';

function parsePermissoes(json: string | null | undefined): string[] {
  if (!json) return [];
  try {
    const arr = JSON.parse(json) as string[];
    return arr.filter((p) => typeof p === 'string');
  } catch {
    return [];
  }
}

function serializePermissoes(permissoes: string[] | null | undefined): string {
  return JSON.stringify(Array.isArray(permissoes) ? permissoes : []);
}

function resolverTimeComercialPayload(
  timeComercial: unknown,
  isCommercialTeam: boolean | undefined
): TimeComercial | undefined {
  const parsed = parseTimeComercial(timeComercial);
  if (parsed) return parsed;
  if (isCommercialTeam === true) return 'so_aco';
  if (isCommercialTeam === false) return 'nao';
  return undefined;
}

function usuarioPublico(u: {
  id: number;
  login: string;
  nome: string | null;
  email: string | null;
  telefone: string | null;
  matricula?: string | null;
  setor?: string | null;
  ativo: boolean;
  permissoes: string | null;
  grupoId: number | null;
  fotoUrl: string | null;
  createdAt: Date;
  grupo?: { nome: string } | null;
}) {
  const perms = parsePermissoes(u.permissoes);
  const timeComercial = timeComercialFromPerms(perms);
  return {
    id: u.id,
    login: u.login,
    nome: u.nome,
    email: u.email ?? null,
    telefone: u.telefone ?? null,
    matricula: u.matricula ?? null,
    setor: u.setor ?? null,
    ativo: u.ativo,
    permissoes: stripCommercialTeamFlags(perms),
    timeComercial,
    isCommercialTeam: isCommercialTeamTime(timeComercial),
    grupoId: u.grupoId,
    fotoUrl: u.fotoUrl ?? null,
    grupo: u.grupo?.nome ?? null,
    createdAt: u.createdAt,
  };
}

async function resolverVinculoOrganico(
  matricula: string | null | undefined,
  matriculaAtual: string | null,
): Promise<{ matricula: string | null; setor: string | null; nome: string | null } | { erro: string }> {
  const chave = String(matricula ?? '').trim();
  if (!chave) return { matricula: null, setor: null, nome: null };
  const colaborador = await obterColaboradorOrganico(chave);
  if (!colaborador) return { erro: 'Matrícula não encontrada no orgânico.' };
  const mesmaAtual = matriculaAtual != null && matriculaAtual.trim() === colaborador.matricula;
  if (!colaboradorOrganicoAtivo(colaborador.status) && !mesmaAtual) {
    return { erro: 'Escolha uma matrícula ativa do orgânico.' };
  }
  return {
    matricula: colaborador.matricula,
    setor: colaborador.setor || null,
    nome: colaborador.nome || null,
  };
}

/**
 * GET /api/usuarios/colaboradores-ativos — matrículas ativas do orgânico.
 */
export async function listarColaboradoresAtivos(_req: Request, res: Response): Promise<void> {
  try {
    res.json(await listarColaboradoresOrganicoAtivos());
  } catch (err) {
    console.error('listarColaboradoresAtivos', err);
    res.status(503).json({ error: 'Erro ao listar colaboradores do orgânico.' });
  }
}

/**
 * GET /api/usuarios - lista usuários (apenas master).
 */
export async function listarUsuarios(_req: Request, res: Response): Promise<void> {
  try {
    const usuarios = await prisma.usuario.findMany({
      select: {
        id: true,
        login: true,
        nome: true,
        email: true,
        telefone: true,
        matricula: true,
        setor: true,
        ativo: true,
        permissoes: true,
        grupoId: true,
        fotoUrl: true,
        createdAt: true,
        grupo: { select: { id: true, nome: true } },
      },
      orderBy: { login: 'asc' },
    });
    res.json(usuarios.map((u) => usuarioPublico(u)));
  } catch (err) {
    console.error('listarUsuarios', err);
    res.status(503).json({ error: 'Erro ao listar usuários.' });
  }
}

/**
 * POST /api/usuarios - cria usuário (apenas master).
 */
export async function criarUsuario(req: Request, res: Response): Promise<void> {
  const parsed = criarUsuarioSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados inválidos', details: parsed.error.flatten() });
    return;
  }
  const { login: loginUser, senha, nome, email, telefone, matricula, grupoId, fotoUrl, ativo, permissoes, isCommercialTeam, timeComercial } =
    parsed.data;
  const time = resolverTimeComercialPayload(timeComercial, isCommercialTeam) ?? 'nao';

  const loginReq = req.user?.login;
  if (loginReq && grupoId) {
    const grupoDestino = await prisma.grupoUsuario.findUnique({ where: { id: grupoId }, select: { nome: true } });
    if (grupoDestino && isGrupoMasterNome(grupoDestino.nome)) {
      const permsReq = await getPermissoesUsuario(loginReq);
      if (!podeGerenciarAtribuicaoGrupoMaster(permsReq)) {
        res.status(403).json({ error: 'Sem permissão para atribuir usuários ao grupo Master.' });
        return;
      }
    }
  }

  const vinculo = await resolverVinculoOrganico(matricula, null);
  if ('erro' in vinculo) {
    res.status(400).json({ error: vinculo.erro });
    return;
  }

  try {
    const senhaHash = await bcrypt.hash(senha, 10);
    const usuario = await prisma.usuario.create({
      data: {
        login: loginUser,
        senhaHash,
        nome: vinculo.nome ?? nome,
        email: email || null,
        telefone: telefone || null,
        matricula: vinculo.matricula,
        setor: vinculo.setor,
        grupoId: grupoId ?? null,
        fotoUrl: fotoUrl ?? null,
        ativo: ativo ?? true,
        permissoes: serializePermissoes(withTimeComercialFlag(permissoes ?? [], time)),
        mustChangePassword: true,
      },
      select: {
        id: true,
        login: true,
        nome: true,
        email: true,
        telefone: true,
        matricula: true,
        setor: true,
        ativo: true,
        permissoes: true,
        grupoId: true,
        fotoUrl: true,
        createdAt: true,
        grupo: { select: { nome: true } },
      },
    });
    res.status(201).json(usuarioPublico(usuario));
  } catch (err) {
    const e = err as { code?: string };
    if (e.code === 'P2002') {
      res.status(400).json({ error: 'Login já existe.' });
      return;
    }
    console.error('criarUsuario', err);
    res.status(503).json({ error: 'Erro ao criar usuário.' });
  }
}

/**
 * PUT /api/usuarios/:id - atualiza usuário (senha/nome/grupo/foto).
 */
export async function atualizarUsuario(req: Request, res: Response): Promise<void> {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) {
    res.status(400).json({ error: 'ID inválido.' });
    return;
  }

  const parsed = atualizarUsuarioSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados inválidos', details: parsed.error.flatten() });
    return;
  }

  const { senha, nome, email, telefone, matricula, grupoId, fotoUrl, ativo, isCommercialTeam, timeComercial, permissoes } =
    parsed.data;
  const timePayload = resolverTimeComercialPayload(timeComercial, isCommercialTeam);
  const temAlgumaAlteracao =
    senha !== undefined ||
    nome !== undefined ||
    email !== undefined ||
    telefone !== undefined ||
    matricula !== undefined ||
    grupoId !== undefined ||
    fotoUrl !== undefined ||
    ativo !== undefined ||
    timePayload !== undefined ||
    permissoes !== undefined;
  if (!temAlgumaAlteracao) {
    res.status(400).json({ error: 'Informe ao menos um campo para atualizar.' });
    return;
  }

  // Enforcement granular por campo.
  const login = req.user?.login;
  if (!login) {
    res.status(401).json({ error: 'Não autorizado.' });
    return;
  }
  const userPerms = await getPermissoesUsuario(login);
  const has = (codes: string[]) => codes.some((c) => userPerms.includes(c as any));
  const podeAlterarSenha = has([PERMISSOES.USUARIOS_SENHA_ALTERAR, PERMISSOES.USUARIOS_TOTAL, PERMISSOES.USUARIOS_GERENCIAR]);
  const podeEditar = has([PERMISSOES.USUARIOS_EDITAR, PERMISSOES.USUARIOS_TOTAL, PERMISSOES.USUARIOS_GERENCIAR]);
  const podeInativar = has([PERMISSOES.USUARIOS_INATIVAR, PERMISSOES.USUARIOS_TOTAL, PERMISSOES.USUARIOS_GERENCIAR]);

  if (senha !== undefined && !podeAlterarSenha) {
    res.status(403).json({ error: 'Sem permissão para alterar senha de usuário.' });
    return;
  }
  if (ativo !== undefined && !podeInativar) {
    res.status(403).json({ error: 'Sem permissão para inativar/ativar usuário.' });
    return;
  }

  const teveOutrosCampos =
    nome !== undefined ||
    email !== undefined ||
    telefone !== undefined ||
    matricula !== undefined ||
    grupoId !== undefined ||
    fotoUrl !== undefined ||
    timePayload !== undefined ||
    permissoes !== undefined;
  if (teveOutrosCampos && !podeEditar) {
    res.status(403).json({ error: 'Sem permissão para editar usuário.' });
    return;
  }

  try {
    const existente = await prisma.usuario.findUnique({
      where: { id },
      select: { id: true, grupoId: true, permissoes: true, matricula: true },
    });
    if (!existente) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }

    // Valida grupo (quando alterando para um grupo específico)
    if (grupoId !== undefined && grupoId !== null) {
      const grupoExiste = await prisma.grupoUsuario.findUnique({ where: { id: grupoId } });
      if (!grupoExiste) {
        res.status(400).json({ error: 'Grupo informado não existe.' });
        return;
      }
    }

    if (grupoId !== undefined && login) {
      const masterId = await getGrupoMasterId();
      const grupoAnteriorMaster = existente.grupoId != null && existente.grupoId === masterId;
      const grupoNovoMaster = grupoId != null && grupoId === masterId;

      if (grupoNovoMaster && !grupoAnteriorMaster && !podeGerenciarAtribuicaoGrupoMaster(userPerms)) {
        res.status(403).json({ error: 'Sem permissão para atribuir usuários ao grupo Master.' });
        return;
      }
      if (grupoAnteriorMaster && !grupoNovoMaster && !podeGerenciarRemocaoGrupoMaster(userPerms)) {
        res.status(403).json({ error: 'Sem permissão para remover usuários do grupo Master.' });
        return;
      }
    }

    const dataUpdate: {
      senhaHash?: string;
      nome?: string | null;
      email?: string | null;
      telefone?: string | null;
      matricula?: string | null;
      setor?: string | null;
      grupoId?: number | null;
      fotoUrl?: string | null;
      ativo?: boolean;
      permissoes?: string;
      mustChangePassword?: boolean;
    } = {};

    if (senha !== undefined) {
      dataUpdate.senhaHash = await bcrypt.hash(senha, 10);
      dataUpdate.mustChangePassword = true;
    }
    if (nome !== undefined) {
      dataUpdate.nome = nome ?? null;
    }
    if (email !== undefined) {
      dataUpdate.email = email ?? null;
    }
    if (telefone !== undefined) {
      dataUpdate.telefone = telefone ?? null;
    }
    if (matricula !== undefined) {
      const vinculo = await resolverVinculoOrganico(matricula, existente.matricula);
      if ('erro' in vinculo) {
        res.status(400).json({ error: vinculo.erro });
        return;
      }
      dataUpdate.matricula = vinculo.matricula;
      dataUpdate.setor = vinculo.setor;
      if (vinculo.nome) dataUpdate.nome = vinculo.nome;
    }
    if (grupoId !== undefined) {
      dataUpdate.grupoId = grupoId ?? null;
    }
    if (fotoUrl !== undefined) {
      dataUpdate.fotoUrl = fotoUrl ?? null;
    }
    if (ativo !== undefined) {
      dataUpdate.ativo = ativo;
    }
    if (permissoes !== undefined) {
      const time =
        timePayload !== undefined ? timePayload : timeComercialFromPerms(parsePermissoes(existente.permissoes));
      dataUpdate.permissoes = serializePermissoes(withTimeComercialFlag(permissoes, time));
    } else if (timePayload !== undefined) {
      const currentPerms = existente ? parsePermissoes(existente.permissoes) : [];
      dataUpdate.permissoes = serializePermissoes(withTimeComercialFlag(currentPerms, timePayload));
    }

    const usuario = await prisma.usuario.update({
      where: { id },
      data: dataUpdate,
      select: {
        id: true,
        login: true,
        nome: true,
        email: true,
        telefone: true,
        matricula: true,
        setor: true,
        ativo: true,
        permissoes: true,
        grupoId: true,
        fotoUrl: true,
        createdAt: true,
        grupo: { select: { nome: true } },
      },
    });

    res.json(usuarioPublico(usuario));
  } catch (err) {
    const e = err as { code?: string };
    if (e.code === 'P2002') {
      // não deveria ocorrer pois login é imutável, mas mantemos como fallback
      res.status(400).json({ error: 'Dados conflitantes.' });
      return;
    }
    console.error('atualizarUsuario', err);
    res.status(503).json({ error: 'Erro ao atualizar usuário.' });
  }
}

/**
 * DELETE /api/usuarios/:id - exclusão física do usuário.
 * Regra: bloquear se houver vínculo relacional com registros do sistema (SycroOrder).
 */
export async function excluirUsuario(req: Request, res: Response): Promise<void> {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) {
    res.status(400).json({ error: 'ID inválido.' });
    return;
  }

  try {
    const existente = await prisma.usuario.findUnique({
      where: { id },
      select: { id: true, login: true },
    });
    if (!existente) {
      res.status(404).json({ error: 'Usuário não encontrado.' });
      return;
    }

    // Integrações relacionais reais (FKs) que impedem exclusão física.
    const [totalCriados, totalLeituras, totalNotifs, totalHistorico] = await Promise.all([
      prisma.sycroOrderOrder.count({ where: { created_by: id } }),
      prisma.sycroOrderOrderRead.count({ where: { user_id: id } }),
      prisma.sycroOrderNotification.count({ where: { user_id: id } }),
      prisma.sycroOrderHistory.count({ where: { user_id: id } }),
    ]);

    const totalVinculos = totalCriados + totalLeituras + totalNotifs + totalHistorico;
    if (totalVinculos > 0) {
      res.status(400).json({
        error: 'Não é possível excluir fisicamente este usuário porque ele possui vínculos com registros do sistema.',
        orientacao: 'Use inativação (`ativo=false`) em vez de exclusão.',
      });
      return;
    }

    await prisma.usuario.delete({ where: { id } });
    res.status(204).send();
  } catch (err) {
    console.error('excluirUsuario', err);
    res.status(503).json({ error: 'Erro ao excluir usuário.' });
  }
}
