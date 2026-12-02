/**
 * Catálogo de planos de contas para a parametrização da NCG.
 * Fonte: planoContasAtivoDfc.json (ids Nomus = idContaDfc; Shop9 resolve para os mesmos ids por nome).
 */
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { NCG_CONTAS_EMPRESTIMO } from './ncgConstantes.js';

export type NcgPlanoContasOpcao = {
  id: number;
  nome: string;
  classificacao: string | null;
  bloqueada: boolean;
};

type PlanoAtivoJson = { id?: unknown; nome?: unknown; classificacao?: unknown };

function carregarPlanosAtivos(): PlanoAtivoJson[] {
  const rel = 'frontend/src/pages/financeiro/dfc/planoContasAtivoDfc.json';
  const candidatos = [
    join(process.cwd(), rel),
    join(process.cwd(), '..', rel),
    join(process.cwd(), 'dist', '..', rel),
  ];
  for (const p of candidatos) {
    if (!existsSync(p)) continue;
    try {
      const raw = JSON.parse(readFileSync(p, 'utf-8')) as unknown;
      return Array.isArray(raw) ? (raw as PlanoAtivoJson[]) : [];
    } catch (e) {
      console.error('[ncgPlanosContasRepository]', e instanceof Error ? e.message : e);
    }
  }
  return [];
}

/** Lista completa de planos (Nomus/Shop9 → DFC), com empréstimos marcados como bloqueados. */
export function listarPlanosContasNcg(): NcgPlanoContasOpcao[] {
  const bloqueados = new Set<number>(NCG_CONTAS_EMPRESTIMO);
  const out: NcgPlanoContasOpcao[] = [];
  const seen = new Set<number>();
  for (const p of carregarPlanosAtivos()) {
    const id = Math.trunc(Number(p.id));
    if (!Number.isFinite(id) || id <= 0 || seen.has(id)) continue;
    seen.add(id);
    const nome = String(p.nome ?? '').trim() || `Conta ${id}`;
    const classificacao = p.classificacao != null ? String(p.classificacao).trim() || null : null;
    out.push({
      id,
      nome,
      classificacao,
      bloqueada: bloqueados.has(id),
    });
  }
  out.sort((a, b) => {
    const ca = a.classificacao ?? '';
    const cb = b.classificacao ?? '';
    return ca.localeCompare(cb, 'pt-BR', { numeric: true }) || a.nome.localeCompare(b.nome, 'pt-BR');
  });
  return out;
}
