/**
 * PDF da aprovação da coleta, no mesmo critério do extrato da tela:
 * cabeçalho em grade, preços de todos os fornecedores e vencedor em verde.
 */

import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { prisma } from '../config/prisma.js';
import type { ExtratoAprovacaoColeta } from './coletaAprovacaoLinkService.js';

type LinhaPdf = {
  codigo: string;
  descricao: string;
  unidade: string;
  observacoes: string;
  qtdeAprovada: string;
  vencedorId: number;
  precosPorFornecedor: string[];
};

function texto(v: unknown): string {
  if (v == null) return '';
  return String(v).trim();
}

function campo(obj: Record<string, unknown>, re: RegExp): string {
  const key = Object.keys(obj).find((k) => re.test(k));
  return key ? texto(obj[key]) : '';
}

function fmtMoeda(v: number): string {
  return v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtDataHora(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return iso;
  }
}

function apenasNomeFornecedor(nome: string): string {
  const s = nome.trim();
  const idx = s.indexOf(' - ');
  if (idx !== -1) {
    const antes = s.slice(0, idx).trim();
    const depois = s.slice(idx + 3).trim();
    if (/^[\d.\/\-]+$/.test(antes) && depois) return depois;
  }
  return s;
}

function detalhePreco(
  preco: { precoNF: number; percIPI: number; percICMS: number; precoTotal: number; comentario?: string | null } | undefined,
  vencedor: boolean
): string {
  if (!preco) return '—';
  const linhas = [
    vencedor ? 'VENCEDOR' : '',
    `NF: R$ ${fmtMoeda(preco.precoNF)}`,
    `IPI ${fmtMoeda(preco.percIPI)}% | ICMS ${fmtMoeda(preco.percICMS)}%`,
    `Total: R$ ${fmtMoeda(preco.precoTotal)}`,
    preco.comentario?.trim() ?? '',
  ].filter(Boolean);
  return linhas.join('\n');
}

function linhasDoExtrato(
  extrato: ExtratoAprovacaoColeta,
  dadosPorRegistro: Map<number, Record<string, unknown>>
): LinhaPdf[] {
  const fornecedores = extrato.retrato?.fornecedores ?? [];
  return (extrato.retrato?.produtos ?? []).map((p) => {
    const dados = dadosPorRegistro.get(p.registroId) ?? {};
    const vencedorId = p.idFornecedorVencedor ?? 0;
    return {
      codigo: p.codigo || campo(dados, /codigo\s*do\s*produto/i),
      descricao: p.descricao || campo(dados, /descricao\s*do\s*produto/i),
      unidade: p.unidade || campo(dados, /unidade\s*de\s*medida/i),
      observacoes: [
        campo(dados, /observacoes\s*sc/i),
        p.rejeitado ? `Rejeitado${p.motivoRejeicao ? `: ${p.motivoRejeicao}` : ''}` : '',
        p.reavaliacao ? `Reavaliar${p.pedidoReavaliacao ? `: ${p.pedidoReavaliacao}` : ''}` : '',
      ]
        .filter(Boolean)
        .join(' | '),
      qtdeAprovada: p.qtdeAprovada != null ? String(p.qtdeAprovada) : '—',
      vencedorId,
      precosPorFornecedor: fornecedores.map((f) =>
        detalhePreco(
          p.precos.find((c) => c.idFornecedor === f.idPessoa),
          vencedorId > 0 && f.idPessoa === vencedorId
        )
      ),
    };
  });
}

