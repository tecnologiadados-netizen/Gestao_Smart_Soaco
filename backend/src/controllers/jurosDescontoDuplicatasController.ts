import type { Request, Response } from 'express';
import {
  atualizarMultaJurosDescontoDuplicata,
  listarJurosDescontoDuplicatas,
  parseMultaJurosEntrada,
} from '../data/jurosDescontoDuplicatasRepository.js';

/** GET /api/financeiro/juros-desconto-duplicatas */
export async function getJurosDescontoDuplicatas(_req: Request, res: Response): Promise<void> {
  const { linhas, erro } = await listarJurosDescontoDuplicatas();
  if (erro && linhas.length === 0) {
    res.status(503).json({ error: erro });
    return;
  }
  res.json({
    linhas,
    avisos: erro ? [erro] : [],
    total: linhas.length,
  });
}

/** PUT /api/financeiro/juros-desconto-duplicatas/:id/multa-juros */
export async function putJurosDescontoDuplicatasMultaJuros(req: Request, res: Response): Promise<void> {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Código do lançamento inválido.' });
    return;
  }
  if (!Object.prototype.hasOwnProperty.call(req.body ?? {}, 'multaJuros')) {
    res.status(400).json({ error: 'Informe o valor de multa e juros.' });
    return;
  }
  const parsed = parseMultaJurosEntrada(req.body.multaJuros);
  if (!parsed.ok) {
    res.status(400).json({ error: parsed.erro });
    return;
  }
  const result = await atualizarMultaJurosDescontoDuplicata(id, parsed.valor);
  if (!result.ok) {
    res.status(result.status).json({ error: result.erro });
    return;
  }
  res.json({ linha: result.linha });
}
