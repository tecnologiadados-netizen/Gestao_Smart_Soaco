import type { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { prisma } from '../config/prisma.js';
import { getPermissoesUsuario } from '../middleware/requirePermission.js';
import {
  escopoHistoricoRequisicoes,
  podeVerTodasSolicitacoes,
} from '../utils/almoxKitsPermissoes.js';
import {
  detalheComponente,
  estornarProducao,
  estornarSaida,
  listarEstoqueComponentes,
  listarGradesEstoque,
  listarKitsComCapacidade,
  obterAlocacaoEmKit,
  listarProducoes,
  listarRequisicoesSetorKits,
  listarSaidas,
  listarSetoresDestinoSaida,
  listarSolicitacoes,
  obterSolicitacao,
  obterSetorRequisitanteDoUsuario,
  criarSolicitacao,
  cancelarSolicitacao,
  obterDetalheEstoqueKit,
  obterEstoqueKit,
  obterFichaComSaldo,
  obterOrigemPainel,
  obterPainel,
  obterPainelLocal,
  obterPainelPeriodo,
  registrarProducao,
  registrarSaida,
  resolverPeriodoPainel,
} from '../data/almoxKitsRepository.js';
import {
  criarProducaoAlmoxKitSchema,
  criarSaidaAlmoxKitSchema,
  criarSolicitacaoAlmoxKitSchema,
  cancelarSolicitacaoAlmoxKitSchema,
  estornarProducaoAlmoxKitSchema,
  estornarSaidaAlmoxKitSchema,
} from '../validators/almoxKits.js';

async function resolveUsuario(login: string | undefined): Promise<{
  id: number | null;
  nome: string;
}> {
  if (!login) return { id: null, nome: '—' };
  const u = await prisma.usuario.findUnique({
    where: { login },
    select: { id: true, nome: true, login: true },
  });
  if (!u) return { id: null, nome: login };
  return { id: u.id, nome: u.nome?.trim() || u.login };
}

export async function getAlmoxKitsPainel(req: Request, res: Response): Promise<void> {
  const inicio = typeof req.query.inicio === 'string' ? req.query.inicio : undefined;
  const fim = typeof req.query.fim === 'string' ? req.query.fim : undefined;
  const periodo = resolverPeriodoPainel(inicio, fim);
  if ('erro' in periodo) {
    res.status(periodo.status).json({ error: periodo.erro });
    return;
  }
  try {
    const data = await obterPainel(periodo);
    if ('erro' in data && data.erro && 'status' in data) {
      res.status(data.status).json({ error: data.erro });
      return;
    }
    res.json({ data });
  } catch (err) {
    console.error('getAlmoxKitsPainel', err);
    res.status(503).json({ error: 'Erro ao carregar o painel do almoxarifado de kits.' });
  }
}

export async function getAlmoxKitsPainelLocal(req: Request, res: Response): Promise<void> {
  const inicio = typeof req.query.inicio === 'string' ? req.query.inicio : undefined;
  const fim = typeof req.query.fim === 'string' ? req.query.fim : undefined;
  const periodo = resolverPeriodoPainel(inicio, fim);
  if ('erro' in periodo) {
    res.status(periodo.status).json({ error: periodo.erro });
    return;
  }
  try {
    const data = await obterPainelLocal(periodo);
    if ('erro' in data && data.erro && 'status' in data) {
      res.status(data.status).json({ error: data.erro });
      return;
    }
    res.json({ data });
  } catch (err) {
    console.error('getAlmoxKitsPainelLocal', err);
    res.status(503).json({ error: 'Erro ao atualizar o painel do almoxarifado de kits.' });
  }
}

export async function getAlmoxKitsPainelPeriodo(req: Request, res: Response): Promise<void> {
  const inicio = typeof req.query.inicio === 'string' ? req.query.inicio : undefined;
  const fim = typeof req.query.fim === 'string' ? req.query.fim : undefined;
  const periodo = resolverPeriodoPainel(inicio, fim);
  if ('erro' in periodo) {
    res.status(periodo.status).json({ error: periodo.erro });
    return;
  }
  try {
    const data = await obterPainelPeriodo(periodo);
    if ('erro' in data && data.erro && 'status' in data) {
      res.status(data.status).json({ error: data.erro });
      return;
    }
    res.json({ data });
  } catch (err) {
    console.error('getAlmoxKitsPainelPeriodo', err);
    res.status(503).json({ error: 'Erro ao aplicar o período do painel.' });
  }
}

export async function getAlmoxKitsOrigemPainel(req: Request, res: Response): Promise<void> {
  const chave = typeof req.query.chave === 'string' ? req.query.chave : '';
  const idProduto = Number(req.query.idProduto);
  const dia = typeof req.query.dia === 'string' ? req.query.dia : undefined;
  const inicio = typeof req.query.inicio === 'string' ? req.query.inicio : undefined;
  const fim = typeof req.query.fim === 'string' ? req.query.fim : undefined;
  if (!chave) {
    res.status(400).json({ error: 'Informe o indicador.' });
    return;
  }
  try {
    const data = await obterOrigemPainel({
      chave,
      idProduto: Number.isInteger(idProduto) && idProduto > 0 ? idProduto : undefined,
      dia,
      inicio,
      fim,
    });
    if ('erro' in data && data.erro && 'status' in data) {
      res.status(data.status).json({ error: data.erro });
      return;
    }
    res.json({ data });
  } catch (err) {
    console.error('getAlmoxKitsOrigemPainel', err);
    res.status(503).json({ error: 'Erro ao carregar a origem do indicador.' });
  }
}

export async function getAlmoxKitsGradesEstoque(_req: Request, res: Response): Promise<void> {
  try {
    const data = await listarGradesEstoque();
    res.json({ data });
  } catch (err) {
    console.error('getAlmoxKitsGradesEstoque', err);
    res.status(503).json({ error: 'Erro ao carregar as grades de estoque.' });
  }
}

export async function getAlmoxKitsAlocacaoEmKit(req: Request, res: Response): Promise<void> {
  const idProduto = Number(req.params.idProduto);
  if (!Number.isInteger(idProduto) || idProduto <= 0) {
    res.status(400).json({ error: 'Componente inválido.' });
    return;
  }
  try {
    const data = await obterAlocacaoEmKit(idProduto);
    if ('erro' in data && data.erro && 'status' in data) {
      res.status(data.status).json({ error: data.erro });
      return;
    }
    res.json({ data });
  } catch (err) {
    console.error('getAlmoxKitsAlocacaoEmKit', err);
    res.status(503).json({ error: 'Erro ao carregar os kits deste componente.' });
  }
}

export async function getAlmoxKitsEstoque(_req: Request, res: Response): Promise<void> {
  try {
    const data = await listarEstoqueComponentes();
    res.json({ data });
  } catch (err) {
    console.error('getAlmoxKitsEstoque', err);
    res.status(503).json({ error: 'Erro ao carregar o estoque do almoxarifado de kits.' });
  }
}

export async function getAlmoxKitsEstoqueDetalhe(req: Request, res: Response): Promise<void> {
  const idProduto = Number(req.params.idProduto);
  if (!Number.isInteger(idProduto) || idProduto <= 0) {
    res.status(400).json({ error: 'Produto inválido.' });
    return;
  }
  try {
    const data = await detalheComponente(idProduto);
    res.json({ data });
  } catch (err) {
    console.error('getAlmoxKitsEstoqueDetalhe', err);
    res.status(503).json({ error: 'Erro ao carregar o detalhe do componente.' });
  }
}

export async function getAlmoxKitsLista(_req: Request, res: Response): Promise<void> {
  try {
    const data = await listarKitsComCapacidade();
    res.json(data);
  } catch (err) {
    console.error('getAlmoxKitsLista', err);
    res.status(503).json({ error: 'Erro ao listar os kits.' });
  }
}

export async function getAlmoxKitsEstoqueKit(req: Request, res: Response): Promise<void> {
  const idProduto = Number(req.params.idProduto);
  if (!Number.isInteger(idProduto) || idProduto <= 0) {
    res.status(400).json({ error: 'Kit inválido.' });
    return;
  }
  try {
    const data = await obterEstoqueKit(idProduto);
    if ('erro' in data && data.erro) {
      res.status(data.status).json({ error: data.erro });
      return;
    }
    res.json({ data });
  } catch (err) {
    console.error('getAlmoxKitsEstoqueKit', err);
    res.status(503).json({ error: 'Erro ao consultar o estoque do kit.' });
  }
}

export async function getAlmoxKitsEstoqueKitDetalhe(req: Request, res: Response): Promise<void> {
  const idProduto = Number(req.params.idProduto);
  const parte = typeof req.query.parte === 'string' ? req.query.parte : 'estoque';
  if (!Number.isInteger(idProduto) || idProduto <= 0) {
    res.status(400).json({ error: 'Kit inválido.' });
    return;
  }
  if (parte !== 'estoque' && parte !== 'inicial' && parte !== 'entradas' && parte !== 'apontado' && parte !== 'saida') {
    res.status(400).json({ error: 'Indicador de estoque inválido.' });
    return;
  }
  try {
    const data = await obterDetalheEstoqueKit(idProduto, parte);
    if ('erro' in data && data.erro && 'status' in data) {
      res.status(data.status).json({ error: data.erro });
      return;
    }
    res.json({ data });
  } catch (err) {
    console.error('getAlmoxKitsEstoqueKitDetalhe', err);
    res.status(503).json({ error: 'Erro ao abrir a origem do estoque do kit.' });
  }
}

export async function getAlmoxKitsFicha(req: Request, res: Response): Promise<void> {
  const idProduto = Number(req.params.idProduto);
  const quantidade = Number(req.query.quantidade ?? 1);
  if (!Number.isInteger(idProduto) || idProduto <= 0) {
    res.status(400).json({ error: 'Kit inválido.' });
    return;
  }
  try {
    const data = await obterFichaComSaldo(idProduto, Number.isFinite(quantidade) ? quantidade : 1);
    if ('erro' in data && data.erro) {
      res.status(data.status).json({ error: data.erro });
      return;
    }
    res.json({ data });
  } catch (err) {
    console.error('getAlmoxKitsFicha', err);
    res.status(503).json({ error: 'Erro ao carregar a lista de material do kit.' });
  }
}

export async function getAlmoxKitsProducoes(req: Request, res: Response): Promise<void> {
  try {
    const limit = Number(req.query.limit ?? 80);
    const data = await listarProducoes(Number.isFinite(limit) ? limit : 80);
    res.json({ data });
  } catch (err) {
    console.error('getAlmoxKitsProducoes', err);
    res.status(503).json({ error: 'Erro ao listar as produções de kits.' });
  }
}

export async function postAlmoxKitsProducao(req: Request, res: Response): Promise<void> {
  const parsed = criarProducaoAlmoxKitSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados inválidos', details: parsed.error.flatten() });
    return;
  }
  try {
    const login = req.user?.login;
    if (!login) {
      res.status(401).json({ error: 'Não autorizado.' });
      return;
    }
    const usuarioSenha = await prisma.usuario.findUnique({
      where: { login },
      select: { id: true, nome: true, login: true, senhaHash: true, ativo: true },
    });
    if (!usuarioSenha?.ativo) {
      res.status(401).json({ error: 'Usuário não encontrado.' });
      return;
    }
    const senhaOk = await bcrypt.compare(parsed.data.senha, usuarioSenha.senhaHash);
    if (!senhaOk) {
      res.status(403).json({ error: 'Senha incorreta. O apontamento não foi registrado.' });
      return;
    }
    const usuario = {
      id: usuarioSenha.id,
      nome: usuarioSenha.nome?.trim() || usuarioSenha.login,
    };
    const result = await registrarProducao({
      idProdutoKit: parsed.data.idProdutoKit,
      quantidade: parsed.data.quantidade,
      observacao: parsed.data.observacao,
      usuarioId: usuario.id,
      responsavelNome: usuario.nome,
    });
    if ('erro' in result && result.erro) {
      res.status(result.status).json({ error: result.erro });
      return;
    }
    res.status(201).json({ data: result.data });
  } catch (err) {
    console.error('postAlmoxKitsProducao', err);
    res.status(503).json({ error: 'Erro ao registrar a produção do kit.' });
  }
}

