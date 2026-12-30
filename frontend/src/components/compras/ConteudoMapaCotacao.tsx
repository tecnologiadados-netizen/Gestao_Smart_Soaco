import { useState, useEffect, useRef, useMemo } from 'react';
import { listarPrecosColeta, listarPrecosCotacaoToda, listarVinculosDerivadosColeta, type ColetaPrecosListItem, type ExtratoAprovacaoColeta, type FornecedorColetaItem, type PrecoCotacaoSalvoItem, type VinculoDerivadoItem } from '../../api/compras';
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';

function getRowValue(row: Record<string, unknown>, keys: string[]): unknown {
  for (const k of keys) {
    if (Object.prototype.hasOwnProperty.call(row, k)) return row[k];
  }
  const lower = keys[0].toLowerCase();
  const found = Object.keys(row).find((key) => key.toLowerCase() === lower);
  return found != null ? row[found] : undefined;
}

export interface ConteudoMapaCotacaoProps {
  coleta: ColetaPrecosListItem;
  onClose?: () => void;
  /** Quando informado, o documento vira o extrato da aprovação no mesmo layout do mapa. */
  extrato?: ExtratoAprovacaoColeta | null;
}

function formatarData(iso: string): string {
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

function formatarDataShort(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

function fmtNum(v: unknown): string {
  if (v == null || v === '') return '—';
  const n = Number(v);
  return Number.isFinite(n) ? n.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 2 }) : '—';
}

function fmtData(v: unknown): string {
  if (v == null || v === '') return '—';
  try {
    const d = typeof v === 'string' ? new Date(v) : new Date(Number(v));
    return isNaN(d.getTime()) ? '—' : d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  } catch {
    return String(v);
  }
}

/** Remove prefixo CNPJ/código (ex: "34.036.601/0005-08 - ") e retorna apenas o nome do fornecedor. */
function apenasNomeFornecedor(nomeOuConcat: string | null | undefined): string {
  if (nomeOuConcat == null || !String(nomeOuConcat).trim()) return nomeOuConcat?.trim() ?? '';
  const s = String(nomeOuConcat).trim();
  const idx = s.indexOf(' - ');
  if (idx !== -1) {
    const antes = s.slice(0, idx).trim();
    const depois = s.slice(idx + 3).trim();
    if (/^[\d.\/\-]+$/.test(antes) && depois) return depois;
  }
  const match = s.match(/^[\d.\/\-]+\s*[-–—]\s*(.+)$/);
  if (match && match[1].trim()) return match[1].trim();
  return s;
}

