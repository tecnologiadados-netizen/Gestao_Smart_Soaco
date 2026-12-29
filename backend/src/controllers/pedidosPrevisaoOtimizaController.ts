import type { Request, Response } from 'express';
import {
  consultarPrevisaoPedidosOtimiza,
  interpretarFiltroPrevisaoOtimiza,
} from '../data/pedidosPrevisaoOtimiza.js';

function entradaDaRequisicao(req: Request): Record<string, unknown> {
  const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
  return { ...req.query, ...body };
}

/**
 * POST/GET /api/public/otimiza/pedidos-previsao
 * O Otimiza lê a previsão atual de cada item do Gerenciador de Pedidos.
 */
export async function getPedidosPrevisaoOtimiza(req: Request, res: Response): Promise<void> {
  try {
    const filtro = interpretarFiltroPrevisaoOtimiza(entradaDaRequisicao(req));
    const resposta = await consultarPrevisaoPedidosOtimiza(filtro);
    if (resposta.erroConexao) {
      res.status(503).json({ error: 'Não foi possível ler a previsão atual dos pedidos.' });
      return;
    }
    res.json({
      total: resposta.total,
      limit: resposta.limit,
      offset: resposta.offset,
      results: resposta.results,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[pedidosPrevisaoOtimiza]', msg);
    res.status(503).json({ error: 'Não foi possível ler a previsão atual dos pedidos.' });
  }
}
