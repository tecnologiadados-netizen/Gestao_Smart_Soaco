import { prisma } from '../config/prisma.js';
import { capturarPreviewSistemaExterno, removerPreviewSistemaExterno, salvarPreviewEnviado } from './sistemaExternoPreviewService.js';
import { normalizarUrlSistemaExterno } from '../utils/sistemaExternoUrl.js';

export type SistemaExternoDto = {
  id: number;
  nome: string;
  url: string;
  descricao: string | null;
  ordem: number;
  ativo: boolean;
  origem: 'interno' | 'externo';
  previewUrl: string | null;
  previewAtualizadoEm: string | null;
};

export type OrigemSistemaRotina = 'interno' | 'externo';

const SEED_SISTEMAS: Array<{
  nome: string;
  url: string;
  descricao: string;
  ordem: number;
  origem: OrigemSistemaRotina;
}> = [
  {
    nome: 'Sistema Nomus',
    url: 'https://soaco.nomus.com.br/soaco/Login.do?metodo=PreLogin',
    descricao: 'ERP industrial da Só Aço. Use para pedidos, estoque, compras, produção e faturamento.',
    ordem: 1,
    origem: 'externo',
  },
  {
    nome: 'Otimiza',
    url: 'http://10.80.1.231:5290/login',
    descricao: 'Portal de solicitações e chamados da Só Aço. Use para abrir, acompanhar e aprovar demandas internas, com etapa e responsável visíveis.',
    ordem: 2,
    origem: 'interno',
  },
  {
    nome: 'Universidade Só Aço',
    url: 'https://universidade.gsmartsoaco.com.br/',
    descricao: 'Universidade corporativa da Só Aço. Treinamentos e conteúdos para os colaboradores.',
    ordem: 3,
    origem: 'interno',
  },
];

function lerOrigem(raw: unknown, fallback: OrigemSistemaRotina = 'interno'): OrigemSistemaRotina {
  const valor = String(raw ?? '').trim().toLowerCase();
  if (!valor) return fallback;
  if (valor === 'interno' || valor === 'externo') return valor;
  throw new Error('Classifique o sistema como interno ou externo.');
}

function toDto(row: {
  id: number;
  nome: string;
  url: string;
  descricao: string | null;
  ordem: number;
  ativo: boolean;
  origem: string;
  previewPath: string | null;
  previewAtualizadoEm: Date | null;
}): SistemaExternoDto {
  const previewUrl = row.previewPath
    ? `${row.previewPath}${row.previewAtualizadoEm ? `?v=${row.previewAtualizadoEm.getTime()}` : ''}`
    : null;
  return {
    id: row.id,
    nome: row.nome,
    url: row.url,
    descricao: row.descricao,
    ordem: row.ordem,
    ativo: row.ativo,
    origem: row.origem === 'externo' ? 'externo' : 'interno',
    previewUrl,
    previewAtualizadoEm: row.previewAtualizadoEm?.toISOString() ?? null,
  };
}

async function capturarPreviasEmSegundoPlano(ids: number[]): Promise<void> {
  for (const id of ids) {
    try {
      await capturarEAtualizarPreview(id);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[sistemas-externos] Prévia inicial #${id} falhou: ${msg}`);
    }
  }
}

async function garantirSeedSistemasExternos(): Promise<void> {
  const total = await prisma.sistemaExterno.count();
  if (total > 0) return;
  const ids: number[] = [];
  for (const item of SEED_SISTEMAS) {
    const criado = await prisma.sistemaExterno.create({
      data: {
        nome: item.nome,
        url: item.url,
        descricao: item.descricao,
        ordem: item.ordem,
        ativo: true,
        origem: item.origem,
      },
    });
    ids.push(criado.id);
  }
  void capturarPreviasEmSegundoPlano(ids);
}

export async function listarSistemasExternos(opts: { somenteAtivos: boolean }): Promise<SistemaExternoDto[]> {
  await garantirSeedSistemasExternos();
  const rows = await prisma.sistemaExterno.findMany({
    where: opts.somenteAtivos ? { ativo: true } : undefined,
    orderBy: [{ ordem: 'asc' }, { nome: 'asc' }],
  });
  return rows.map(toDto);
}

