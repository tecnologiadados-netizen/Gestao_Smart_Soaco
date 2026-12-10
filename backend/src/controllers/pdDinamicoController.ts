import type { Request, Response } from 'express';
import { obterCuboPdDinamico, obterItensPdDinamico } from '../services/pdDinamicoService.js';

/** GET /api/logistica/pd-dinamico — cubo sintético do Gerenciador de Pedidos. */
export async function getPdDinamico(_req: Request, res: Response): Promise<void> {
  try {
    const dados = await obterCuboPdDinamico();
    res.json(dados);
  } catch (err) {
    console.error('getPdDinamico', err);
    res.status(503).json({ error: 'Erro ao montar o PD Dinâmico.' });
  }
}

/** GET /api/logistica/pd-dinamico/itens?pd= — produtos de um pedido. */
export async function getPdDinamicoItens(req: Request, res: Response): Promise<void> {
  const pd = typeof req.query.pd === 'string' ? req.query.pd.trim() : '';
  if (!pd || pd.length > 80) {
    res.status(400).json({ error: 'Informe o número do pedido.' });
    return;
  }
  try {
    const dados = await obterItensPdDinamico(pd);
    res.json(dados);
  } catch (err) {
    console.error('getPdDinamicoItens', err);
    res.status(503).json({ error: 'Erro ao buscar os produtos do pedido.' });
  }
}
