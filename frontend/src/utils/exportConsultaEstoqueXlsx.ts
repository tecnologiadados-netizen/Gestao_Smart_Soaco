import { Workbook } from 'exceljs';
import type { ConsultaEstoqueLinha } from '../api/consultaEstoque';
import { compareRowsBySortLevels } from '../hooks/useGradeFiltrosExcel';
import {
  isConsultaEstoqueColNumeric,
  SORT_DEFAULT_CONSULTA_ESTOQUE,
} from './consultaEstoqueGradeSort';

/** Mesmas colunas e a mesma ordem da grade de Consulta de Estoque. */
const COLUNAS = [
  { key: 'codigo', label: 'Código', largura: 18 },
  { key: 'descricao', label: 'Descrição', largura: 46 },
  { key: 'und', label: 'Und', largura: 10 },
  { key: 'empenho', label: 'Empenho', largura: 14 },
  { key: 'saldo', label: 'Estoque atual', largura: 16 },
  { key: 'solicitacao', label: 'Solicitação', largura: 14 },
  { key: 'cotacao', label: 'Pré Compra', largura: 14 },
  { key: 'pedidoCompra', label: 'Pedido compra', largura: 16 },
  { key: 'preEntrada', label: 'Pré Entrada', largura: 14 },
  { key: 'saldoProjetado', label: 'Saldo projetado', largura: 18 },
] as const;

function colLetterExcel(colIdx0: number): string {
  let n = colIdx0;
  let s = '';
  do {
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return s;
}

/** Até 2 casas, como a grade (`fmtQtde`). */
function qtdeExcel(n: number): number | null {
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100) / 100;
}

/**
 * `#,##0.##` no Excel em pt-BR desenha a vírgula decimal mesmo quando não há casa
 * (0 vira "0,"). Inteiro usa só milhar; 1 casa e 2 casas ficam explícitas.
 */
function formatoQtde(n: number): string {
  const cents = Math.round(Math.abs(n) * 100) % 100;
  if (cents === 0) return '#,##0';
  if (cents % 10 === 0) return '#,##0.0';
  return '#,##0.00';
}

function valorOrdenacao(row: ConsultaEstoqueLinha, colId: string): string | number {
  if (isConsultaEstoqueColNumeric(colId)) {
    const v = row[colId as keyof ConsultaEstoqueLinha];
    return typeof v === 'number' && Number.isFinite(v) ? v : Number.NaN;
  }
  if (colId === 'und') return row.unidadeMedida || '';
  if (colId === 'codigo') return row.codigo;
  if (colId === 'descricao') return row.descricao;
  return '';
}

function celula(row: ConsultaEstoqueLinha, key: (typeof COLUNAS)[number]['key']): string | number | null {
  if (key === 'codigo') return row.codigo;
  if (key === 'descricao') return row.descricao;
  if (key === 'und') return String(row.unidadeMedida ?? '').trim() || null;
  return qtdeExcel(row[key]);
}

/**
 * Baixa a grade em Tabela do Excel.
 * Sem `manterOrdem`, ordena pela descrição (mesmo padrão de um Filtrar novo).
 * Com `manterOrdem`, preserva a ordem recebida (a grade já carregada).
 */
export async function baixarConsultaEstoqueXlsx(
  linhas: ConsultaEstoqueLinha[],
  opts?: { manterOrdem?: boolean }
): Promise<void> {
  const ordenadas = opts?.manterOrdem
    ? linhas
    : [...linhas].sort((a, b) =>
        compareRowsBySortLevels(a, b, SORT_DEFAULT_CONSULTA_ESTOQUE, valorOrdenacao)
      );
  const headers = COLUNAS.map((c) => c.label);
  const tableRows = ordenadas.map((row) => COLUNAS.map((c) => celula(row, c.key)));

  const wb = new Workbook();
  const ws = wb.addWorksheet('Consulta de Estoque', { views: [{ state: 'frozen', ySplit: 1 }] });

  if (tableRows.length > 0) {
    const lastRow = tableRows.length + 1;
    const ref = `A1:${colLetterExcel(headers.length - 1)}${lastRow}`;
    ws.addTable({
      name: 'ConsultaEstoque',
      ref,
      headerRow: true,
      style: { theme: 'TableStyleMedium2', showRowStripes: true },
      columns: headers.map((name) => ({ name, filterButton: true })),
      rows: tableRows,
    });
    for (let c = 0; c < COLUNAS.length; c++) {
      const col = COLUNAS[c]!;
      ws.getColumn(c + 1).width = col.largura;
      if (!isConsultaEstoqueColNumeric(col.key)) continue;
      for (let r = 2; r <= lastRow; r++) {
        const valor = tableRows[r - 2]?.[c];
        if (typeof valor !== 'number') continue;
        ws.getCell(r, c + 1).numFmt = formatoQtde(valor);
      }
    }
  } else {
    ws.addRow(headers);
    ws.getRow(1).font = { bold: true };
    COLUNAS.forEach((col, i) => {
      ws.getColumn(i + 1).width = col.largura;
    });
  }

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const ts = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
  a.download = `consulta-estoque-${ts}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}
