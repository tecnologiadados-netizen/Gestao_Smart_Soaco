import { describe, expect, it } from 'vitest';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

describe('PDF da aprovação da coleta', () => {
  it('gera um PDF paisagem com cabeçalho em grade', () => {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    autoTable(doc, {
      body: [
        ['Sistema de Qualidade - Só Aço', 'Documento: Aprovação'],
        ['Nº Coleta: 1500', 'Aprovado por: MARQUES FILHO'],
      ],
    });
    const bytes = Buffer.from(doc.output('arraybuffer'));
    expect(bytes.subarray(0, 4).toString()).toBe('%PDF');
    expect(doc.internal.pageSize.getWidth()).toBeGreaterThan(doc.internal.pageSize.getHeight());
  });
});
