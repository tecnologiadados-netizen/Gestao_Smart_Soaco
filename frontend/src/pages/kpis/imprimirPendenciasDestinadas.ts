import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { criarLinkEvidenciaDoubleCheck } from '../../api/compras';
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
  /** Nota com reconhecimento já cumprido e outra pendência na mesma linha. */
  destaque: boolean;
  /** Documento cuja análise de divergência abre no Double Check. */
  idDocumento: number | null;
  linkDivergencia: string | null;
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

function otimizaEncerrado(chamado: LinhaDestinada['chamados'][number]): boolean {
  if (chamado.status === 'completed') return true;
  return semAcento(chamado.etapa ?? '').toLocaleLowerCase('pt-BR').includes('finalizada');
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
  const otimizaJaEncerrou =
    linha.etapa === 'double_check_otimiza' && linha.chamados.some((item) => otimizaEncerrado(item));
  if (otimizaJaEncerrou && (!chamado || otimizaEncerrado(chamado))) {
    return 'Pendente Double Check e\nefet. entrada';
  }
  return MOTIVO[linha.etapa] ?? linha.etapa;
}

function fmtDataBr(ymd: string): string {
  const [y, m, d] = ymd.slice(0, 10).split('-');
  if (!y || !m || !d) return ymd;
  return `${d}/${m}/${y}`;
}

type ChamadoNota = LinhaDestinada['chamados'][number];

