import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { EtapaDestinada, LinhaDestinada } from '../../api/gestaoEntradas';
import { imageUrlToDataUrl } from '../../utils/imageDataUrl';

const ETAPAS_PRE_ENTRADA = new Set<EtapaDestinada>([
  'pre_entrada',
  'verificar_double_check',
  'double_check_otimiza',
  'aguardando_material',
  'conferencia_fisica',
  'aguardando_mesa',
]);

const MOTIVO: Record<EtapaDestinada, string> = {
  sem_documento: 'Sem documento',
  pre_entrada: 'Pré-entrada',
  verificar_double_check: 'Verificar Double Check',
  double_check_otimiza: 'Pendente Double Check e Otimiza',
  aguardando_material: 'Aguardando material',
  conferencia_fisica: 'Conferência física',
  aguardando_mesa: 'Aguardando a Mesa',
  efetivado: 'Efetivado',
  nao_e_compra: 'Não é compra nossa',
};

const NAVY: [number, number, number] = [0, 32, 64];
const OURO: [number, number, number] = [240, 160, 0];
const TINTA: [number, number, number] = [15, 23, 42];
const GRADE: [number, number, number] = [51, 65, 85];
const ZEBRADO: [number, number, number] = [236, 242, 248];
const FAIXA: [number, number, number] = [232, 238, 246];
const ATRASO: [number, number, number] = [153, 27, 27];
const BRANCO: [number, number, number] = [255, 255, 255];
const LOGO_URL = '/logo-soaco-email.png';
const LOGO_LARGURA = 40;
const LOGO_ALTURA = 15.3;

export type LinhaPendenciaRelatorio = {
  nf: string;
  fornecedor: string;
  motivo: string;
  otimiza: string;
  etapa: string;
  responsavel: string;
  atraso: string;
  atrasoDias: number | null;
};

export type BlocoPendenciaRelatorio = {
  titulo: string;
  detalhe: string;
  linhas: LinhaPendenciaRelatorio[];
};

function chamadoAberto(status: LinhaDestinada['chamados'][number]['status']): boolean {
  return status === 'in_progress' || status == null;
}

function textoAtraso(dias: number | null): string {
  if (dias == null) return '—';
  if (dias <= 0) return 'No prazo';
  if (dias === 1) return '1 dia';
  return `${dias} dias`;
}

function nomeProprio(palavra: string): string {
  const baixo = palavra.toLocaleLowerCase('pt-BR');
  return baixo.charAt(0).toLocaleUpperCase('pt-BR') + baixo.slice(1);
}

/** Uma palavra é setor (Compras, Fiscal). Nome com sobrenome é pessoa. */
function ehSetor(responsavel: string): boolean {
  return responsavel.trim().split(/\s+/).length === 1;
}

/** Pendente no Otimiza: o que ainda falta é o retorno de quem está com o chamado. */
function motivoPendencia(
  linha: LinhaDestinada,
  chamado: LinhaDestinada['chamados'][number] | null,
): string {
  const responsavel = chamado?.responsavel?.trim();
  if (chamado && chamadoAberto(chamado.status) && responsavel) {
    if (ehSetor(responsavel)) return `Resta retorno do ${nomeProprio(responsavel)}`;
    return `Resta retorno de ${nomeProprio(responsavel.split(/\s+/)[0] ?? responsavel)}`;
  }
  return MOTIVO[linha.etapa] ?? linha.etapa;
}

function fmtDataBr(ymd: string): string {
  const [y, m, d] = ymd.slice(0, 10).split('-');
  if (!y || !m || !d) return ymd;
  return `${d}/${m}/${y}`;
}

function linhaRelatorio(
  linha: LinhaDestinada,
  chamado: LinhaDestinada['chamados'][number] | null,
): LinhaPendenciaRelatorio {
  return {
    nf: linha.numero,
    fornecedor: linha.nomeFornecedor?.trim() || '—',
    motivo: motivoPendencia(linha, chamado),
    otimiza: chamado ? String(chamado.numero) : '—',
    etapa: chamado?.etapa?.trim() || '—',
    responsavel: chamado?.responsavel?.trim() || '—',
    atraso: chamado ? textoAtraso(chamado.atrasoDias) : '—',
    atrasoDias: chamado?.atrasoDias ?? null,
  };
}

function ordenar(linhas: LinhaPendenciaRelatorio[]): LinhaPendenciaRelatorio[] {
  return [...linhas].sort((a, b) => {
    const atrasoA = a.atrasoDias ?? -1;
    const atrasoB = b.atrasoDias ?? -1;
    if (atrasoB !== atrasoA) return atrasoB - atrasoA;
    return a.nf.localeCompare(b.nf, 'pt-BR', { numeric: true });
  });
}