function lerNome(raw: unknown): string {
  const nome = String(raw ?? '').trim();
  if (!nome) throw new Error('Informe o nome do sistema.');
  if (nome.length > 80) throw new Error('O nome do sistema deve ter até 80 caracteres.');
  return nome;
}

function lerDescricao(raw: unknown): string | null {
  const texto = String(raw ?? '').trim();
  if (!texto) return null;
  if (texto.length > 600) throw new Error('A descrição deve ter até 600 caracteres.');
  return texto;
}

function lerOrdem(raw: unknown, fallback: number): number {
  if (raw == null || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) throw new Error('Ordem inválida.');
  return Math.max(0, Math.round(n));
}

export async function criarSistemaExterno(body: Record<string, unknown>): Promise<SistemaExternoDto> {
  const nome = lerNome(body.nome);
  const url = normalizarUrlSistemaExterno(body.url);
  const descricao = lerDescricao(body.descricao);
  const maxOrdem = await prisma.sistemaExterno.aggregate({ _max: { ordem: true } });
  const ordem = lerOrdem(body.ordem, (maxOrdem._max.ordem ?? 0) + 1);
  const ativo = body.ativo === false ? false : true;
  const origem = lerOrigem(body.origem);
  const criado = await prisma.sistemaExterno.create({
    data: { nome, url, descricao, ordem, ativo, origem },
  });
  try {
    return await capturarEAtualizarPreview(criado.id);
  } catch {
    return toDto(criado);
  }
}

export async function atualizarSistemaExterno(id: number, body: Record<string, unknown>): Promise<SistemaExternoDto> {
  const atual = await prisma.sistemaExterno.findUnique({ where: { id } });
  if (!atual) throw new Error('Sistema não encontrado.');
  const nome = body.nome != null ? lerNome(body.nome) : atual.nome;
  const url = body.url != null ? normalizarUrlSistemaExterno(body.url) : atual.url;
  const descricao = body.descricao !== undefined ? lerDescricao(body.descricao) : atual.descricao;
  const ordem = body.ordem !== undefined ? lerOrdem(body.ordem, atual.ordem) : atual.ordem;
  const ativo = body.ativo !== undefined ? Boolean(body.ativo) : atual.ativo;
  const origem = body.origem !== undefined ? lerOrigem(body.origem) : lerOrigem(atual.origem);
  const urlMudou = url !== atual.url;
  const salvo = await prisma.sistemaExterno.update({
    where: { id },
    data: { nome, url, descricao, ordem, ativo, origem },
  });
  if (urlMudou) {
    try {
      return await capturarEAtualizarPreview(id);
    } catch {
      return toDto(salvo);
    }
  }
  return toDto(salvo);
}

export async function definirAtivoSistemaExterno(id: number, ativo: boolean): Promise<SistemaExternoDto> {
  const atual = await prisma.sistemaExterno.findUnique({ where: { id } });
  if (!atual) throw new Error('Sistema não encontrado.');
  const salvo = await prisma.sistemaExterno.update({
    where: { id },
    data: { ativo },
  });
  return toDto(salvo);
}

export async function excluirSistemaExterno(id: number): Promise<void> {
  const atual = await prisma.sistemaExterno.findUnique({ where: { id } });
  if (!atual) throw new Error('Sistema não encontrado.');
  await prisma.sistemaExterno.delete({ where: { id } });
  removerPreviewSistemaExterno(id);
}

export async function capturarEAtualizarPreview(id: number): Promise<SistemaExternoDto> {
  const atual = await prisma.sistemaExterno.findUnique({ where: { id } });
  if (!atual) throw new Error('Sistema não encontrado.');
  const previewPath = await capturarPreviewSistemaExterno(id, atual.url);
  const salvo = await prisma.sistemaExterno.update({
    where: { id },
    data: { previewPath, previewAtualizadoEm: new Date() },
  });
  return toDto(salvo);
}

export async function gravarPreviewEnviado(id: number, buffer: Buffer): Promise<SistemaExternoDto> {
  const atual = await prisma.sistemaExterno.findUnique({ where: { id } });
  if (!atual) throw new Error('Sistema não encontrado.');
  const previewPath = salvarPreviewEnviado(id, buffer);
  const salvo = await prisma.sistemaExterno.update({
    where: { id },
    data: { previewPath, previewAtualizadoEm: new Date() },
  });
  return toDto(salvo);
}
