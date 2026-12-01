/**
 * Tarefas do financeiro no Double Check: orientação de contas a pagar por nota.
 */

import type { Request, Response } from 'express';
import { prisma } from '../config/prisma.js';
import {
  avaliarPendenciaNoDocumento,
  buscarSugestoesNotaDestinada,
  concluirItensTarefa,
  criarTarefaFinanceira,
  listarTarefas,
  listarUsuariosEmailTarefa,
} from '../data/doubleCheckInTarefaRepository.js';
import { queryContextoTarefaDocumento } from '../data/doubleCheckInRepository.js';
import { enviarEmailTarefaFinanceira } from '../services/doubleCheckInTarefaEmail.js';

function nomeExibicao(nome: string | null | undefined, login: string): string {
  const n = String(nome ?? '').trim();
  return n || login;
}

export async function getDoubleCheckInTarefas(_req: Request, res: Response): Promise<void> {
  const itens = await listarTarefas();
  res.json({ itens });
}

export async function getDoubleCheckInTarefaUsuarios(_req: Request, res: Response): Promise<void> {
  const usuarios = await listarUsuariosEmailTarefa();
  res.json({ usuarios });
}

export async function getDoubleCheckInTarefaSugestoes(req: Request, res: Response): Promise<void> {
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  const resultado = await buscarSugestoesNotaDestinada(q);
  if (resultado.erro) {
    res.status(503).json({ notas: [], error: resultado.erro });
    return;
  }
  res.json({ notas: resultado.notas });
}

function idsDoBody(valor: unknown): number[] {
  if (!Array.isArray(valor)) return [];
  return [
    ...new Set(
      valor
        .map((n) => Math.trunc(Number(n)))
        .filter((n) => Number.isFinite(n) && n > 0)
    ),
  ];
}

export async function postDoubleCheckInTarefa(req: Request, res: Response): Promise<void> {
  const login = req.user?.login;
  if (!login) {
    res.status(401).json({ error: 'Não autorizado.' });
    return;
  }
  const usuario = await prisma.usuario.findUnique({
    where: { login },
    select: { id: true, login: true, nome: true },
  });
  if (!usuario) {
    res.status(401).json({ error: 'Usuário não encontrado.' });
    return;
  }

  const bruto = Array.isArray(req.body?.itens) ? req.body.itens : [];
  const itens = bruto.map((item: unknown) => {
    const row = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
    const valorBruto = typeof row.valorTotal === 'number' ? row.valorTotal : Number(row.valorTotal);
    return {
      numeroNf: typeof row.numeroNf === 'string' ? row.numeroNf : '',
      nomeFornecedor: typeof row.nomeFornecedor === 'string' ? row.nomeFornecedor.trim().slice(0, 200) : null,
      valorTotal: Number.isFinite(valorBruto) ? Math.round(valorBruto * 100) / 100 : null,
      gerarContasPagar: row.gerarContasPagar === true || row.gerarContasPagar === 'sim',
      observacao: typeof row.observacao === 'string' ? row.observacao : null,
    };
  });
  const usuarioIds = idsDoBody(req.body?.usuarioIds);
  const copiaIds = idsDoBody(req.body?.copiaIds).filter((id) => !usuarioIds.includes(id));

  if (itens.length === 0) {
    res.status(400).json({ error: 'Informe ao menos uma nota fiscal.' });
    return;
  }
  if (itens.some((item) => item.gerarContasPagar !== true && req.body?.itens)) {
    const faltaDecisao = bruto.some((item: unknown) => {
      const row = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
      return row.gerarContasPagar !== true && row.gerarContasPagar !== false;
    });
    if (faltaDecisao) {
      res.status(400).json({ error: 'Informe se gera contas a pagar em todas as linhas.' });
      return;
    }
  }

  const todosIds = [...new Set([...usuarioIds, ...copiaIds])];
  const destinatariosRows =
    todosIds.length === 0
      ? []
      : await prisma.usuario.findMany({
          where: { id: { in: todosIds }, ativo: true },
          select: { id: true, nome: true, login: true, email: true },
        });
  const porId = new Map(
    destinatariosRows.map((u) => [
      u.id,
      {
        usuarioId: u.id,
        nome: nomeExibicao(u.nome, u.login),
        email: u.email?.trim() || '',
      },
    ])
  );
  const destinatarios = [
    ...usuarioIds.flatMap((id) => {
      const row = porId.get(id);
      return row && row.email.includes('@') ? [{ ...row, papel: 'para' as const }] : [];
    }),
    ...copiaIds.flatMap((id) => {
      const row = porId.get(id);
      return row && row.email.includes('@') ? [{ ...row, papel: 'copia' as const }] : [];
    }),
  ];
  if (!destinatarios.some((d) => d.papel === 'para')) {
    res.status(400).json({ error: 'Selecione ao menos um destinatário com e-mail.' });
    return;
  }

  try {
    const criada = await criarTarefaFinanceira({
      criadoPorId: usuario.id,
      criadoPorLogin: usuario.login,
      criadoPorNome: usuario.nome,
      itens: itens.map((item) => ({
        numeroNf: item.numeroNf,
        nomeFornecedor: item.nomeFornecedor || null,
        valorTotal: item.valorTotal,
        gerarContasPagar: item.gerarContasPagar,
        observacao: item.observacao,
      })),
      destinatarios,
    });
    let emailErro: string | null = null;
    try {
      await enviarEmailTarefaFinanceira(prisma, {
        para: destinatarios.filter((d) => d.papel === 'para').map((d) => d.email),
        copia: destinatarios.filter((d) => d.papel === 'copia').map((d) => d.email),
        criadoPor: nomeExibicao(usuario.nome, usuario.login),
        quando: new Date(),
        itens: criada.itens.map((item) => ({
          numeroNf: item.numeroNf,
          nomeFornecedor: item.nomeFornecedor,
          valorTotal: item.valorTotal,
          gerarContasPagar: item.gerarContasPagar,
          observacao: item.observacao,
        })),
      });
    } catch (err) {
      emailErro = err instanceof Error ? err.message : String(err);
      console.error('[postDoubleCheckInTarefa] e-mail:', emailErro);
    }
    res.status(201).json({ ok: true, id: criada.id, emailErro });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(400).json({ error: msg });
  }
}

/**
 * Antes de gravar a conferência: a pré-entrada que carrega a tarefa só fecha
 * se a flag bater com a orientação. Devolve os itens a dar baixa.
 */
export async function gateTarefaFinanceiraNaConferencia(
  idDocumento: number
): Promise<{ ok: true; itemIds: number[] } | { ok: false; status: number; error: string }> {
  const ctx = await queryContextoTarefaDocumento(idDocumento);
  if (ctx.erro) return { ok: false, status: 503, error: ctx.erro };
  if (!ctx.documento) return { ok: true, itemIds: [] };
  const avaliacao = await avaliarPendenciaNoDocumento(ctx.documento);
  if (avaliacao.bloqueio) return { ok: false, status: 400, error: avaliacao.bloqueio };
  return { ok: true, itemIds: avaliacao.itemIds };
}

export async function baixarTarefaFinanceiraNaConferencia(
  idDocumento: number,
  itemIds: number[],
  usuario: { id: number; login: string }
): Promise<void> {
  await concluirItensTarefa(itemIds, usuario, idDocumento);
}