function semAcento(texto: string): string {
  return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/** Reconhecimento é a etapa de achar a NF e criar o documento. */
function ehReconhecimento(etapa: string | null): boolean {
  return semAcento(etapa ?? '').toLocaleLowerCase('pt-BR').includes('reconhecimento');
}

function documentoVinculadoAoPedido(linha: LinhaDestinada): boolean {
  return linha.idDocumento != null && linha.idDocumento > 0 && linha.pedidos.length > 0;
}

/**
 * O reconhecimento deixa de ser pendência de entrada quando o documento já existe
 * e está ligado ao pedido. A análise, ou a nota que ainda não tem documento, continua.
 */
function reconhecimentoJaCumprido(linha: LinhaDestinada, chamado: ChamadoNota): boolean {
  return chamadoAberto(chamado.status) && documentoVinculadoAoPedido(linha) && ehReconhecimento(chamado.etapa);
}

function ehAnaliseDivergencia(etapa: string | null): boolean {
  const texto = semAcento(etapa ?? '').toLocaleLowerCase('pt-BR');
  return texto.includes('analise') && texto.includes('diverg');
}

/** Só a análise em andamento tem divergência para abrir no Double Check. */
function documentoDaAnalise(linha: LinhaDestinada, chamados: ChamadoNota[]): number | null {
  if (linha.idDocumento == null || linha.idDocumento <= 0) return null;
  const temAnalise = chamados.some(
    (chamado) =>
      chamadoAberto(chamado.status) &&
      !reconhecimentoJaCumprido(linha, chamado) &&
      ehAnaliseDivergencia(chamado.etapa),
  );
  return temAnalise ? linha.idDocumento : null;
}

function linhaRelatorio(linha: LinhaDestinada, chamado: ChamadoNota | null): LinhaPendenciaRelatorio {
  return {
    nf: linha.numero,
    fornecedor: linha.nomeFornecedor?.trim() || '—',
    motivo: motivoPendencia(linha, chamado),
    otimiza: chamado ? String(chamado.numero) : '—',
    etapa: chamado?.etapa?.trim() || '—',
    responsavel: chamado?.responsavel?.trim() || '—',
    atraso: chamado ? textoAtraso(chamado.atrasoDias) : '—',
    atrasoDias: chamado?.atrasoDias ?? null,
    destaque: false,
    idDocumento: chamado ? documentoDaAnalise(linha, [chamado]) : null,
    linkDivergencia: null,
  };
}

function porAtraso(a: ChamadoNota, b: ChamadoNota): number {
  return (b.atrasoDias ?? -1) - (a.atrasoDias ?? -1);
}

/** Uma linha só para a NF: os chamados que valem e, abaixo, o reconhecimento que não conta nesta nota. */
function linhaComReconhecimento(
  linha: LinhaDestinada,
  chamados: ChamadoNota[],
  historicos: ChamadoNota[],
): LinhaPendenciaRelatorio {
  const atuais = chamados.filter((chamado) => !historicos.includes(chamado)).sort(porAtraso);
  const antigos = [...historicos].sort(porAtraso);
  const principal = atuais.find((chamado) => chamadoAberto(chamado.status)) ?? atuais[0] ?? null;
  const nomeCurto = (responsavel: string | null): string => {
    const limpo = responsavel?.trim();
    if (!limpo) return '—';
    if (ehSetor(limpo)) return nomeProprio(limpo);
    return nomeProprio(limpo.split(/\s+/)[0] ?? limpo);
  };
  const textoDoGrupo = (grupo: ChamadoNota[], antigo: boolean) => ({
    otimiza: grupo.map((chamado) => (antigo ? `${chamado.numero} · não conta` : String(chamado.numero))).join('\n'),
    etapa: grupo.map((chamado) => chamado.etapa?.trim() || '—').join('\n'),
    responsavel: grupo.map((chamado) => nomeCurto(chamado.responsavel)).join('\n'),
    atraso: grupo.map((chamado) => (antigo ? '—' : textoAtraso(chamado.atrasoDias))).join('\n'),
  });
  const acima = textoDoGrupo(atuais.length > 0 ? atuais : antigos, atuais.length === 0);
  const abaixo = atuais.length > 0 && antigos.length > 0 ? textoDoGrupo(antigos, true) : null;
  const juntar = (primeiro: string, segundo: string | undefined) => (segundo ? `${primeiro}\n\n${segundo}` : primeiro);
  return {
    nf: linha.numero,
    fornecedor: linha.nomeFornecedor?.trim() || '—',
    motivo: motivoPendencia(linha, principal),
    otimiza: juntar(acima.otimiza, abaixo?.otimiza),
    etapa: juntar(acima.etapa, abaixo?.etapa),
    responsavel: juntar(acima.responsavel, abaixo?.responsavel),
    atraso: juntar(acima.atraso, abaixo?.atraso),
    atrasoDias: principal?.atrasoDias ?? null,
    destaque: historicos.length > 0,
    idDocumento: documentoDaAnalise(linha, atuais),
    linkDivergencia: null,
  };
}

function linhasDaNota(
  linha: LinhaDestinada,
  chamados: Array<ChamadoNota | null>,
): LinhaPendenciaRelatorio[] {
  const reais = chamados.filter(
    (chamado): chamado is ChamadoNota => chamado != null && chamadoAberto(chamado.status),
  );
  if (reais.length === 0) return [linhaRelatorio(linha, null)];
  const historicos = reais.filter((chamado) => reconhecimentoJaCumprido(linha, chamado));
  const atuais = reais.filter((chamado) => !historicos.includes(chamado));
  if (atuais.length === 0) return [linhaRelatorio(linha, null)];
  if (atuais.length === 1 && historicos.length === 0) return [linhaRelatorio(linha, atuais[0])];
  return [linhaComReconhecimento(linha, reais, historicos)];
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

/** Texto da coluna “Por que está parado”, numa linha só. */
export function chaveMotivoRelatorio(motivo: string): string {
  return motivo.replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim();
}

export type OpcaoMotivoRelatorio = {
  chave: string;
  quantidade: number;
};

/** Opções que o relatório teria nessa coluna, com a quantidade de linhas de cada uma. */
export function opcoesMotivoRelatorio(linhas: LinhaDestinada[]): OpcaoMotivoRelatorio[] {
  const mapa = new Map<string, number>();
  for (const bloco of montarBlocosPendenciasGerais(linhas)) {
    for (const linha of bloco.linhas) {
      const chave = chaveMotivoRelatorio(linha.motivo);
      mapa.set(chave, (mapa.get(chave) ?? 0) + 1);
    }
  }
  return [...mapa.entries()]
    .map(([chave, quantidade]) => ({ chave, quantidade }))
    .sort((a, b) => a.chave.localeCompare(b.chave, 'pt-BR'));
}

export type FatiaOtimizaRelatorio = {
  rotulo: string;
  quantidade: number;
};

export type ResumoOtimizaRelatorio = {
  total: number;
  porEtapa: FatiaOtimizaRelatorio[];
  porResponsavel: FatiaOtimizaRelatorio[];
};

function rotuloEtapa(etapa: string | null): string {
  const limpo = etapa?.trim();
  return limpo || 'Sem etapa';
}

function rotuloResponsavel(responsavel: string | null): string {
  const limpo = responsavel?.trim();
  if (!limpo) return 'Sem responsável';
  if (ehSetor(limpo)) return nomeProprio(limpo);
  return limpo;
}

function agruparFatias(rotulos: string[]): FatiaOtimizaRelatorio[] {
  const mapa = new Map<string, FatiaOtimizaRelatorio>();
  for (const rotulo of rotulos) {
    const chave = rotulo.toLocaleLowerCase('pt-BR');
    const atual = mapa.get(chave);
    if (atual) atual.quantidade += 1;
    else mapa.set(chave, { rotulo, quantidade: 1 });
  }
  return [...mapa.values()].sort(
    (a, b) => b.quantidade - a.quantidade || a.rotulo.localeCompare(b.rotulo, 'pt-BR'),
  );
}

/** Cada solicitação em aberto entra uma vez, mesmo que apareça em mais de uma nota. */
export function montarResumoOtimiza(linhas: LinhaDestinada[]): ResumoOtimizaRelatorio {
  const porNumero = new Map<number, { etapa: string | null; responsavel: string | null }>();
  for (const linha of linhas) {
    for (const chamado of linha.chamados) {
      if (!chamadoAberto(chamado.status) || reconhecimentoJaCumprido(linha, chamado)) continue;
      const atual = porNumero.get(chamado.numero);
      if (!atual) {
        porNumero.set(chamado.numero, { etapa: chamado.etapa, responsavel: chamado.responsavel });
        continue;
      }
      if (!atual.etapa && chamado.etapa) atual.etapa = chamado.etapa;
      if (!atual.responsavel && chamado.responsavel) atual.responsavel = chamado.responsavel;
    }
  }
  const itens = [...porNumero.values()];
  return {
    total: itens.length,
    porEtapa: agruparFatias(itens.map((item) => rotuloEtapa(item.etapa))),
    porResponsavel: agruparFatias(itens.map((item) => rotuloResponsavel(item.responsavel))),
  };
}

function textoParticipacao(quantidade: number, total: number): string {
  if (total <= 0) return '—';
  const percentual = (quantidade / total) * 100;
  const texto = percentual.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  return `${texto}%`;
}

function fraseTotalOtimiza(total: number): string {
  if (total === 1) return 'solicitação pendente no período';
  return 'solicitações pendentes no período';
}

/** Manifestação SEFAZ 3 = Desconhecimento da operação. */
function ehDesconhecimentoOperacao(linha: LinhaDestinada): boolean {
  return linha.manifestacao === 3;
}

function temOtimizaConcluido(linha: LinhaDestinada): boolean {
  return linha.chamados.some((chamado) => chamado.status === 'completed');
}

/** Sem documento com Otimiza já finalizado: falta só criar a pré-entrada. */
function linhaComOtimizaConcluido(linha: LinhaDestinada): LinhaPendenciaRelatorio {
  const concluidos = [...linha.chamados]
    .filter((chamado) => chamado.status === 'completed')
    .sort((a, b) => b.numero - a.numero);
  return {
    nf: linha.numero,
    fornecedor: linha.nomeFornecedor?.trim() || '—',
    motivo: 'Otimiza concluído ·\nsem documento',
    otimiza: concluidos.map((chamado) => String(chamado.numero)).join('\n') || '—',
    etapa: concluidos.map((chamado) => chamado.etapa?.trim() || '—').join('\n') || '—',
    responsavel: '—',
    atraso: '—',
    atrasoDias: null,
    destaque: false,
    idDocumento: null,
    linkDivergencia: null,
  };
}

/**
 * Três pendências do período: material na empresa, material a caminho com Otimiza aberto,
 * e sem documento (Otimiza em aberto ou concluído, exceto desconhecimento da operação).
 */
export function montarBlocosPendenciasGerais(linhas: LinhaDestinada[]): BlocoPendenciaRelatorio[] {
  const naEmpresa: LinhaPendenciaRelatorio[] = [];
  const aCaminho: LinhaPendenciaRelatorio[] = [];
  const semDocumento: LinhaPendenciaRelatorio[] = [];
  let semDocumentoNaGrade = 0;

  for (const linha of linhas) {
    const abertos = linha.chamados.filter((chamado) => chamadoAberto(chamado.status));
    const queContam = abertos.filter((chamado) => !reconhecimentoJaCumprido(linha, chamado));
    if (ETAPAS_PRE_ENTRADA.has(linha.etapa) && linha.materialPreEntrada === 'disponivel') {
      naEmpresa.push(...linhasDaNota(linha, abertos.length > 0 ? abertos : [null]));
      continue;
    }
    if (ETAPAS_PRE_ENTRADA.has(linha.etapa) && linha.materialPreEntrada !== 'disponivel' && queContam.length > 0) {
      aCaminho.push(...linhasDaNota(linha, abertos));
      continue;
    }
    if (linha.etapa === 'sem_documento') {
      semDocumentoNaGrade += 1;
      if (ehDesconhecimentoOperacao(linha)) continue;
      if (queContam.length > 0) {
        semDocumento.push(...linhasDaNota(linha, abertos));
      } else if (temOtimizaConcluido(linha)) {
        semDocumento.push(linhaComOtimizaConcluido(linha));
      }
    }
  }

  const semDocumentoOrdenado = ordenar(semDocumento);
  const semDocumentoAqui = notasDe(semDocumentoOrdenado);
  const semDocumentoSoNaGrade = Math.max(0, semDocumentoNaGrade - semDocumentoAqui);
  const detalheSemDocumento =
    semDocumentoSoNaGrade > 0
      ? `Com Otimiza em aberto ou concluído · Na grade: ${semDocumentoNaGrade} = ${semDocumentoAqui} aqui + ${semDocumentoSoNaGrade} sem Otimiza`
      : 'Nota sem pré-entrada e com Otimiza em aberto ou concluído';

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
      detalhe: detalheSemDocumento,
      linhas: semDocumentoOrdenado,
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
  titulo: string,
): number {
  const margem = 12;
  const largura = doc.internal.pageSize.getWidth();
  const topo = 8;
  desenharLogo(doc, logo, margem, topo, LOGO_LARGURA, LOGO_ALTURA);
  const textoX = logo ? margem + LOGO_LARGURA + 6 : margem;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(...NAVY);
  doc.text(titulo, textoX, topo + 6.5);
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

function desenharContinuacao(doc: jsPDF, logo: string | null, titulo: string): void {
  const margem = 12;
  const largura = doc.internal.pageSize.getWidth();
  const alturaLogo = 9;
  const larguraLogo = (LOGO_LARGURA / LOGO_ALTURA) * alturaLogo;
  desenharLogo(doc, logo, margem, 5, larguraLogo, alturaLogo);
  const textoX = logo ? margem + larguraLogo + 4 : margem;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...NAVY);
  doc.text(titulo, textoX, 11);
  doc.setDrawColor(...OURO);
  doc.setLineWidth(0.9);
  doc.line(margem, 16, largura - margem, 16);
}

const TITULO_PENDENCIAS = 'Relatório de pendências geral';
const TITULO_OTIMIZA = 'Relatório Otimiza';

function desenharFaixa(doc: jsPDF, margem: number, y: number, largura: number, titulo: string, detalhe: string): number {
  const faixaH = 11;
  doc.setFillColor(...FAIXA);
  doc.rect(margem, y, largura, faixaH, 'F');
  doc.setFillColor(...OURO);
  doc.rect(margem, y, 1.8, faixaH, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...NAVY);
  doc.text(titulo, margem + 5, y + 4.6);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...GRADE);
  doc.text(detalhe, margem + 5, y + 9);
  return y + faixaH + 2;
}

function desenharTotalOtimiza(doc: jsPDF, margem: number, y: number, largura: number, total: number): number {
  const alturaFaixa = 20;
  doc.setFillColor(...NAVY);
  doc.rect(margem, y, largura, alturaFaixa, 'F');
  doc.setFillColor(...OURO);
  doc.rect(margem, y, 2.2, alturaFaixa, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.setTextColor(...BRANCO);
  const numero = String(total);
  doc.text(numero, margem + 8, y + 13);
  const fraseX = margem + 8 + doc.getTextWidth(numero) + 4;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(12);
  doc.text(fraseTotalOtimiza(total), fraseX, y + 12);
  return y + alturaFaixa + 4;
}

function montarPdf(
  dataInicio: string,
  dataFim: string,
  blocos: BlocoPendenciaRelatorio[],
  resumoOtimiza: ResumoOtimizaRelatorio,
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
  let tituloContinuacao = TITULO_PENDENCIAS;
  const temLinhas = blocos.some((bloco) => bloco.linhas.length > 0);
  let y = temLinhas ? desenharCabecalho(doc, logo, dataInicio, dataFim, agora, TITULO_PENDENCIAS) : 0;
  const altura = doc.internal.pageSize.getHeight();
  const largura = doc.internal.pageSize.getWidth();
  const larguraUtil = largura - margem * 2;

  if (temLinhas) for (const bloco of blocos) {
    if (y > altura - 32) {
      doc.addPage();
      desenharContinuacao(doc, logo, tituloContinuacao);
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
      rowPageBreak: 'avoid',
      head: [['NF', 'Fornecedor', 'Por que está parado', 'Otimiza', 'Etapa', 'Responsável', 'Atraso', 'Link']],
      body: bloco.linhas.map((linha) => [
        linha.nf,
        linha.fornecedor,
        linha.motivo,
        linha.otimiza,
        linha.etapa,
        linha.responsavel,
        linha.atraso,
        linha.linkDivergencia ? 'Abrir' : '—',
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
        0: { cellWidth: 22, fontStyle: 'bold', halign: 'center' },
        1: { cellWidth: 38 },
        2: { cellWidth: 52 },
        3: { cellWidth: 36, halign: 'center' },
        4: { cellWidth: 48 },
        5: { cellWidth: 36 },
        6: { cellWidth: 20, halign: 'center' },
        7: { cellWidth: 21, halign: 'center', fontStyle: 'bold' },
      },
      didParseCell: (data) => {
        if (data.section === 'head') {
          data.cell.styles.halign = 'center';
          data.cell.styles.valign = 'middle';
          return;
        }
        if (data.section !== 'body') return;
        const bruto = Array.isArray(data.row.raw) ? data.row.raw.map(String).join('\n') : '';
        if (bruto.includes('não conta')) {
          data.cell.styles.fillColor = [255, 243, 214];
          data.cell.styles.valign = 'top';
        }
        if (data.column.index === 7 && String(data.cell.raw ?? '') === 'Abrir') {
          data.cell.styles.textColor = [29, 78, 216];
          data.cell.styles.fontStyle = 'bold';
          return;
        }
        if (data.column.index !== 6) return;
        const texto = String(data.cell.raw ?? '');
        if (!texto.includes('\n') && (texto.endsWith('dias') || texto === '1 dia')) {
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.textColor = ATRASO;
        }
      },
      didDrawCell: (data) => {
        if (data.section === 'body' && data.column.index === 7) {
          const url = bloco.linhas[data.row.index]?.linkDivergencia;
          if (url) doc.link(data.cell.x, data.cell.y, data.cell.width, data.cell.height, { url });
          return;
        }
        if (data.section !== 'body' || data.column.index < 3 || data.column.index > 6) return;
        const linhas = data.cell.text ?? [];
        const vao = linhas.findIndex((linha) => linha.trim() === '');
        if (vao < 0) return;
        const fator = data.cell.styles.lineHeightFactor ?? 1.15;
        const alturaLinha = (data.cell.styles.fontSize * fator) / doc.internal.scaleFactor;
        const paddingBruto = data.cell.styles.cellPadding;
        const padding = typeof paddingBruto === 'number' ? paddingBruto : paddingBruto.top;
        const yLinha = data.cell.y + padding + alturaLinha * vao + alturaLinha / 2;
        if (yLinha <= data.cell.y + 1 || yLinha >= data.cell.y + data.cell.height - 1) return;
        doc.setDrawColor(...OURO);
        doc.setLineWidth(0.35);
        doc.line(data.cell.x + 1.2, yLinha, data.cell.x + data.cell.width - 1.2, yLinha);
      },
      didDrawPage: () => {
        const pagina = doc.getCurrentPageInfo().pageNumber;
        if (paginasComTopo.has(pagina)) return;
        paginasComTopo.add(pagina);
        desenharContinuacao(doc, logo, tituloContinuacao);
      },
    });
    const fim = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y;
    y = fim + 8;
  }

  if (temLinhas) doc.addPage();
  tituloContinuacao = TITULO_OTIMIZA;
  const primeiraPaginaOtimiza = doc.getCurrentPageInfo().pageNumber;
  paginasComTopo.add(primeiraPaginaOtimiza);
  y = desenharCabecalho(doc, logo, dataInicio, dataFim, agora, TITULO_OTIMIZA);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...GRADE);
  doc.text('Cada solicitação em aberto conta uma vez, mesmo quando aparece em mais de uma nota.', margem, y);
  y += 5;
  y = desenharTotalOtimiza(doc, margem, y, larguraUtil, resumoOtimiza.total);

  const distribuicoes: Array<{ titulo: string; detalhe: string; coluna: string; fatias: FatiaOtimizaRelatorio[] }> = [
    {
      titulo: 'Distribuição por etapa',
      detalhe: 'Onde a solicitação pendente está agora',
      coluna: 'Etapa',
      fatias: resumoOtimiza.porEtapa,
    },
    {
      titulo: 'Distribuição por responsável',
      detalhe: 'Quem está com a solicitação pendente',
      coluna: 'Responsável',
      fatias: resumoOtimiza.porResponsavel,
    },
  ];

  if (y > altura - 48) {
    doc.addPage();
    desenharContinuacao(doc, logo, TITULO_OTIMIZA);
    paginasComTopo.add(doc.getCurrentPageInfo().pageNumber);
    y = 21;
  }
  const intervalo = 8;
  const larguraColuna = (larguraUtil - intervalo) / 2;
  distribuicoes.forEach((distribuicao, indice) => {
    const x = margem + indice * (larguraColuna + intervalo);
    const quantidade = distribuicao.fatias.reduce((soma, fatia) => soma + fatia.quantidade, 0);
    const resumoFaixa = quantidade === 0 ? 'Nenhuma' : quantidade === 1 ? '1 solicitação' : `${quantidade} solicitações`;
    desenharFaixa(doc, x, y, larguraColuna, distribuicao.titulo, `${distribuicao.detalhe} · ${resumoFaixa}`);
  });
  const faixaH = 11;
  y += faixaH + 2;
  const inicioTabelas = y;
  for (const [indice, distribuicao] of distribuicoes.entries()) {
    if (distribuicao.fatias.length === 0) continue;
    const x = margem + indice * (larguraColuna + intervalo);
    autoTable(doc, {
      startY: inicioTabelas,
      margin: { left: x, right: largura - x - larguraColuna, top: 20, bottom: 14 },
      tableWidth: larguraColuna,
      theme: 'grid',
      showFoot: 'lastPage',
      head: [[distribuicao.coluna, 'Quantidade', 'Participação']],
      body: distribuicao.fatias.map((fatia) => [
        fatia.rotulo,
        String(fatia.quantidade),
        textoParticipacao(fatia.quantidade, resumoOtimiza.total),
      ]),
      foot: [['Total', String(resumoOtimiza.total), textoParticipacao(resumoOtimiza.total, resumoOtimiza.total)]],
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
      footStyles: {
        fillColor: FAIXA,
        textColor: NAVY,
        fontStyle: 'bold',
        fontSize: 10,
        lineColor: GRADE,
        lineWidth: 0.28,
      },
      alternateRowStyles: { fillColor: ZEBRADO },
      columnStyles: {
        0: { cellWidth: larguraColuna - 68 },
        1: { cellWidth: 32, halign: 'center', fontStyle: 'bold' },
        2: { cellWidth: 36, halign: 'center' },
      },
      didParseCell: (data) => {
        if (data.section === 'head' || data.section === 'foot') {
          data.cell.styles.halign = data.column.index === 0 ? 'left' : 'center';
          data.cell.styles.valign = 'middle';
        }
      },
      didDrawPage: () => {
        const pagina = doc.getCurrentPageInfo().pageNumber;
        if (paginasComTopo.has(pagina)) return;
        paginasComTopo.add(pagina);
        desenharContinuacao(doc, logo, tituloContinuacao);
      },
    });
  }

  const totalPaginas = doc.getNumberOfPages();
  for (let pagina = 1; pagina <= totalPaginas; pagina += 1) {
    doc.setPage(pagina);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...GRADE);
    const nome =
      pagina >= primeiraPaginaOtimiza ? 'SÓ AÇO · Relatório Otimiza' : 'SÓ AÇO · Relatório de pendências geral';
    doc.text(nome, margem, altura - 6);
    doc.text(`${pagina} / ${totalPaginas}`, largura - margem, altura - 6, { align: 'right' });
  }
  return doc;
}

