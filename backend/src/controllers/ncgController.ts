/**
 * Controller da NCG (Necessidade de Capital de Giro) — rotas em `/api/financeiro/ncg*`.
 * Regras de negócio e origem dos dados: `data/ncgCalculoService.ts`.
 */
import type { Request, Response } from 'express';
import {
  NcgErroParametro,
  calcularNcg,
  detalharNcg,
  validarAbaNcg,
  validarUnidadeNcg,
} from '../data/ncgCalculoService.js';
import { ehNcgUnidadeBase, NCG_UNIDADES_BASE } from '../data/ncgConstantes.js';
import { lerNcgParams, salvarNcgParamsUnidade } from '../data/ncgParamsRepository.js';
import { listarPlanosContasNcg } from '../data/ncgPlanosContasRepository.js';

function flagVerdadeira(v: unknown): boolean {
  const s = String(v ?? '').trim().toLowerCase();
  return s === '1' || s === 'true' || s === 'sim';
}

function responderErro(res: Response, tag: string, err: unknown): void {
  if (err instanceof NcgErroParametro) {
    res.status(400).json({ error: err.message });
    return;
  }
  const msg = err instanceof Error ? err.message : String(err);
  console.error(`[${tag}]`, msg);
  res.status(500).json({ error: msg });
}

/**
 * GET /api/financeiro/ncg?unidade=so_aco|so_moveis_rn|so_refrigeracao|consolidado&aba=atual|projetada
 * `atualizar=1` ignora os caches em memória (lento).
 */
export async function getNcg(req: Request, res: Response): Promise<void> {
  try {
    const unidade = validarUnidadeNcg(req.query.unidade);
    const aba = validarAbaNcg(req.query.aba);
    const payload = await calcularNcg({ unidade, aba, forcar: flagVerdadeira(req.query.atualizar) });
    res.json(payload);
  } catch (err) {
    responderErro(res, 'getNcg', err);
  }
}

/** GET /api/financeiro/ncg/params[?unidade=] — parâmetros persistidos (var/ncg-params.json). */
export async function getNcgParams(req: Request, res: Response): Promise<void> {
  try {
    const arquivo = lerNcgParams();
    const unidadeRaw = typeof req.query.unidade === 'string' ? req.query.unidade.trim() : '';
    if (unidadeRaw) {
      if (!ehNcgUnidadeBase(unidadeRaw)) {
        res.status(400).json({
          error: `Unidade inválida. Use: ${NCG_UNIDADES_BASE.join(', ')} (consolidado não tem parâmetros próprios).`,
        });
        return;
      }
      res.json({
        unidade: unidadeRaw,
        params: arquivo.unidades[unidadeRaw],
        atualizadoEm: arquivo.atualizadoEm ?? null,
      });
      return;
    }
    res.json({ unidades: arquivo.unidades, atualizadoEm: arquivo.atualizadoEm ?? null });
  } catch (err) {
    responderErro(res, 'getNcgParams', err);
  }
}

/**
 * PUT /api/financeiro/ncg/params
 * Body: { unidade, params: {...parcial} } (também aceita os campos de params direto no body).
 * `consolidado` não tem parâmetros próprios (soma as 3 unidades).
 */
export async function putNcgParams(req: Request, res: Response): Promise<void> {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const unidadeRaw = typeof body.unidade === 'string' ? body.unidade.trim() : '';
    if (!unidadeRaw || !ehNcgUnidadeBase(unidadeRaw)) {
      res.status(400).json({
        error: `Informe "unidade" válida: ${NCG_UNIDADES_BASE.join(', ')} (consolidado não é configurável).`,
      });
      return;
    }
    const parcial =
      body.params != null && typeof body.params === 'object' && !Array.isArray(body.params)
        ? body.params
        : (() => {
            const { unidade: _u, ...resto } = body;
            return resto;
          })();
    const arquivo = salvarNcgParamsUnidade(unidadeRaw, parcial);
    res.json({
      ok: true,
      unidade: unidadeRaw,
      params: arquivo.unidades[unidadeRaw],
      atualizadoEm: arquivo.atualizadoEm ?? null,
    });
  } catch (err) {
    responderErro(res, 'putNcgParams', err);
  }
}

/** GET /api/financeiro/ncg/planos-contas — catálogo Nomus/Shop9 (ids DFC) para parametrização. */
export async function getNcgPlanosContas(_req: Request, res: Response): Promise<void> {
  try {
    res.json({ planos: listarPlanosContasNcg() });
  } catch (err) {
    responderErro(res, 'getNcgPlanosContas', err);
  }
}

/**
 * GET /api/financeiro/ncg/detalhe?unidade=&aba=&drill=&limite=
 * `drill` vem das chaves devolvidas em `/ncg` (aco/pco/passivoErratico/servicoDivida/faixas/informativos).
 * `limite=0` ou `todos` = export sem corte (teto de segurança no servidor).
 */
export async function getNcgDetalhe(req: Request, res: Response): Promise<void> {
  try {
    const unidade = validarUnidadeNcg(req.query.unidade);
    const aba = validarAbaNcg(req.query.aba);
    const drill = typeof req.query.drill === 'string' ? req.query.drill : '';
    const limiteRaw = typeof req.query.limite === 'string' ? req.query.limite.trim().toLowerCase() : '';
    let limite: number | null | undefined;
    if (limiteRaw === 'todos' || limiteRaw === '0') limite = null;
    else if (limiteRaw) {
      const n = Number(limiteRaw);
      limite = Number.isFinite(n) && n > 0 ? Math.trunc(n) : undefined;
    }
    const detalhe = await detalharNcg({
      unidade,
      aba,
      drill,
      limite,
      forcar: flagVerdadeira(req.query.atualizar),
    });
    res.json(detalhe);
  } catch (err) {
    responderErro(res, 'getNcgDetalhe', err);
  }
}