export async function postAlmoxKitsEstorno(req: Request, res: Response): Promise<void> {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Produção inválida.' });
    return;
  }
  const parsed = estornarProducaoAlmoxKitSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Informe a quantidade do estorno.' });
    return;
  }
  try {
    const result = await estornarProducao(id, parsed.data.quantidade);
    if ('erro' in result && result.erro) {
      res.status(result.status).json({ error: result.erro });
      return;
    }
    res.json({ data: result.data });
  } catch (err) {
    console.error('postAlmoxKitsEstorno', err);
    res.status(503).json({ error: 'Erro ao estornar a produção.' });
  }
}

async function confirmarSenhaUsuario(req: Request, senha: string): Promise<
  | { ok: true; usuario: { id: number; nome: string } }
  | { ok: false; status: number; error: string }
> {
  const login = req.user?.login;
  if (!login) return { ok: false, status: 401, error: 'Não autorizado.' };
  const usuarioSenha = await prisma.usuario.findUnique({
    where: { login },
    select: { id: true, nome: true, login: true, senhaHash: true, ativo: true },
  });
  if (!usuarioSenha?.ativo) return { ok: false, status: 401, error: 'Usuário não encontrado.' };
  const senhaOk = await bcrypt.compare(senha, usuarioSenha.senhaHash);
  if (!senhaOk) return { ok: false, status: 403, error: 'Senha incorreta.' };
  return {
    ok: true,
    usuario: {
      id: usuarioSenha.id,
      nome: usuarioSenha.nome?.trim() || usuarioSenha.login,
    },
  };
}