function notasDe(linhas: LinhaPendenciaRelatorio[]): number {
  return new Set(linhas.map((linha) => linha.nf)).size;
}

/** Três pendências do período: material na empresa, material a caminho com Otimiza aberto, e sem documento. */
export function montarBlocosPendenciasGerais(linhas: LinhaDestinada[]): BlocoPendenciaRelatorio[] {
  const naEmpresa: LinhaPendenciaRelatorio[] = [];
  const aCaminho: LinhaPendenciaRelatorio[] = [];
  const semDocumento: LinhaPendenciaRelatorio[] = [];

  for (const linha of linhas) {
    const abertos = linha.chamados.filter((chamado) => chamadoAberto(chamado.status));
    if (ETAPAS_PRE_ENTRADA.has(linha.etapa) && linha.materialPreEntrada === 'disponivel') {
      const chamados = linha.chamados.length > 0 ? linha.chamados : [null];
      for (const chamado of chamados) naEmpresa.push(linhaRelatorio(linha, chamado));
      continue;
    }
    if (ETAPAS_PRE_ENTRADA.has(linha.etapa) && linha.materialPreEntrada !== 'disponivel' && abertos.length > 0) {
      for (const chamado of abertos) aCaminho.push(linhaRelatorio(linha, chamado));
      continue;
    }
    if (linha.etapa === 'sem_documento' && abertos.length > 0) {
      for (const chamado of abertos) semDocumento.push(linhaRelatorio(linha, chamado));
    }
  }

  return [
    {
      titulo: '1. Material já na empresa',
      detalhe: 'Pré-entrada com o material disponível',
      linhas: ordenar(naEmpresa),
    },
    {
      titulo: '2. Material ainda não está na empresa',
      detalhe: 'Pré-entrada com Otimiza em aberto',
      linhas: ordenar(aCaminho),
    },
    {
      titulo: '3. Sem documento',
      detalhe: 'Nota sem pré-entrada e com Otimiza em aberto',
      linhas: ordenar(semDocumento),
    },
  ];
}

function desenharLogo(doc: jsPDF, logo: string | null, x: number, y: number, largura: number, altura: number): void {
  if (!logo) return;
  try {
    doc.addImage(logo, 'PNG', x, y, largura, altura);
  } catch {
    /* segue sem a logomarca se o arquivo não carregar */
  }
}

function desenharCabecalho(
  doc: jsPDF,
  logo: string | null,
  dataInicio: string,
  dataFim: string,
  agora: string,
): number {
  const margem = 12;
  const largura = doc.internal.pageSize.getWidth();
  const topo = 8;
  desenharLogo(doc, logo, margem, topo, LOGO_LARGURA, LOGO_ALTURA);
  const textoX = logo ? margem + LOGO_LARGURA + 6 : margem;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(...NAVY);
  doc.text('Relatório de pendências geral', textoX, topo + 6.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(...GRADE);
  doc.text(
    `Emissão de ${fmtDataBr(dataInicio)} a ${fmtDataBr(dataFim)}  ·  Impresso em ${agora}`,
    textoX,
    topo + 12,
  );
  const linhaY = topo + LOGO_ALTURA + 3;
  doc.setDrawColor(...OURO);
  doc.setLineWidth(1.15);
  doc.line(margem, linhaY, largura - margem, linhaY);
  doc.setDrawColor(...NAVY);
  doc.setLineWidth(0.35);
  doc.line(margem, linhaY + 1.5, largura - margem, linhaY + 1.5);
  return linhaY + 7;
}

function desenharContinuacao(doc: jsPDF, logo: string | null): void {
  const margem = 12;
  const largura = doc.internal.pageSize.getWidth();
  const alturaLogo = 9;
  const larguraLogo = (LOGO_LARGURA / LOGO_ALTURA) * alturaLogo;
  desenharLogo(doc, logo, margem, 5, larguraLogo, alturaLogo);
  const textoX = logo ? margem + larguraLogo + 4 : margem;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...NAVY);
  doc.text('Relatório de pendências geral', textoX, 11);
  doc.setDrawColor(...OURO);
  doc.setLineWidth(0.9);
  doc.line(margem, 16, largura - margem, 16);
}

