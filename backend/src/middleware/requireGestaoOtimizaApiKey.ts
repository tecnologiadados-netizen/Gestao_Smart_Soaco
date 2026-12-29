import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';

function chaveConfigurada(): string {
  return process.env.GESTAO_OTIMIZA_API_KEY?.trim() ?? '';
}

function chaveInformada(req: Request): string {
  const header = req.headers['x-api-key'];
  if (typeof header === 'string' && header.trim()) return header.trim();
  if (Array.isArray(header) && header[0]?.trim()) return header[0].trim();
  return '';
}

function chavesIguais(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

/** Autenticação máquina-a-máquina da API que o Otimiza consulta. */
export function requireGestaoOtimizaApiKey(req: Request, res: Response, next: NextFunction): void {
  const esperada = chaveConfigurada();
  if (!esperada) {
    res.status(503).json({ error: 'A API de previsão para o Otimiza não está configurada.' });
    return;
  }
  const informada = chaveInformada(req);
  if (!informada || !chavesIguais(informada, esperada)) {
    res.status(401).json({ error: 'Chave de API inválida ou ausente.' });
    return;
  }
  next();
}
