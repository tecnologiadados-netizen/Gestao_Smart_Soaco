import { prisma } from '../config/prisma.js';

export type ColaboradorOrganico = {
  matricula: string;
  nome: string;
  setor: string;
  status: string;
};

const STATUS_DESLIGADO = 'Desligado';

export function normalizarNomeColaborador(nome: string | null | undefined): string {
  return String(nome ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

export function colaboradorOrganicoAtivo(status: string | null | undefined): boolean {
  return String(status ?? '').trim() !== STATUS_DESLIGADO;
}

export async function listarColaboradoresOrganicoAtivos(): Promise<ColaboradorOrganico[]> {
  const rows = await prisma.rhOrganico.findMany({
    where: { status: { not: STATUS_DESLIGADO } },
    select: { matricula: true, nome: true, setor: true, status: true },
    orderBy: { nome: 'asc' },
  });
  return rows
    .map((r) => ({
      matricula: r.matricula.trim(),
      nome: r.nome.trim(),
      setor: r.setor.trim(),
      status: r.status.trim(),
    }))
    .filter((r) => r.matricula);
}

export async function obterColaboradorOrganico(matricula: string): Promise<ColaboradorOrganico | null> {
  const chave = matricula.trim();
  if (!chave) return null;
  const row = await prisma.rhOrganico.findFirst({
    where: { matricula: chave },
    select: { matricula: true, nome: true, setor: true, status: true },
  });
  if (!row) return null;
  return {
    matricula: row.matricula.trim(),
    nome: row.nome.trim(),
    setor: row.setor.trim(),
    status: row.status.trim(),
  };
}