function montarPdf(
  dataInicio: string,
  dataFim: string,
  blocos: BlocoPendenciaRelatorio[],
  logo: string | null,
): jsPDF {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const margem = 12;
  const agora = new Date().toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  const paginasComTopo = new Set<number>([1]);
  let y = desenharCabecalho(doc, logo, dataInicio, dataFim, agora);
  const altura = doc.internal.pageSize.getHeight();
  const largura = doc.internal.pageSize.getWidth();
  const larguraUtil = largura - margem * 2;

  for (const bloco of blocos) {
    if (y > altura - 32) {
      doc.addPage();
      desenharContinuacao(doc, logo);
      paginasComTopo.add(doc.getCurrentPageInfo().pageNumber);
      y = 21;
    }
    const notas = notasDe(bloco.linhas);
    const faixaH = 11;
    doc.setFillColor(...FAIXA);
    doc.rect(margem, y, larguraUtil, faixaH, 'F');
    doc.setFillColor(...OURO);
    doc.rect(margem, y, 1.8, faixaH, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(...NAVY);
    doc.text(bloco.titulo, margem + 5, y + 4.6);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(...GRADE);
    const resumo = notas === 0 ? 'Nenhuma' : notas === 1 ? '1 nota' : `${notas} notas`;
    doc.text(`${bloco.detalhe} · ${resumo}`, margem + 5, y + 9);
    y += faixaH + 2;

    if (bloco.linhas.length === 0) {
      y += 4;
      continue;
    }

    autoTable(doc, {
      startY: y,
      margin: { left: margem, right: margem, top: 20, bottom: 14 },
      tableWidth: larguraUtil,
      theme: 'grid',
      head: [['NF', 'Fornecedor', 'Por que está parado', 'Otimiza', 'Etapa', 'Responsável', 'Atraso']],
      body: bloco.linhas.map((linha) => [
        linha.nf,
        linha.fornecedor,
        linha.motivo,
        linha.otimiza,
        linha.etapa,
        linha.responsavel,
        linha.atraso,
      ]),
      styles: {
        font: 'helvetica',
        fontSize: 10,
        cellPadding: 2.2,
        textColor: TINTA,
        lineColor: GRADE,
        lineWidth: 0.28,
        overflow: 'linebreak',
        valign: 'middle',
      },
      headStyles: {
        fillColor: NAVY,
        textColor: BRANCO,
        fontStyle: 'bold',
        fontSize: 10,
        halign: 'center',
        valign: 'middle',
        lineColor: OURO,
        lineWidth: 0.3,
      },
      alternateRowStyles: { fillColor: ZEBRADO },
      columnStyles: {
        0: { cellWidth: 24, fontStyle: 'bold', halign: 'center' },
        1: { cellWidth: 62 },
        2: { cellWidth: 56 },
        3: { cellWidth: 22, halign: 'center' },
        4: { cellWidth: 46 },
        5: { cellWidth: 41 },
        6: { cellWidth: 22, halign: 'center' },
      },
      didParseCell: (data) => {
        if (data.section === 'head') {
          data.cell.styles.halign = 'center';
          data.cell.styles.valign = 'middle';
          return;
        }
        if (data.section !== 'body' || data.column.index !== 6) return;
        const texto = String(data.cell.raw ?? '');
        if (texto.endsWith('dias') || texto === '1 dia') {
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.textColor = ATRASO;
        }
      },
      didDrawPage: () => {
        const pagina = doc.getCurrentPageInfo().pageNumber;
        if (paginasComTopo.has(pagina)) return;
        paginasComTopo.add(pagina);
        desenharContinuacao(doc, logo);
      },
    });
    const fim = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y;
    y = fim + 8;
  }

  const total = doc.getNumberOfPages();
  for (let pagina = 1; pagina <= total; pagina += 1) {
    doc.setPage(pagina);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...GRADE);
    doc.text('SÓ AÇO · Relatório de pendências geral', margem, altura - 6);
    doc.text(`${pagina} / ${total}`, largura - margem, altura - 6, { align: 'right' });
  }
  return doc;
}

/** Abre o PDF para impressão. Se o navegador bloquear a janela, baixa o arquivo. */
export async function imprimirPendenciasDestinadas(params: {
  dataInicio: string;
  dataFim: string;
  linhas: LinhaDestinada[];
}): Promise<'aberto' | 'baixado' | 'vazio'> {
  const blocos = montarBlocosPendenciasGerais(params.linhas);
  if (blocos.every((bloco) => bloco.linhas.length === 0)) return 'vazio';
  const logo = await imageUrlToDataUrl(LOGO_URL);
  const doc = montarPdf(params.dataInicio, params.dataFim, blocos, logo);
  const blob = doc.output('blob');
  const url = URL.createObjectURL(blob);
  const janela = window.open(url, '_blank', 'noopener,noreferrer');
  if (!janela) {
    doc.save('relatorio-pendencias-geral.pdf');
    URL.revokeObjectURL(url);
    return 'baixado';
  }
  window.setTimeout(() => {
    try {
      janela.focus();
      janela.print();
    } catch {
      /* o usuário imprime pela janela do PDF */
    }
  }, 700);
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return 'aberto';
}
