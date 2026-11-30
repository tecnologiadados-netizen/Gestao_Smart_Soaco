import type { Request, Response } from 'express';
import {
  buscarPropostasSimulador,
  consultarSimuladorPropostas,
  contarSimuladorPropostas,
  detalharEmpenhoSimulador,
  type DataProducaoProposta,
  type EscopoEmpenhoSimulador,
  type ModoSimuladorPropostas,
} from '../data/simuladorPropostasRepository.js';

function parseIds(v: unknown): number[] {
  if (!Array.isArray(v)) return [];
  const ids = v.map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0);
  return [...new Set(ids)];
}

function parseModo(v: unknown): ModoSimuladorPropostas | null {
  if (v === 'diretos' || v === 'componentes') return v;
  return null;
}

function parseEscopo(v: unknown): EscopoEmpenhoSimulador | null {
  if (v === 'propostas' || v === 'todos') return v;
  return null;
}

function parseDatas(v: unknown): DataProducaoProposta[] {
  if (!Array.isArray(v)) return [];
  const out: DataProducaoProposta[] = [];
  for (const item of v) {
    if (item == null || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const idProposta = Number(o.idProposta);
    const dataProducao = typeof o.dataProducao === 'string' ? o.dataProducao.trim() : '';
    if (!Number.isInteger(idProposta) || idProposta <= 0 || !dataProducao) continue;
    out.push({ idProposta, dataProducao });
  }
  return out;
}

export async function getBuscarPropostasSimulador(req: Request, res: Response): Promise<void> {
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  const { data, erro } = await buscarPropostasSimulador(q);
  if (erro) {
    res.status(503).json({ error: erro, data: [] });
    return;
  }
  res.json({ data });
}

export async function postContarSimuladorPropostas(req: Request, res: Response): Promise<void> {
  const body = req.body != null && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
  const modo = parseModo(body.modo);
  if (!modo) {
    res.status(400).json({ error: 'Informe como visualizar os produtos.', total: 0 });
    return;
  }
  const { total, aviso, erro } = await contarSimuladorPropostas({
    idsPropostas: parseIds(body.idsPropostas),
    modo,
  });
  if (erro) {
    res.status(erro.includes('NOMUS') ? 503 : 400).json({ error: erro, total: 0 });
    return;
  }
  res.json({ total, aviso });
}

export async function postConsultarSimuladorPropostas(req: Request, res: Response): Promise<void> {
  const body = req.body != null && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
  const modo = parseModo(body.modo);
  const empenhoEscopo = parseEscopo(body.empenhoEscopo);
  if (!modo || !empenhoEscopo) {
    res.status(400).json({ error: 'Informe a visualização e o escopo do empenho.', data: [], total: 0 });
    return;
  }
  const { data, total, aviso, erro } = await consultarSimuladorPropostas({
    idsPropostas: parseIds(body.idsPropostas),
    modo,
    empenhoEscopo,
    considerarRequisicoes: body.considerarRequisicoes !== false,
  });
  if (erro) {
    res.status(erro.includes('NOMUS') ? 503 : 400).json({ error: erro, data: [], total: 0 });
    return;
  }
  res.json({ data, total, aviso });
}

export async function postEmpenhoSimuladorPropostas(req: Request, res: Response): Promise<void> {
  const body = req.body != null && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
  const modo = parseModo(body.modo);
  const empenhoEscopo = parseEscopo(body.empenhoEscopo);
  const idProduto = Number(body.idProduto);
  if (!modo || !empenhoEscopo || !Number.isFinite(idProduto) || idProduto <= 0) {
    res.status(400).json({ error: 'Informe o produto, a visualização e o escopo do empenho.' });
    return;
  }
  const { data, erro } = await detalharEmpenhoSimulador({
    idProduto,
    idsPropostas: parseIds(body.idsPropostas),
    modo,
    empenhoEscopo,
    considerarRequisicoes: body.considerarRequisicoes !== false,
    datas: parseDatas(body.datas),
  });
  if (erro) {
    const status = erro.includes('NOMUS') ? 503 : 400;
    res.status(status).json({ error: erro, data: null });
    return;
  }
  res.json({ data });
}