export async function getAlmoxKitsSetorRequisitante(req: Request, res: Response): Promise<void> {
  try {
    const data = await obterSetorRequisitanteDoUsuario(req.user?.login);
    res.json({ data });
  } catch (err) {
    console.error('getAlmoxKitsSetorRequisitante', err);
    res.status(503).json({ error: 'Erro ao carregar o setor do cadastro.' });
  }
}

export async function getAlmoxKitsSetores(_req: Request, res: Response): Promise<void> {
  try {
    const data = await listarSetoresDestinoSaida();
    res.json(data);
  } catch (err) {
    console.error('getAlmoxKitsSetores', err);
    res.status(503).json({ error: 'Erro ao listar os setores de produção do Nomus.' });
  }
}

export async function getAlmoxKitsSaidas(req: Request, res: Response): Promise<void> {
  try {
    const limit = Number(req.query.limit ?? 80);
    const data = await listarSaidas(Number.isFinite(limit) ? limit : 80);
    res.json({ data });
  } catch (err) {
    console.error('getAlmoxKitsSaidas', err);
    res.status(503).json({ error: 'Erro ao listar as saídas de kits.' });
  }
}

export async function postAlmoxKitsSaida(req: Request, res: Response): Promise<void> {
  const parsed = criarSaidaAlmoxKitSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dados inválidos', details: parsed.error.flatten() });
    return;
  }
  try {
    const senha = await confirmarSenhaUsuario(req, parsed.data.senha);
    if (!senha.ok) {
      res.status(senha.status).json({
        error: senha.status === 403 ? 'Senha incorreta. A saída não foi registrada.' : senha.error,
      });
      return;
    }
    const result = await registrarSaida({
      idProdutoKit: parsed.data.idProdutoKit,
      quantidade: parsed.data.quantidade,
      idSetorDestino: parsed.data.idSetorDestino ?? null,
      observacao: parsed.data.observacao,
      usuarioId: senha.usuario.id,
      responsavelNome: senha.usuario.nome,
      solicitacaoItemId: parsed.data.solicitacaoItemId,
    });
    if ('erro' in result && result.erro) {
      res.status('status' in result && result.status ? result.status : 400).json({ error: result.erro });
      return;
    }
    if (!('data' in result) || !result.data) {
      res.status(503).json({ error: 'Erro ao registrar a saída do kit.' });
      return;
    }
    res.status(201).json({ data: result.data });
  } catch (err) {
    console.error('postAlmoxKitsSaida', err);
    res.status(503).json({ error: 'Erro ao registrar a saída do kit.' });
  }
}

