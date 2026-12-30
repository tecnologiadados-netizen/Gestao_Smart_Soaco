import type { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { prisma } from '../config/prisma.js';
import {
  atualizarSistemaExterno,
  capturarEAtualizarPreview,
  criarSistemaExterno,
  definirAtivoSistemaExterno,
  excluirSistemaExterno,
  gravarPreviewEnviado,
  listarSistemasExternos,
} from '../services/sistemaExternoService.js';

function erroHttp(err: unknown): { status: number; error: string } {
  const error = err instanceof Error ? err.message : 'Erro ao processar o sistema externo.';
  if (/não encontrado/i.test(error)) return { status: 404, error };
  if (/Senha incorreta/i.test(error)) return { status: 403, error };
  if (/Informe|inválid|deve|Link|protocolo|vazio|caracteres|Digite sua senha|Classifique/i.test(error)) {
    return { status: 400, error };
  }
  return { status: 500, error };
}

export async function getSistemasExternosInicio(_req: Request, res: Response): Promise<void> {
  try {
    const itens = await listarSistemasExternos({ somenteAtivos: true });
    res.json({ itens });
  } catch (err) {
    const { status, error } = erroHttp(err);
    res.status(status).json({ error });
  }
}

export async function getSistemasExternosAdmin(_req: Request, res: Response): Promise<void> {
  try {
    const itens = await listarSistemasExternos({ somenteAtivos: false });
    res.json({ itens });
  } catch (err) {
    const { status, error } = erroHttp(err);
    res.status(status).json({ error });
  }
}

export async function postSistemaExterno(req: Request, res: Response): Promise<void> {
  try {
    const item = await criarSistemaExterno((req.body ?? {}) as Record<string, unknown>);
    res.status(201).json({ item });
  } catch (err) {
    const { status, error } = erroHttp(err);
    res.status(status).json({ error });
  }
}

export async function putSistemaExterno(req: Request, res: Response): Promise<void> {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Sistema inválido.' });
      return;
    }
    const item = await atualizarSistemaExterno(id, (req.body ?? {}) as Record<string, unknown>);
    res.json({ item });
  } catch (err) {
    const { status, error } = erroHttp(err);
    res.status(status).json({ error });
  }
}

async function conferirSenhaUsuarioLogado(req: Request, senhaRaw: unknown): Promise<void> {
  const senha = String(senhaRaw ?? '').trim();
  if (!senha) throw new Error('Digite sua senha.');
  const login = req.user?.login;
  if (!login) throw new Error('Não autorizado.');
  const usuario = await prisma.usuario.findUnique({
    where: { login },
    select: { senhaHash: true, ativo: true },
  });
  if (!usuario?.ativo) throw new Error('Senha incorreta. O sistema não foi excluído.');
  const senhaOk = await bcrypt.compare(senha, usuario.senhaHash);
  if (!senhaOk) throw new Error('Senha incorreta. O sistema não foi excluído.');
}

export async function patchSistemaExternoAtivo(req: Request, res: Response): Promise<void> {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Sistema inválido.' });
      return;
    }
    if (typeof req.body?.ativo !== 'boolean') {
      res.status(400).json({ error: 'Informe se o sistema fica ativo ou inativo.' });
      return;
    }
    const item = await definirAtivoSistemaExterno(id, req.body.ativo);
    res.json({ item });
  } catch (err) {
    const { status, error } = erroHttp(err);
    res.status(status).json({ error });
  }
}

export async function deleteSistemaExterno(req: Request, res: Response): Promise<void> {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Sistema inválido.' });
      return;
    }
    await conferirSenhaUsuarioLogado(req, req.body?.senha);
    await excluirSistemaExterno(id);
    res.json({ ok: true });
  } catch (err) {
    const { status, error } = erroHttp(err);
    res.status(status).json({ error });
  }
}

export async function postCapturarPreviewSistemaExterno(req: Request, res: Response): Promise<void> {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Sistema inválido.' });
      return;
    }
    const item = await capturarEAtualizarPreview(id);
    res.json({ item });
  } catch (err) {
    const { status, error } = erroHttp(err);
    res.status(status).json({ error });
  }
}

export async function postPreviewSistemaExterno(req: Request, res: Response): Promise<void> {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Sistema inválido.' });
      return;
    }
    const file = (req as Request & { file?: { buffer: Buffer; mimetype: string } }).file;
    if (!file?.buffer?.length) {
      res.status(400).json({ error: 'Envie uma imagem de prévia.' });
      return;
    }
    if (!/^image\/(png|jpeg|webp)$/i.test(file.mimetype)) {
      res.status(400).json({ error: 'A prévia deve ser PNG, JPEG ou WEBP.' });
      return;
    }
    const item = await gravarPreviewEnviado(id, file.buffer);
    res.json({ item });
  } catch (err) {
    const { status, error } = erroHttp(err);
    res.status(status).json({ error });
  }
}