function urlNoNavegador(url: string): string {
  try {
    return `${window.location.origin}${new URL(url).pathname}`;
  } catch {
    return url;
  }
}

/** Gera o endereço da divergência só para as linhas de análise que entraram no PDF. */
async function preencherLinksDivergencia(
  blocos: BlocoPendenciaRelatorio[],
  origem: LinhaDestinada[],
): Promise<void> {
  const porDocumento = new Map<number, LinhaDestinada>();
  for (const linha of origem) {
    if (linha.idDocumento != null && linha.idDocumento > 0 && !porDocumento.has(linha.idDocumento)) {
      porDocumento.set(linha.idDocumento, linha);
    }
  }
  const ids = new Set<number>();
  for (const bloco of blocos) {
    for (const linha of bloco.linhas) {
      if (linha.idDocumento != null) ids.add(linha.idDocumento);
    }
  }
  const urls = new Map<number, string>();
  await Promise.all(
    [...ids].map(async (id) => {
      const nota = porDocumento.get(id);
      if (!nota) return;
      try {
        const resultado = await criarLinkEvidenciaDoubleCheck({
          idDocumento: id,
          numeroDocumentoFiscal: nota.numeroDocumento,
          numeroNfe: nota.numero,
          dataEntrada: nota.dataEntrada,
          dataEmissao: nota.dataEmissao,
          nomeParceiro: nota.nomeFornecedor,
        });
        if (resultado.url) urls.set(id, urlNoNavegador(resultado.url));
      } catch {
        /* a célula fica com traço e as outras linhas seguem com o link */
      }
    }),
  );
  for (const bloco of blocos) {
    for (const linha of bloco.linhas) {
      linha.linkDivergencia = linha.idDocumento != null ? urls.get(linha.idDocumento) ?? null : null;
    }
  }
}

