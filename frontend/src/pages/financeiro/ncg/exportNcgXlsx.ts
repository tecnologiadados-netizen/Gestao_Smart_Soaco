import ExcelJS from 'exceljs';
import type { NcgPayload } from '../../../api/ncg';
import { autosize, MONEY_FMT, styleHeader } from '../exportFinanceiroXlsxShared';

export async function exportNcgXlsx(payload: NcgPayload): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Gestor Pedidos';
  wb.created = new Date();

  const resumo = wb.addWorksheet('Resumo');
  resumo.addRow(['Indicador', 'Valor', 'Nota']);
  for (const c of payload.cards) {
    resumo.addRow([c.label, c.valor, c.nota ?? '']);
  }
  resumo.addRow(['ACO', payload.aco.total, 'Ativo cíclico operacional']);
  resumo.addRow(['PCO', payload.pco.total, 'Passivo cíclico operacional']);
  resumo.addRow(['NCG', payload.ncg, 'ACO − PCO']);
  resumo.addRow(['Passivo errático', payload.passivoErratico.total, '']);
  resumo.addRow(['Serviço da dívida', payload.servicoDivida.total, '']);
  resumo.addRow(['Saldo de caixa', payload.saldoCaixa, '']);
  resumo.addRow(['Necessidade total', payload.necessidadeTotal.total, payload.necessidadeTotal.formula]);
  styleHeader(resumo, 3);
  resumo.getColumn(2).numFmt = MONEY_FMT;
  autosize(resumo, 3);

  const aco = wb.addWorksheet('ACO');
  aco.addRow(['Chave', 'Item', 'Valor', 'Nota']);
  for (const i of payload.aco.itens) aco.addRow([i.chave, i.label, i.valor, i.nota ?? '']);
  styleHeader(aco, 4);
  aco.getColumn(3).numFmt = MONEY_FMT;
  autosize(aco, 4);

  const pco = wb.addWorksheet('PCO');
  pco.addRow(['Chave', 'Item', 'Valor', 'Nota']);
  for (const i of payload.pco.itens) pco.addRow([i.chave, i.label, i.valor, i.nota ?? '']);
  styleHeader(pco, 4);
  pco.getColumn(3).numFmt = MONEY_FMT;
  autosize(pco, 4);

  const est = wb.addWorksheet('Estoque');
  est.addRow(['Origem', 'ID', 'Setor/Filial', 'SKUs', 'Qtde', 'Valor']);
  for (const s of payload.estoquePorSetor) {
    est.addRow([s.origem, s.idSetor, s.nome, s.itens, s.qtde, s.valor]);
  }
  styleHeader(est, 6);
  est.getColumn(6).numFmt = MONEY_FMT;
  autosize(est, 6);

  const nome = `NCG_${payload.unidade}_${payload.aba}_${payload.hoje}.xlsx`;
  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  a.click();
  URL.revokeObjectURL(url);
}
