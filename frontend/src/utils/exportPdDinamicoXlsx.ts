import * as XLSX from 'xlsx';
import {
  PD_DINAMICO_VAZIO,
  campoPdDinamico,
  type CampoPdDinamicoId,
  type PdDinamicoGrupo,
  type PdDinamicoItem,
} from './pdDinamicoPivot';

function fmtData(iso: string): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return '';
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function valorCampo(grupo: PdDinamicoGrupo, id: string): string | number {
  const bruto = grupo.valores[id] ?? '';
  if (!bruto || bruto === PD_DINAMICO_VAZIO) return '';
  if (campoPdDinamico(id)?.tipo === 'data') return fmtData(bruto);
  return bruto;
}

/**
 * Exporta a visão atual. Pedido expandido sai nas sublinhas (código e descrição);
 * a soma dessas linhas é a da grade, sem repetir o total do pai.
 */
export function downloadPdDinamicoXlsx(
  grupos: PdDinamicoGrupo[],
  camposLinha: CampoPdDinamicoId[],
  expandidos: Set<string>,
  sublinhas: Map<string, PdDinamicoItem[]>,
): void {
  const colunas: { id: string; label: string }[] = [
    ...camposLinha.map((id) => ({ id, label: campoPdDinamico(id)?.label ?? id })),
    { id: 'codigo', label: 'Código' },
    { id: 'descricao', label: 'Descrição' },
    { id: 'qtdePendenteReal', label: 'Qtde Pendente Real' },
    { id: 'saldoFaturarReal', label: 'Saldo a Faturar Real' },
  ];

  const body: (string | number)[][] = [];
  for (const grupo of grupos) {
    const sub = expandidos.has(grupo.key) ? sublinhas.get(grupo.key) : undefined;
    if (sub && sub.length > 0) {
      for (const item of sub) {
        body.push(
          colunas.map((col) => {
            if (col.id === 'codigo') return item.codigo;
            if (col.id === 'descricao') return item.descricao;
            if (col.id === 'qtdePendenteReal') return item.qtdePendenteReal;
            if (col.id === 'saldoFaturarReal') return item.saldoFaturarReal;
            return valorCampo(grupo, col.id);
          }),
        );
      }
      continue;
    }
    body.push(
      colunas.map((col) => {
        if (col.id === 'codigo' || col.id === 'descricao') return '';
        if (col.id === 'qtdePendenteReal') return grupo.qtdePendenteReal;
        if (col.id === 'saldoFaturarReal') return grupo.saldoFaturarReal;
        return valorCampo(grupo, col.id);
      }),
    );
  }

  const ws = XLSX.utils.aoa_to_sheet([colunas.map((c) => c.label), ...body]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'PD Dinâmico');
  const hoje = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `pd-dinamico-${hoje}.xlsx`);
}