/** Abre o PDF para impressão. Se o navegador bloquear a janela, baixa o arquivo. */
export async function imprimirPendenciasDestinadas(params: {
  dataInicio: string;
  dataFim: string;
  linhas: LinhaDestinada[];
  /** Valores da coluna “Por que está parado”. Sem a lista, o relatório traz todas. */
  motivos?: string[];
}): Promise<'aberto' | 'baixado' | 'vazio'> {
  const escolhidos = params.motivos ? new Set(params.motivos) : null;
  const blocos = montarBlocosPendenciasGerais(params.linhas).map((bloco) =>
    escolhidos
      ? { ...bloco, linhas: bloco.linhas.filter((linha) => escolhidos.has(chaveMotivoRelatorio(linha.motivo))) }
      : bloco,
  );
  const nfs = new Set(blocos.flatMap((bloco) => bloco.linhas.map((linha) => linha.nf)));
  const linhasResumo = escolhidos ? params.linhas.filter((linha) => nfs.has(linha.numero)) : params.linhas;
  const resumoOtimiza = montarResumoOtimiza(linhasResumo);
  if (blocos.every((bloco) => bloco.linhas.length === 0) && resumoOtimiza.total === 0) return 'vazio';
  await preencherLinksDivergencia(blocos, params.linhas);
  const logo = await imageUrlToDataUrl(LOGO_URL);
  const doc = montarPdf(params.dataInicio, params.dataFim, blocos, resumoOtimiza, logo);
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