function formatarDataHora(iso: string | null | undefined): string {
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

export default function ConteudoMapaCotacao({ coleta, onClose, extrato = null }: ConteudoMapaCotacaoProps) {
  const modoExtrato = extrato != null;
  const reportRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [produtos, setProdutos] = useState<Record<string, unknown>[]>([]);
  const [cotacao, setCotacao] = useState<PrecoCotacaoSalvoItem[]>([]);
  const [exportando, setExportando] = useState(false);
  const [pedidosVinculados, setPedidosVinculados] = useState<VinculoDerivadoItem[]>([]);
  const [cotacoesVinculadas, setCotacoesVinculadas] = useState<VinculoDerivadoItem[]>([]);

  /** Fornecedores da coleta; se vazio, deriva da cotação (ids únicos dos preços salvos) para exibir as colunas. */
  const fornecedores: FornecedorColetaItem[] = useMemo(() => {
    const daColeta = coleta.fornecedores ?? [];
    if (daColeta.length > 0) return daColeta;
    const ids = Array.from(new Set(cotacao.map((c) => c.idFornecedor).filter((id) => Number.isFinite(id) && id > 0)));
    ids.sort((a, b) => a - b);
    return ids.map((idPessoa) => ({ idPessoa, nome: `Fornecedor ${idPessoa}` }));
  }, [coleta.fornecedores, cotacao]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErro(null);
    Promise.all([
      listarPrecosColeta(coleta.id),
      listarPrecosCotacaoToda(coleta.id),
    ])
      .then(([resPrecos, resCotacao]) => {
        if (cancelled) return;
        if (resPrecos.error) {
          setErro(resPrecos.error);
          setProdutos([]);
        } else {
          const linhas = resPrecos.data ?? [];
          const retratoProdutos = extrato?.retrato?.produtos ?? [];
          if (retratoProdutos.length === 0) {
            setProdutos(linhas);
          } else {
            const porRegistro = new Map(retratoProdutos.map((p) => [p.registroId, p]));
            setProdutos(
              linhas.map((row) => {
                const registroId = Number(row._registroId ?? 0);
                const item = porRegistro.get(registroId);
                if (!item) return row;
                return {
                  ...row,
                  'Qtde Aprovada': item.qtdeAprovada,
                  'Id Fornecedor Vencedor': item.idFornecedorVencedor,
                  __rejeitado: item.rejeitado,
                  __motivoRejeicao: item.motivoRejeicao ?? '',
                  __reavaliacao: item.reavaliacao === true,
                  __pedidoReavaliacao: item.pedidoReavaliacao ?? '',
                };
              })
            );
          }
        }
        if (resCotacao.error) {
          if (!resPrecos.error) setErro(resCotacao.error);
          setCotacao([]);
        } else {
          setCotacao(resCotacao.data ?? []);
        }
      })
      .catch((e) => {
        if (!cancelled) setErro(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [coleta.id, extrato]);

  // Pedido(s) e cotação(ões) vinculados na finalização (derivados ao vivo do Nomus), para o cabeçalho do mapa/PDF.
  useEffect(() => {
    let cancelled = false;
    listarVinculosDerivadosColeta(coleta.id)
      .then((res) => {
        if (cancelled) return;
        setPedidosVinculados(res.pedidos ?? []);
        setCotacoesVinculadas(res.cotacoes ?? []);
      })
      .catch(() => {
        if (!cancelled) {
          setPedidosVinculados([]);
          setCotacoesVinculadas([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [coleta.id]);

  const nomesPedidos = useMemo(
    () => pedidosVinculados.map((p) => p.nome).filter((n) => n && n.trim()).join(', '),
    [pedidosVinculados]
  );
  const nomesCotacoes = useMemo(
    () => cotacoesVinculadas.map((c) => c.nome).filter((n) => n && n.trim()).join(', '),
    [cotacoesVinculadas]
  );

  const getPrecoFor = (idProduto: number, idFornecedor: number): number | null => {
    const item = cotacao.find(
      (c) => c.idProduto === idProduto && c.idFornecedor === idFornecedor
    );
    return item != null ? item.precoTotal : null;
  };

  const getCotacaoItem = (idProduto: number, idFornecedor: number): PrecoCotacaoSalvoItem | null => {
    return cotacao.find(
      (c) => c.idProduto === idProduto && c.idFornecedor === idFornecedor
    ) ?? null;
  };

  const fmtMoeda = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtPerc = (v: number) => (v === 0 ? '0,00%' : `${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`);

  /** Largura útil A4 paisagem (297mm − 16mm margem ≈ 1061px @ 96dpi). */
  const PDF_CONTENT_WIDTH_PX = 1061;

  /** Pesos relativos das colunas fixas; fornecedores recebem peso 8 cada. */
  const COL_PESOS_FIXOS = [
    4, 11, 4, 9, // código, descrição, und, observações
    // Qtde Emp, CM, Data Solicit., Data Necess., Qtd Solicit., Solicitante,
    // Qtd Aprov, Estoq Atual, Qtde Ultm Comp, Data Ult Entrada, Qtde Antes Ultm Entr,
    // Ultimo Fornecedor, Preço Ant, PC Pend, Pré Compra
    // Datas (dd/mm/aaaa) precisam de peso >= 6 para não cortar o ano com table-fixed.
    4, 3, 6, 6, 4, 5, 4, 4, 4, 7, 4, 6, 4, 3, 3,
  ] as const;
  const COL_PESO_FORNECEDOR = 8;

  const colWidthsPercent = useMemo(() => {
    const pesos = [
      ...COL_PESOS_FIXOS.slice(0, 4),
      ...Array.from({ length: fornecedores.length }, () => COL_PESO_FORNECEDOR),
      ...COL_PESOS_FIXOS.slice(4),
    ];
    const total = pesos.reduce((s, p) => s + p, 0);
    return pesos.map((p) => `${((p / total) * 100).toFixed(3)}%`);
  }, [fornecedores.length]);

  const exportarPDF = async () => {
    const el = reportRef.current;
    if (!el) return;
    setExportando(true);
    const scale = 2;

    const holder = document.createElement('div');
    holder.style.cssText = 'position:fixed;left:0;top:0;z-index:-1;pointer-events:none;opacity:1;background:#ffffff;overflow:visible;';
    const clone = el.cloneNode(true) as HTMLElement;
    clone.style.width = `${PDF_CONTENT_WIDTH_PX}px`;
    clone.style.minWidth = `${PDF_CONTENT_WIDTH_PX}px`;
    clone.style.maxWidth = `${PDF_CONTENT_WIDTH_PX}px`;
    clone.style.boxSizing = 'border-box';
    clone.style.overflow = 'visible';
    clone.style.background = '#ffffff';
    clone.style.color = '#000000';
    clone.querySelectorAll('table').forEach((table) => {
      const t = table as HTMLElement;
      t.style.width = '100%';
      t.style.minWidth = '100%';
      t.style.maxWidth = '100%';
      t.style.tableLayout = 'fixed';
    });
    clone.querySelectorAll('td, th').forEach((cell) => {
      const c = cell as HTMLElement;
      c.style.overflow = 'hidden';
      c.style.verticalAlign = 'top';
    });
    clone.querySelectorAll('.flex').forEach((node) => {
      const n = node as HTMLElement;
      n.style.display = 'block';
      n.style.width = '100%';
    });
    holder.appendChild(clone);
    document.body.appendChild(holder);

    try {
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      });

      const w = PDF_CONTENT_WIDTH_PX;
      const h = Math.ceil(clone.scrollHeight);
      const canvas = await html2canvas(clone, {
        width: w,
        height: h,
        scale,
        useCORS: true,
        logging: false,
        backgroundColor: '#ffffff',
        scrollX: 0,
        scrollY: 0,
        windowWidth: w,
        windowHeight: Math.max(h, 1),
        x: 0,
        y: 0,
        onclone: (_doc, clonedRoot) => {
          clonedRoot.style.width = `${PDF_CONTENT_WIDTH_PX}px`;
          clonedRoot.style.maxWidth = `${PDF_CONTENT_WIDTH_PX}px`;
          clonedRoot.style.overflow = 'visible';
          clonedRoot.style.background = '#ffffff';
        },
      });

      const table = clone.querySelector('table');
      const thead = table?.querySelector('thead');
      const tbodyRows = table?.querySelectorAll('tbody tr');
      let headerBlockPx = 0;
      let theadHeightPx = 0;
      let rowHeightsPx: number[] = [];
      if (table && thead && tbodyRows && tbodyRows.length > 0) {
        const tableEl = table as HTMLElement;
        const theadEl = thead as HTMLElement;
        headerBlockPx = tableEl.offsetTop * scale;
        theadHeightPx = theadEl.offsetHeight * scale;
        rowHeightsPx = Array.from(tbodyRows).map((tr) => (tr as HTMLElement).offsetHeight * scale);
      }

      const pdf = new jsPDF('l', 'mm', 'a4');
      const pdfW = pdf.internal.pageSize.getWidth();
      const pdfH = pdf.internal.pageSize.getHeight();
      const margin = 8;
      const wMm = pdfW - 2 * margin;
      const pageH = pdfH - 2 * margin;
      const imgWMm = wMm;
      const imgHMmTotal = (canvas.height * wMm) / canvas.width;
      const pageHeightPx = (canvas.height * pageH) / imgHMmTotal;
      const hasTableStructure = rowHeightsPx.length > 0;

      if (imgHMmTotal <= pageH) {
        const imgData = canvas.toDataURL('image/jpeg', 0.92);
        pdf.addImage(imgData, 'JPEG', margin, margin, imgWMm, imgHMmTotal);
      } else if (hasTableStructure) {
        const firstPageRowsHeight = pageHeightPx - headerBlockPx - theadHeightPx;
        let rowStart = 0;
        let sumBefore = 0;
        let pageNum = 0;
        while (rowStart < rowHeightsPx.length) {
          let rowEnd = rowStart;
          let rowsH = 0;
          const maxRowsH = pageNum === 0 ? firstPageRowsHeight : pageHeightPx - theadHeightPx;
          while (rowEnd < rowHeightsPx.length && rowsH + rowHeightsPx[rowEnd] <= maxRowsH) {
            rowsH += rowHeightsPx[rowEnd];
            rowEnd++;
          }
          if (rowEnd === rowStart) rowEnd = rowStart + 1;
          const sliceStartPx = pageNum === 0 ? 0 : headerBlockPx + theadHeightPx + sumBefore;
          const sliceHPx = pageNum === 0
            ? headerBlockPx + theadHeightPx + rowsH
            : theadHeightPx + rowsH;
          const sliceCanvas = document.createElement('canvas');
          sliceCanvas.width = canvas.width;
          sliceCanvas.height = Math.round(sliceHPx);
          const ctx = sliceCanvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
            if (pageNum === 0) {
              ctx.drawImage(canvas, 0, 0, canvas.width, sliceHPx, 0, 0, canvas.width, sliceHPx);
            } else {
              ctx.drawImage(canvas, 0, headerBlockPx, canvas.width, theadHeightPx, 0, 0, canvas.width, theadHeightPx);
              ctx.drawImage(canvas, 0, sliceStartPx, canvas.width, rowsH, 0, theadHeightPx, canvas.width, rowsH);
            }
          }
          const sliceImg = sliceCanvas.toDataURL('image/jpeg', 0.92);
          const sliceHMm = Math.min((sliceCanvas.height * wMm) / canvas.width, pageH);
          if (pageNum > 0) pdf.addPage();
          pdf.addImage(sliceImg, 'JPEG', margin, margin, imgWMm, sliceHMm);
          sumBefore += rowsH;
          rowStart = rowEnd;
          pageNum++;
        }
      } else {
        let offsetY = 0;
        let pageNum = 0;
        while (offsetY < canvas.height) {
          if (pageNum > 0) pdf.addPage();
          const sliceH = Math.min(pageHeightPx, canvas.height - offsetY);
          const sliceCanvas = document.createElement('canvas');
          sliceCanvas.width = canvas.width;
          sliceCanvas.height = sliceH;
          const ctx = sliceCanvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
            ctx.drawImage(canvas, 0, offsetY, canvas.width, sliceH, 0, 0, canvas.width, sliceH);
          }
          const sliceImg = sliceCanvas.toDataURL('image/jpeg', 0.92);
          const sliceHMm = (sliceH * wMm) / canvas.width;
          pdf.addImage(sliceImg, 'JPEG', margin, margin, imgWMm, sliceHMm);
          offsetY += sliceH;
          pageNum++;
        }
      }

      const totalPages = pdf.getNumberOfPages();
      const horarioImpressao = new Date().toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      pdf.setFontSize(9);
      pdf.setTextColor(80, 80, 80);
      for (let p = 1; p <= totalPages; p++) {
        pdf.setPage(p);
        pdf.text(horarioImpressao, pdfW - margin, margin + 4, { align: 'right' });
        pdf.text(`${p} / ${totalPages}`, pdfW - margin, pdfH - margin - 2, { align: 'right' });
      }

      pdf.save(`${modoExtrato ? 'Aprovacao' : 'Mapa-Cotacao'}-Coleta-${coleta.id}-${formatarDataShort(coleta.dataCriacao).replace(/\//g, '-')}.pdf`);
    } catch (e) {
      console.error(e);
    } finally {
      holder.remove();
      setExportando(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12 text-slate-500 dark:text-slate-400">
        <span className="animate-pulse">Carregando mapa de cotação...</span>
      </div>
    );
  }

  if (erro) {
    return (
      <div className="rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 p-4 text-red-700 dark:text-red-300 text-sm">
        {erro}
      </div>
    );
  }

  const statusColeta = coleta.status ?? '';
  const podeImprimirExportar = statusColeta !== 'Em cotação';

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-end gap-2 pb-3 shrink-0">
        <button
          type="button"
          onClick={exportarPDF}
          disabled={exportando || !podeImprimirExportar}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary-600 hover:bg-primary-700 text-white text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
          title={!podeImprimirExportar ? 'Exportar/imprimir disponível quando a coleta não estiver mais em cotação' : undefined}
        >
          {exportando ? 'Gerando PDF…' : 'Exportar PDF'}
        </button>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-700"
          >
            Fechar
          </button>
        )}
      </div>
      <div className="flex-1 min-h-0 overflow-auto min-w-0 w-full">
        <div
          ref={reportRef}
          className="mapa-cotacao-pdf bg-white text-black rounded-lg border border-slate-200 print:border-0 print:shadow-none [color:black]"
          style={{ fontSize: '10px', padding: '6px', width: '100%', minWidth: '100%', maxWidth: '100%', color: 'black', boxSizing: 'border-box' }}
        >
          {/* Cabeçalho em grade: usa a largura da folha e deixa a letra legível. */}
          <table className="w-full border-collapse border border-slate-300 mb-2 text-black" style={{ fontSize: '11px', color: 'black', tableLayout: 'fixed' }}>
            <tbody>
              <tr>
                <td className="border border-slate-300 px-1.5 py-1 align-top font-semibold">Sistema de Qualidade - Só Aço</td>
                <td className="border border-slate-300 px-1.5 py-1 align-top">Usuário Criação: {(coleta.usuarioCriacao ?? '—').toUpperCase()}</td>
                <td className={`border border-slate-300 px-1.5 py-1 align-top ${modoExtrato ? 'bg-emerald-50 font-semibold' : ''}`}>
                  {modoExtrato ? 'Documento: Aprovação' : 'Coleta: Itens Selecionados - Só Aço'}
                </td>
                {modoExtrato && extrato && (
                  <td className="border border-slate-300 px-1.5 py-1 align-top">
                    Enviado por: {(extrato.enviadoPorLogin ?? '—').toUpperCase()} em {formatarDataHora(extrato.enviadoEm)}
                  </td>
                )}
              </tr>
              <tr>
                <td className="border border-slate-300 px-1.5 py-1 align-top">01.001.004 - Coleta de Preços</td>
                <td className="border border-slate-300 px-1.5 py-1 align-top">Data Coleta: {formatarData(coleta.dataCriacao)}</td>
                <td className={`border border-slate-300 px-1.5 py-1 align-top ${modoExtrato ? 'bg-emerald-50' : ''}`}>
                  {modoExtrato && extrato
                    ? `Aprovado por: ${(extrato.aprovadorNome ?? coleta.usuarioAprovacao ?? '—').toUpperCase()}`
                    : `Nº Pedido de Compra: ${nomesPedidos || '—'}`}
                </td>
                {modoExtrato && extrato && (
                  <td className="border border-slate-300 px-1.5 py-1 align-top">IP de origem: {extrato.ipDecisao || '—'}</td>
                )}
              </tr>
              <tr>
                <td className="border border-slate-300 px-1.5 py-1 align-top">Nº Coleta: {coleta.id}</td>
                <td className="border border-slate-300 px-1.5 py-1 align-top">Nº Pedido de Compra: {nomesPedidos || '—'}</td>
                <td className={`border border-slate-300 px-1.5 py-1 align-top ${modoExtrato ? 'bg-emerald-50' : ''}`}>
                  {modoExtrato && extrato
                    ? `Login: ${(extrato.loginDecisao ?? extrato.aprovadorLogin ?? '—').toUpperCase()}`
                    : `Nº Cotação: ${nomesCotacoes || '—'}`}
                </td>
                {modoExtrato && extrato && (
                  <td className="border border-slate-300 px-1.5 py-1 align-top">
                    Máquina / aparelho: {[extrato.hostnameDecisao, extrato.origemDecisao].filter(Boolean).join(' · ') || '—'}
                  </td>
                )}
              </tr>
              <tr>
                <td className="border border-slate-300 px-1.5 py-1 align-top">Data: {formatarDataShort(coleta.dataCriacao)}</td>
                <td className="border border-slate-300 px-1.5 py-1 align-top">Nº Cotação: {nomesCotacoes || '—'}</td>
                <td className={`border border-slate-300 px-1.5 py-1 align-top ${modoExtrato ? 'bg-emerald-50' : ''}`}>
                  {modoExtrato && extrato
                    ? `Data e horário: ${formatarDataHora(extrato.decididoEm ?? extrato.enviadoEm)}`
                    : 'Mapa de cotação'}
                </td>
                {modoExtrato && extrato && (
                  <td className="border border-slate-300 px-1.5 py-1 align-top">Itens em verde = fornecedor vencedor</td>
                )}
              </tr>
              {modoExtrato && extrato && (
                <tr>
                  <td className="border border-slate-300 px-1.5 py-1 align-top" colSpan={2}>Coleta: Itens Selecionados - Só Aço</td>
                  <td className="border border-slate-300 px-1.5 py-1 align-top bg-emerald-50 font-semibold">
                    Resultado: {extrato.decisao ?? coleta.status ?? '—'}
                  </td>
                  <td className="border border-slate-300 px-1.5 py-1 align-top">Os demais fornecedores ficam sem preço neste documento.</td>
                </tr>
              )}
            </tbody>
          </table>

          <table className="w-full border-collapse border border-slate-300 table-fixed" style={{ fontSize: 'inherit', writingMode: 'horizontal-tb', width: '100%', minWidth: '100%', tableLayout: 'fixed' }}>
            <colgroup>
              {colWidthsPercent.map((width, i) => (
                <col key={i} style={{ width }} />
              ))}
            </colgroup>
            <thead>
              <tr className="bg-primary-600 text-white">
                <th className="border border-slate-300 px-0.5 py-0.5 text-center font-semibold align-middle" style={{ fontSize: '0.95em' }}>Código</th>
                <th className="border border-slate-300 px-0.5 py-0.5 text-center font-semibold align-middle" style={{ wordBreak: 'break-word', fontSize: '0.95em' }}>Descrição</th>
                <th className="border border-slate-300 px-0.5 py-0.5 text-center font-semibold align-middle" style={{ fontSize: '0.95em' }}>Und Medida</th>
                <th className="border border-slate-300 px-0.5 py-0.5 text-center font-semibold align-middle" style={{ wordBreak: 'break-word', fontSize: '0.95em' }}>Observações</th>
                {fornecedores.map((f) => (
                  <th key={f.idPessoa} className="border border-slate-300 px-0.5 py-0.5 text-center font-semibold align-middle bg-slate-300 text-black" style={{ wordBreak: 'break-word', fontSize: '0.9em', color: 'black' }} title={apenasNomeFornecedor(f.nome) || undefined}>
                    {apenasNomeFornecedor(f.nome) || `F${f.idPessoa}`}
                  </th>
                ))}
                <th className="border border-slate-300 px-0.5 py-0.5 text-center font-semibold align-middle" style={{ fontSize: '0.95em' }}>Qtde Emp</th>
                <th className="border border-slate-300 px-0.5 py-0.5 text-center font-semibold align-middle" style={{ fontSize: '0.95em' }}>CM</th>
                <th className="border border-slate-300 px-0.5 py-0.5 text-center font-semibold align-middle" style={{ fontSize: '0.95em' }}>Data Solicit.</th>
                <th className="border border-slate-300 px-0.5 py-0.5 text-center font-semibold align-middle" style={{ fontSize: '0.95em' }}>Data Necess.</th>
                <th className="border border-slate-300 px-0.5 py-0.5 text-center font-semibold align-middle" style={{ fontSize: '0.95em' }}>Qtd Solicit.</th>
                <th className="border border-slate-300 px-0.5 py-0.5 text-center font-semibold align-middle" style={{ wordBreak: 'break-word', fontSize: '0.9em' }}>Solicitante da SC</th>
                <th className="border border-slate-300 px-0.5 py-0.5 text-center font-semibold align-middle bg-amber-200 text-black" style={{ fontSize: '0.95em', color: 'black' }}>Qtd Aprov</th>
                <th className="border border-slate-300 px-0.5 py-0.5 text-center font-semibold align-middle" style={{ fontSize: '0.95em' }}>Estoq Atual</th>
                <th className="border border-slate-300 px-0.5 py-0.5 text-center font-semibold align-middle" style={{ fontSize: '0.95em' }}>Qtde Ultm Comp</th>
                <th className="border border-slate-300 px-0.5 py-0.5 text-center font-semibold align-middle" style={{ fontSize: '0.95em' }}>Data Ult Entrada</th>
                <th className="border border-slate-300 px-0.5 py-0.5 text-center font-semibold align-middle" style={{ fontSize: '0.95em' }}>Qtde Antes Ultm Entr</th>
                <th className="border border-slate-300 px-0.5 py-0.5 text-center font-semibold align-middle" style={{ wordBreak: 'break-word', fontSize: '0.9em' }}>Ultimo Fornecedor</th>
                <th className="border border-slate-300 px-0.5 py-0.5 text-center font-semibold align-middle" style={{ fontSize: '0.95em' }}>Preço Ant</th>
                <th className="border border-slate-300 px-0.5 py-0.5 text-center font-semibold align-middle" style={{ fontSize: '0.95em' }}>PC Pend</th>
                <th className="border border-slate-300 px-0.5 py-0.5 text-center font-semibold align-middle" style={{ fontSize: '0.95em' }}>Pré Compra</th>
              </tr>
            </thead>
            <tbody>
              {produtos.length === 0 && (
                <tr>
                  <td colSpan={19 + fornecedores.length} className="border border-slate-300 px-0.5 py-2 text-center text-black">
                    Nenhum produto na coleta ou nenhum preço cadastrado.
                  </td>
                </tr>
              )}
              {produtos.map((row, idx) => {
                const idProduto = Number(getRowValue(row, ['Id Produto', 'id produto', 'idProduto']) ?? 0);
                const codigo = String(getRowValue(row, ['Codigo do Produto', 'codigo do produto']) ?? '');
                const descricao = String(getRowValue(row, ['Descricao do Produto', 'descricao do produto']) ?? '');
                const observacoesSc = String(getRowValue(row, ['Observacoes SC', 'observacoes sc']) ?? '');
                const motivoRejeicao = String(row.__motivoRejeicao ?? '').trim();
                const pedidoReavaliacao = String(row.__pedidoReavaliacao ?? '').trim();
                const observacoes = [
                  observacoesSc.trim(),
                  row.__rejeitado === true ? `Rejeitado${motivoRejeicao ? `: ${motivoRejeicao}` : ''}` : '',
                  row.__reavaliacao === true ? `Reavaliar${pedidoReavaliacao ? `: ${pedidoReavaliacao}` : ''}` : '',
                ].filter(Boolean).join(' | ');
                const qtdeEmp = getRowValue(row, ['Qtde Empenhada', 'qtde empenhada']);
                const cm = getRowValue(row, ['Consumo Medio', 'consumo medio']);
                const qtdAprov = getRowValue(row, ['Qtde Aprovada', 'qtde aprovada', 'Qtd Confirmada', 'qtd confirmada']);
                const estoqAtual = getRowValue(row, ['Saldo Estoque', 'Saldo de Estoque', 'saldo estoque']);
                const dataUltEntrada = getRowValue(row, ['Ultima Entrada', 'ultima entrada']);
                const precoAnt = getRowValue(row, ['Custo Unitario Compra', 'custo unitario compra']);
                /** Coluna do SQL Nomus `As 'PC'` (itempedidocompra status 3,2,4); não usar PC_Aguardando Liberacao. */
                const pcPend = getRowValue(row, ['PC', 'pc']);
                /** SQL Nomus: `coalesce(agpag.quantidade,0) as 'Pré Compra'` (legado: 'Ag Pag') */
                const agPag = getRowValue(row, ['Pré Compra', 'pré compra', 'Ag Pag', 'ag pag']);
                const qtdSolicit = getRowValue(row, ['Qtd Liberada', 'qtd liberada']);
                const solicitanteSc = String(getRowValue(row, ['Usuario', 'usuario']) ?? '').trim();
                const dataNecess = getRowValue(row, ['Data Necessidade', 'data necessidade']);
                const ultimoFornecedor = String(getRowValue(row, ['Ultimo Fornecedor', 'ultimo fornecedor']) ?? '—');
                const qtdeUltComp = getRowValue(row, ['Qtde Ult Compra', 'qtde ult compra']);
                const qtdeAntesUltEntr = getRowValue(row, ['Saldo em Estoque Antes UE', 'saldo em estoque antes ue']);
                const dataSolicit = getRowValue(row, ['Data Solicitacao', 'Data Solicitacao', 'data solicitacao']);
                const undMedida = String(getRowValue(row, ['Unidade de Medida', 'unidade de medida']) ?? '');
                const precoAntStr = precoAnt != null && Number(precoAnt) > 0
                  ? `R$ ${Number(precoAnt).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                  : '—';
                return (
                  <tr key={idProduto || idx} className="hover:bg-slate-50 text-black">
                    <td className="border border-slate-300 px-0.5 py-0.5 whitespace-nowrap align-top text-black" style={{ fontSize: '0.95em' }}>{codigo}</td>
                    <td className="border border-slate-300 px-0.5 py-0.5 align-top break-words text-black" style={{ wordBreak: 'break-word', fontSize: '0.95em' }}>{descricao || '—'}</td>
                    <td className="border border-slate-300 px-0.5 py-0.5 text-center whitespace-nowrap align-top text-black" style={{ fontSize: '0.95em' }}>{undMedida || '—'}</td>
                    <td className="border border-slate-300 px-0.5 py-0.5 align-top break-words text-black" style={{ wordBreak: 'break-word', fontSize: '0.95em' }}>{observacoes.trim() || '—'}</td>
                    {fornecedores.map((f) => {
                      const item = getCotacaoItem(idProduto, f.idPessoa);
                      const idVencedor = Number(getRowValue(row, ['Id Fornecedor Vencedor', 'id fornecedor vencedor']) ?? 0);
                      const ehVencedor = Number.isFinite(idVencedor) && idVencedor > 0 && f.idPessoa === idVencedor;
                      const comentario = String(item?.comentario ?? '').trim();
                      const mostrarSoVencedor = modoExtrato && Number.isFinite(idVencedor) && idVencedor > 0;
                      if (mostrarSoVencedor && !ehVencedor) {
                        return (
                          <td key={f.idPessoa} className="border border-slate-300 px-0.5 py-0.5 text-center align-top text-slate-400" style={{ fontSize: '0.85em' }}>
                            —
                          </td>
                        );
                      }
                      return (
                        <td
                          key={f.idPessoa}
                          className={`border border-slate-300 px-0.5 py-0.5 text-center align-top overflow-hidden text-black ${ehVencedor && modoExtrato ? 'bg-emerald-100' : ''}`}
                          style={{ fontSize: '0.9em', color: 'black', border: ehVencedor && modoExtrato ? '2px solid #047857' : undefined }}
                        >
                          {item != null ? (
                            <div className="leading-tight text-center text-black" style={{ wordBreak: 'break-word', color: 'black' }}>
                              {ehVencedor && modoExtrato && (
                                <div className="font-bold text-emerald-800" style={{ fontSize: '0.85em' }}>VENCEDOR</div>
                              )}
                              <div className="font-medium">Preço NF: R$ {fmtMoeda(item.precoNF)}</div>
                              <div>IPI: {fmtPerc(item.percIPI)} | ICMS: {fmtPerc(item.percICMS)}</div>
                              <div className="font-medium">Total: R$ {fmtMoeda(item.precoTotal)}</div>
                              {comentario !== '' && (
                                <div className="mt-0.5 text-left bg-amber-50 px-0.5" style={{ fontSize: '0.85em' }}>{comentario}</div>
                              )}
                            </div>
                          ) : (
                            '—'
                          )}
                        </td>
                      );
                    })}
                    <td className="border border-slate-300 px-0.5 py-0.5 text-center whitespace-nowrap align-top text-black" style={{ fontSize: '0.95em' }}>{fmtNum(qtdeEmp)}</td>
                    <td className="border border-slate-300 px-0.5 py-0.5 text-center whitespace-nowrap align-top text-black" style={{ fontSize: '0.95em' }}>{fmtNum(cm)}</td>
                    <td className="border border-slate-300 px-0.5 py-0.5 text-center whitespace-nowrap align-top text-black" style={{ fontSize: '0.95em' }}>{fmtData(dataSolicit)}</td>
                    <td className="border border-slate-300 px-0.5 py-0.5 text-center whitespace-nowrap align-top text-black" style={{ fontSize: '0.95em' }}>{fmtData(dataNecess)}</td>
                    <td className="border border-slate-300 px-0.5 py-0.5 text-center whitespace-nowrap align-top text-black" style={{ fontSize: '0.95em' }}>{fmtNum(qtdSolicit)}</td>
                    <td className="border border-slate-300 px-0.5 py-0.5 text-center align-top break-words text-black" style={{ wordBreak: 'break-word', fontSize: '0.9em' }}>{solicitanteSc || '—'}</td>
                    <td className="border border-slate-300 px-0.5 py-0.5 text-center whitespace-nowrap align-top bg-amber-200 text-black" style={{ fontSize: '0.95em', color: 'black' }}>{fmtNum(qtdAprov)}</td>
                    <td className="border border-slate-300 px-0.5 py-0.5 text-center whitespace-nowrap align-top text-black" style={{ fontSize: '0.95em' }}>{fmtNum(estoqAtual)}</td>
                    <td className="border border-slate-300 px-0.5 py-0.5 text-center whitespace-nowrap align-top text-black" style={{ fontSize: '0.95em' }}>{fmtNum(qtdeUltComp)}</td>
                    <td className="border border-slate-300 px-0.5 py-0.5 text-center whitespace-nowrap align-top text-black" style={{ fontSize: '0.95em' }}>{fmtData(dataUltEntrada)}</td>
                    <td className="border border-slate-300 px-0.5 py-0.5 text-center whitespace-nowrap align-top text-black" style={{ fontSize: '0.95em' }}>{fmtNum(qtdeAntesUltEntr)}</td>
                    <td className="border border-slate-300 px-0.5 py-0.5 text-left align-top break-words text-black" style={{ wordBreak: 'break-word', fontSize: '0.9em' }}>{apenasNomeFornecedor(ultimoFornecedor) || '—'}</td>
                    <td className="border border-slate-300 px-0.5 py-0.5 text-right whitespace-nowrap align-top text-black" style={{ fontSize: '0.95em' }}>{precoAntStr}</td>
                    <td className="border border-slate-300 px-0.5 py-0.5 text-center whitespace-nowrap align-top text-black" style={{ fontSize: '0.95em' }}>{fmtNum(pcPend)}</td>
                    <td className="border border-slate-300 px-0.5 py-0.5 text-center whitespace-nowrap align-top text-black" style={{ fontSize: '0.95em' }}>{fmtNum(agPag)}</td>
                  </tr>
                );
              })}
              {fornecedores.length > 0 && produtos.length > 0 && (
                <tr className="bg-primary-50 dark:bg-slate-700/50 text-black [color:black]">
                  <td colSpan={4} className="border border-slate-300 px-0.5 py-0.5 align-middle text-center font-medium text-black" style={{ fontSize: '0.85em', color: 'black' }}>
                    Condições por fornecedor
                  </td>
                  {fornecedores.map((f) => (
                    <td key={f.idPessoa} className="border border-slate-300 px-0.5 py-0.5 align-top overflow-hidden text-black" style={{ fontSize: '0.85em', wordBreak: 'break-word', color: 'black' }}>
                      <div className="space-y-0.5">
                        <div>Pag.: {f.condicaoPagamento ?? 'A VISTA'}</div>
                        <div>Forma: {f.formaPagamento ?? '—'}</div>
                        <div>Entrega: {formatarDataShort(coleta.dataCriacao)}</div>
                        <div>Frete: {f.valorFrete ? `${f.valorFrete}${f.valorFreteTipo === '%' ? '%' : ' R$'}` : 'CIF'}</div>
                        <div>Mín. pedido: {f.pedidoMinimo ?? '1'}</div>
                      </div>
                    </td>
                  ))}
                  <td colSpan={16} className="border border-slate-300 px-0.5 py-0.5" />
                </tr>
              )}
            </tbody>
          </table>

          {/* Observações da coleta (abaixo das grades e da coluna Observações) */}
          {(() => {
            const obs = (modoExtrato ? (extrato?.observacoes ?? coleta.observacoes) : coleta.observacoes);
            return obs != null && String(obs).trim() !== '' ? (
            <div className="mt-3 pt-3 border-t border-slate-300 text-black" style={{ fontSize: '11px', color: 'black' }}>
              <strong>Observações da coleta:</strong>
              <p className="mt-1 whitespace-pre-wrap break-words" style={{ maxWidth: '100%' }}>{String(obs).trim()}</p>
            </div>
            ) : null;
          })()}

        </div>
      </div>
    </div>
  );
}