export async function gerarPdfAprovacaoColeta(coletaId: number): Promise<{ buffer: Buffer; fileName: string }> {
  const coleta = await prisma.coletaPrecos.findUnique({
    where: { id: coletaId },
    select: {
      id: true,
      createdAt: true,
      usuarioCriacao: true,
      observacoes: true,
      status: true,
      registros: { select: { id: true, dados: true } },
    },
  });
  if (!coleta) throw new Error('Coleta não encontrada.');
  const { obterExtratoAprovacaoColeta } = await import('./coletaAprovacaoLinkService.js');
  const extrato = await obterExtratoAprovacaoColeta(coletaId);
  const dadosPorRegistro = new Map<number, Record<string, unknown>>();
  for (const reg of coleta.registros) {
    try {
      const parsed = JSON.parse(reg.dados || '{}') as unknown;
      if (parsed && typeof parsed === 'object') dadosPorRegistro.set(reg.id, parsed as Record<string, unknown>);
    } catch {
      dadosPorRegistro.set(reg.id, {});
    }
  }

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(`Aprovação — Coleta #${coleta.id}`, 10, 12);

  autoTable(doc, {
    startY: 16,
    margin: { left: 10, right: 10 },
    theme: 'grid',
    styles: { fontSize: 9, cellPadding: 1.6, textColor: 20, valign: 'top' },
    body: [
      [
        'Sistema de Qualidade - Só Aço',
        `Usuário Criação: ${(coleta.usuarioCriacao ?? '—').toUpperCase()}`,
        'Documento: Aprovação',
        `Enviado por: ${(extrato.enviadoPorLogin ?? '—').toUpperCase()} em ${fmtDataHora(extrato.enviadoEm)}`,
      ],
      [
        '01.001.004 - Coleta de Preços',
        `Data Coleta: ${fmtDataHora(coleta.createdAt.toISOString())}`,
        `Aprovado por: ${(extrato.aprovadorNome ?? '—').toUpperCase()}`,
        `IP de origem: ${extrato.ipDecisao || '—'}`,
      ],
      [
        `Nº Coleta: ${coleta.id}`,
        `Status: ${coleta.status ?? '—'}`,
        `Login: ${(extrato.loginDecisao ?? extrato.aprovadorLogin ?? '—').toUpperCase()}`,
        `Máquina / aparelho: ${[extrato.hostnameDecisao, extrato.origemDecisao].filter(Boolean).join(' · ') || '—'}`,
      ],
      [
        `Resultado: ${extrato.decisao ?? coleta.status ?? '—'}`,
        `Data e horário: ${fmtDataHora(extrato.decididoEm ?? extrato.enviadoEm)}`,
        'Itens em verde = fornecedor vencedor',
        'Os demais fornecedores permanecem com os preços da cotação.',
      ],
    ],
    columnStyles: {
      0: { cellWidth: (pageW - 20) / 4 },
      1: { cellWidth: (pageW - 20) / 4 },
      2: { cellWidth: (pageW - 20) / 4, fillColor: [236, 253, 245] },
      3: { cellWidth: (pageW - 20) / 4 },
    },
  });

  const fornecedores = extrato.retrato?.fornecedores ?? [];
  const linhas = linhasDoExtrato(extrato, dadosPorRegistro);
  const startY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 40) + 4;
  const usable = pageW - 20;
  const fornCount = Math.max(fornecedores.length, 1);
  const larguraFixa = 18 + 48 + 12 + 32 + 16;
  const larguraForn = Math.max(28, (usable - larguraFixa) / fornCount);
  autoTable(doc, {
    startY,
    margin: { left: 10, right: 10 },
    theme: 'grid',
    styles: { fontSize: 7.5, cellPadding: 1.2, textColor: 20, valign: 'top', overflow: 'linebreak' },
    headStyles: { fillColor: [30, 64, 175], textColor: 255, fontStyle: 'bold' },
    head: [[
      'Código',
      'Descrição',
      'Und',
      'Observações',
      'Qtd Aprov',
      ...fornecedores.map((f) => apenasNomeFornecedor(f.nome) || `F${f.idPessoa}`),
    ]],
    columnStyles: {
      0: { cellWidth: 18 },
      1: { cellWidth: 48 },
      2: { cellWidth: 12 },
      3: { cellWidth: 32 },
      4: { cellWidth: 16 },
      ...Object.fromEntries(fornecedores.map((_, i) => [5 + i, { cellWidth: larguraForn }])),
    },
    body: linhas.map((l) => [
      l.codigo,
      l.descricao,
      l.unidade || '—',
      l.observacoes || '—',
      l.qtdeAprovada,
      ...l.precosPorFornecedor,
    ]),
    didParseCell: (data) => {
      if (data.section !== 'body' || data.column.index < 5) return;
      const linha = linhas[data.row.index];
      const forn = fornecedores[data.column.index - 5];
      if (linha && forn && linha.vencedorId > 0 && forn.idPessoa === linha.vencedorId) {
        data.cell.styles.fillColor = [209, 250, 229];
        data.cell.styles.fontStyle = 'bold';
      }
    },
  });

  const obs = (extrato.observacoes ?? coleta.observacoes ?? '').trim();
  if (obs) {
    const y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 180) + 8;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('Observações da coleta:', 10, y);
    doc.setFont('helvetica', 'normal');
    doc.text(doc.splitTextToSize(obs, pageW - 20), 10, y + 5);
  }

  const buffer = Buffer.from(doc.output('arraybuffer'));
  return { buffer, fileName: `Aprovacao-Coleta-${coleta.id}.pdf` };
}