export async function postAlmoxKitsEstornoSaida(req: Request, res: Response): Promise<void> {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Saída inválida.' });
    return;
  }
  const parsed = estornarSaidaAlmoxKitSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Informe a quantidade do estorno.' });
    return;
  }
  try {
    const result = await estornarSaida(id, parsed.data.quantidade);
    if ('erro' in result && result.erro) {
      res.status(result.status).json({ error: result.erro });
      return;
    }
    res.json({ data: result.data });
  } catch (err) {
    console.error('postAlmoxKitsEstornoSaida', err);
    res.status(503).json({ error: 'Erro ao estornar a saída.' });
  }
}

export async function getAlmoxKitsRequisicoes(req: Request, res: Response): Promise<void> {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    const data = await listarRequisicoesSetorKits({ q, limit: 120 });
    res.json(data);
  } catch (err) {
    console.error('getAlmoxKitsRequisicoes', err);
    res.status(503).json({ error: 'Erro ao listar as requisições do Nomus.' });
  }
}

async function filtroSolicitacoesVisiveis(
  req: Request,
  escopo: 'historico' | 'atendimento',
): Promise<{ usuarioId?: number } | { erro: string; status: 403 }> {
  const login = req.user?.login;
  if (!login) return { erro: 'Não autorizado.', status: 403 };
  const permissoes = await getPermissoesUsuario(login);
  if (escopo === 'atendimento') {
    if (!podeVerTodasSolicitacoes(permissoes)) {
      return { erro: 'Sem permissão para esta ação.', status: 403 };
    }
    return {};
  }
  const historico = escopoHistoricoRequisicoes(permissoes);
  if (!historico) return { erro: 'Sem permissão para ver o histórico de requisições.', status: 403 };
  if (historico === 'todos') return {};
  const usuario = await resolveUsuario(login);
  if (usuario.id == null) return { erro: 'Sem permissão para ver o histórico de requisições.', status: 403 };
  return { usuarioId: usuario.id };
}

export async function getAlmoxKitsSolicitacoes(req: Request, res: Response): Promise<void> {
  try {
    const limit = Number(req.query.limit ?? 120);
    const escopo = req.query.escopo === 'historico' ? 'historico' : 'atendimento';
    const filtro = await filtroSolicitacoesVisiveis(req, escopo);
    if ('erro' in filtro) {
      res.status(filtro.status).json({ error: filtro.erro });
      return;
    }
    const data = await listarSolicitacoes(Number.isFinite(limit) ? limit : 120, filtro.usuarioId);
    res.json({ data });
  } catch (err) {
    console.error('getAlmoxKitsSolicitacoes', err);
    res.status(503).json({ error: 'Erro ao listar as solicitações de kits.' });
  }
}

export async function getAlmoxKitsSolicitacao(req: Request, res: Response): Promise<void> {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Solicitação inválida.' });
    return;
  }
  try {
    const result = await obterSolicitacao(id);
    if ('erro' in result && result.erro) {
      res.status(result.status).json({ error: result.erro });
      return;
    }
    const login = req.user?.login;
    const permissoes = login ? await getPermissoesUsuario(login) : [];
    const historico = escopoHistoricoRequisicoes(permissoes);
    if (!podeVerTodasSolicitacoes(permissoes) && historico !== 'todos') {
      const usuario = await resolveUsuario(login);
      if (historico !== 'proprio' || usuario.id == null || result.data.usuarioId !== usuario.id) {
        res.status(403).json({ error: 'Sem permissão para abrir esta requisição.' });
        return;
      }
    }
    res.json({ data: result.data });
  } catch (err) {
    console.error('getAlmoxKitsSolicitacao', err);
    res.status(503).json({ error: 'Erro ao abrir a solicitação.' });
  }
}

export async function postAlmoxKitsSolicitacao(req: Request, res: Response): Promise<void> {
  const parsed = criarSolicitacaoAlmoxKitSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Informe o kit e a quantidade.', details: parsed.error.flatten() });
    return;
  }
  try {
    const setor = await obterSetorRequisitanteDoUsuario(req.user?.login);
    if (!setor.setorCadastro || setor.impedimento) {
      res.status(400).json({ error: setor.impedimento ?? 'Seu cadastro não tem setor.' });
      return;
    }
    const usuario = await resolveUsuario(req.user?.login);
    const result = await criarSolicitacao({
      nomeSetorRequisitante: setor.setorCadastro,
      itens: parsed.data.itens,
      usuarioId: usuario.id,
      solicitanteNome: usuario.nome,
    });
    if ('erro' in result && result.erro) {
      res.status(result.status).json({ error: result.erro });
      return;
    }
    res.status(201).json({ data: result.data });
  } catch (err) {
    console.error('postAlmoxKitsSolicitacao', err);
    res.status(503).json({ error: 'Erro ao gravar a solicitação de kits.' });
  }
}

export async function postAlmoxKitsCancelarSolicitacao(req: Request, res: Response): Promise<void> {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Solicitação inválida.' });
    return;
  }
  const parsed = cancelarSolicitacaoAlmoxKitSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Informe o motivo do cancelamento.', details: parsed.error.flatten() });
    return;
  }
  try {
    const usuario = await resolveUsuario(req.user?.login);
    const result = await cancelarSolicitacao({
      id,
      motivo: parsed.data.motivo,
      usuarioId: usuario.id,
      usuarioNome: usuario.nome,
    });
    if (!('data' in result) || !result.data) {
      res.status(result.status ?? 400).json({ error: result.erro });
      return;
    }
    res.json({ data: result.data });
  } catch (err) {
    console.error('postAlmoxKitsCancelarSolicitacao', err);
    res.status(503).json({ error: 'Erro ao cancelar a solicitação.' });
  }
}
