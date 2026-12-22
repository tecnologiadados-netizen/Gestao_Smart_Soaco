/**
 * Lê o arquivo de importação/extrato da Cielo (EDI layout 15, Excel ou CSV)
 * e devolve as linhas com NSU e autorização para o cruzamento.
 */

import XLSX from 'xlsx';

export type CieloLinhaImportada = {
  linha: number;
  nsu: string;
  autorizacao: string;
  parcela: number | null;
  totalParcelas: number | null;
  valorBruto: number | null;
  valorLiquido: number | null;
  valorTotalVenda: number | null;
  taxaPct: number | null;
  valorTaxa: number | null;
  dataVenda: string | null;
  dataPagamento: string | null;
  cartaoFinal: string | null;
  bandeira: string | null;
  tipo: 'C' | 'D' | null;
  estabelecimento: string | null;
};

export type CieloArquivoLido = {
  formato: 'edi15' | 'planilha';
  linhas: CieloLinhaImportada[];
  avisos: string[];
};

function soDigitos(v: unknown): string {
  return String(v ?? '').replace(/\D/g, '');
}

export function normalizarNsu(v: unknown): string {
  const d = soDigitos(v);
  if (!d) return '';
  return d.replace(/^0+/, '') || '0';
}

export function normalizarAutorizacao(v: unknown): string {
  const s = String(v ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
  if (!s) return '';
  const d = s.replace(/^0+/, '');
  return d || '0';
}

function slice1(line: string, ini: number, fim: number): string {
  return line.slice(ini - 1, fim);
}

function money13(raw: string): number | null {
  const d = soDigitos(raw);
  if (!d) return null;
  return Number(d) / 100;
}

function absOuNulo(v: number | null): number | null {
  if (v == null || !Number.isFinite(v)) return null;
  return Math.abs(v);
}

/** Taxa Cielo: 5 dígitos com 2 casas (00250 = 2,50%). */
function pct5(raw: string): number | null {
  const d = soDigitos(raw);
  if (!d) return null;
  return Number(d) / 100;
}

function ymdFromDdmmaaaa(raw: string): string | null {
  const d = soDigitos(raw);
  if (d.length !== 8) return null;
  const dia = d.slice(0, 2);
  const mes = d.slice(2, 4);
  const ano = d.slice(4, 8);
  if (ano === '0000' || mes === '00' || dia === '00') return null;
  return `${ano}-${mes}-${dia}`;
}

function tipoLiquidacao(cod: string): 'C' | 'D' | null {
  if (cod === '001') return 'D';
  if (cod === '002' || cod === '004') return 'C';
  return null;
}

function parseEdi15(texto: string): CieloArquivoLido {
  const linhas: CieloLinhaImportada[] = [];
  const avisos: string[] = [];
  const rows = texto.split(/\r?\n/);
  let n = 0;
  for (const raw of rows) {
    n += 1;
    const line = raw.replace(/\u0000/g, '');
    if (!line.startsWith('E')) continue;
    if (line.length < 181) {
      avisos.push(`Linha ${n}: registro E curto demais para NSU.`);
      continue;
    }
    const tipoLanc = slice1(line, 28, 29).trim();
    // 01 débito, 02 crédito à vista, 03 crédito parcelado. Demais são ajustes/negociação.
    if (tipoLanc && !['01', '02', '03'].includes(tipoLanc)) continue;
    const rejeitada = slice1(line, 164, 164).trim().toUpperCase();
    if (rejeitada === 'S') continue;

    const parcelaRaw = Number(slice1(line, 18, 19));
    const totalRaw = Number(slice1(line, 20, 21));
    const nsu = slice1(line, 176, 181).trim();
    const autorizacao = slice1(line, 22, 27).trim();
    if (!normalizarNsu(nsu) && !normalizarAutorizacao(autorizacao)) continue;

    const dataVenda =
      line.length >= 573 ? ymdFromDdmmaaaa(slice1(line, 566, 573)) : null;
    const dataPagamento =
      line.length >= 637 ? ymdFromDdmmaaaa(slice1(line, 630, 637)) : null;
    const valorBruto = line.length >= 274 ? money13(slice1(line, 262, 274)) : null;
    const valorLiquido = line.length >= 288 ? money13(slice1(line, 276, 288)) : null;
    const valorTotalVenda = line.length >= 260 ? money13(slice1(line, 248, 260)) : null;
    const valorTaxa =
      line.length >= 302
        ? money13(slice1(line, 290, 302))
        : valorBruto != null && valorLiquido != null
          ? Math.round((valorBruto - valorLiquido) * 100) / 100
          : null;

    linhas.push({
      linha: n,
      nsu,
      autorizacao,
      parcela: Number.isFinite(parcelaRaw) && parcelaRaw > 0 ? parcelaRaw : null,
      totalParcelas: Number.isFinite(totalRaw) && totalRaw > 0 ? totalRaw : null,
      valorBruto,
      valorLiquido,
      valorTotalVenda,
      taxaPct: line.length >= 246 ? pct5(slice1(line, 242, 246)) : null,
      valorTaxa,
      dataVenda,
      dataPagamento,
      cartaoFinal: slice1(line, 172, 175).trim() || null,
      bandeira: slice1(line, 12, 14).trim() || null,
      tipo: tipoLiquidacao(slice1(line, 15, 17).trim()),
      estabelecimento: slice1(line, 2, 11).trim() || null,
    });
  }
  if (linhas.length === 0) {
    avisos.push('Nenhum registro E de venda encontrado no arquivo EDI.');
  }
  return { formato: 'edi15', linhas, avisos };
}

function normHeader(v: unknown): string {
  return String(v ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function acharColuna(headers: string[], aliases: string[]): number {
  for (const alias of aliases) {
    const i = headers.findIndex((h) => h === alias);
    if (i >= 0) return i;
  }
  for (const alias of aliases) {
    const i = headers.findIndex((h) => h.includes(alias));
    if (i >= 0) return i;
  }
  return -1;
}

function parseNumeroBr(v: unknown): number | null {
  if (v == null || v === '') return null;
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const s = String(v).trim();
  if (!s) return null;
  const neg = s.startsWith('-') || s.startsWith('(');
  const cleaned = s.replace(/[^\d,.-]/g, '');
  let n: number;
  if (cleaned.includes(',') && cleaned.includes('.')) {
    n = Number(cleaned.replace(/\./g, '').replace(',', '.'));
  } else if (cleaned.includes(',')) {
    n = Number(cleaned.replace(',', '.'));
  } else {
    n = Number(cleaned);
  }
  if (!Number.isFinite(n)) return null;
  return neg ? -Math.abs(n) : n;
}

function parseDataPlanilha(v: unknown): string | null {
  if (v == null || v === '') return null;
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    const y = v.getFullYear();
    const m = String(v.getMonth() + 1).padStart(2, '0');
    const d = String(v.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    const epoch = XLSX.SSF.parse_date_code(v);
    if (!epoch) return null;
    return `${epoch.y}-${String(epoch.m).padStart(2, '0')}-${String(epoch.d).padStart(2, '0')}`;
  }
  const s = String(v).trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const br = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s);
  if (br) return `${br[3]}-${br[2].padStart(2, '0')}-${br[1].padStart(2, '0')}`;
  const d8 = soDigitos(s);
  if (d8.length === 8) {
    // pode ser DDMMAAAA ou AAAAMMDD
    if (Number(d8.slice(0, 4)) > 1900) return `${d8.slice(0, 4)}-${d8.slice(4, 6)}-${d8.slice(6, 8)}`;
    return `${d8.slice(4, 8)}-${d8.slice(2, 4)}-${d8.slice(0, 2)}`;
  }
  return null;
}

function tipoPlanilha(v: unknown): 'C' | 'D' | null {
  const s = normHeader(v);
  if (!s) return null;
  if (s.includes('debit')) return 'D';
  if (s.includes('credit') || s.includes('parcel')) return 'C';
  return null;
}

function parseCsvTexto(texto: string): CieloArquivoLido {
  const linhasTxt = texto.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
  if (linhasTxt.length === 0) {
    return { formato: 'planilha', linhas: [], avisos: ['CSV vazio.'] };
  }
  const sep = (linhasTxt[0]!.match(/;/g) ?? []).length >= (linhasTxt[0]!.match(/,/g) ?? []).length ? ';' : ',';
  const matriz = linhasTxt.map((l) => l.split(sep).map((c) => c.trim().replace(/^"|"$/g, '')));
  const fake = XLSX.utils.aoa_to_sheet(matriz);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, fake, 'csv');
  return parseWorkbook(wb);
}

function parsePlanilha(buf: Buffer): CieloArquivoLido {
  const wb = XLSX.read(buf, { type: 'buffer', cellDates: true, raw: false });
  return parseWorkbook(wb);
}

function parseWorkbook(wb: XLSX.WorkBook): CieloArquivoLido {
  const avisos: string[] = [];
  const linhas: CieloLinhaImportada[] = [];

  for (const nomeAba of wb.SheetNames) {
    const sheet = wb.Sheets[nomeAba];
    if (!sheet) continue;
    const matriz = XLSX.utils.sheet_to_json<(string | number | Date | null)[]>(sheet, {
      header: 1,
      defval: '',
      raw: false,
    });
    let headerIdx = -1;
    let headers: string[] = [];
    for (let i = 0; i < Math.min(matriz.length, 30); i++) {
      const hs = (matriz[i] ?? []).map(normHeader);
      if (hs.some((h) => h.includes('nsu') || h === 'doc' || h.includes('autoriz'))) {
        headerIdx = i;
        headers = hs;
        break;
      }
    }
    if (headerIdx < 0) continue;

    const colNsu = acharColuna(headers, ['nsu doc', 'nsu', 'doc']);
    const colAut = acharColuna(headers, [
      'codigo da autorizacao',
      'codigo de autorizacao',
      'codigo autorizacao',
      'autorizacao',
      'autoriz',
    ]);
    const colParc = acharColuna(headers, ['numero da parcela', 'n parcela', 'parcela']);
    const colTot = acharColuna(headers, [
      'quantidade total de parcelas',
      'total de parcelas',
      'qtd parcelas',
    ]);
    const colBruto = acharColuna(headers, [
      'valor bruto da venda ou parcela',
      'valor bruto',
      'valor da parcela',
      'valor',
    ]);
    const colLiq = acharColuna(headers, ['valor liquido', 'liquido']);
    const colTaxaPct = headers.findIndex(
      (h) =>
        (h === 'taxa' || h.includes('taxa da venda') || h.includes('taxa mdr') || h.includes('percentual')) &&
        !h.includes('valor'),
    );
    const colTaxaValor = acharColuna(headers, [
      'valor da taxa',
      'valor taxa',
      'valor da comissao',
      'comissao',
      'valor descontado',
      'desconto',
    ]);
    const colData = acharColuna(headers, [
      'data da venda',
      'data venda',
      'data do lancamento',
      'data lancamento',
      'data',
    ]);
    const colPag = acharColuna(headers, [
      'data de pagamento',
      'data pagamento',
      'data do pagamento',
      'previsao de pagamento',
      'data de credito',
    ]);
    const colTotalVenda = acharColuna(headers, [
      'valor total da venda',
      'valor da venda',
      'total da venda',
    ]);
    const colCartao = acharColuna(headers, ['numero do cartao', 'cartao', 'final cartao']);
    const colBand = acharColuna(headers, ['bandeira']);
    const colTipo = acharColuna(headers, ['forma de pagamento', 'tipo de lancamento', 'produto', 'tipo']);
    const colEstab = acharColuna(headers, ['estabelecimento', 'ponto de venda', 'pv']);

    if (colNsu < 0 && colAut < 0) {
      avisos.push(`Aba "${nomeAba}": não achei coluna de NSU nem de autorização.`);
      continue;
    }

    for (let r = headerIdx + 1; r < matriz.length; r++) {
      const row = matriz[r] ?? [];
      const nsu = colNsu >= 0 ? String(row[colNsu] ?? '').trim() : '';
      const autorizacao = colAut >= 0 ? String(row[colAut] ?? '').trim() : '';
      if (!normalizarNsu(nsu) && !normalizarAutorizacao(autorizacao)) continue;
      const parcBruto = colParc >= 0 ? String(row[colParc] ?? '') : '';
      const parcN = colParc >= 0 ? parseNumeroBr(row[colParc]) : null;
      const parcDeTexto = /^(\d+)\s*\//.exec(parcBruto.trim());
      const totN = colTot >= 0 ? parseNumeroBr(row[colTot]) : null;
      const totDeTexto = /\/\s*(\d+)/.exec(parcBruto.trim());
      const cartaoRaw = colCartao >= 0 ? soDigitos(row[colCartao]) : '';
      const valorBruto = absOuNulo(colBruto >= 0 ? parseNumeroBr(row[colBruto]) : null);
      const valorLiquido = absOuNulo(colLiq >= 0 ? parseNumeroBr(row[colLiq]) : null);
      const valorTotalVenda = absOuNulo(colTotalVenda >= 0 ? parseNumeroBr(row[colTotalVenda]) : null);
      const taxaPct = absOuNulo(colTaxaPct >= 0 ? parseNumeroBr(row[colTaxaPct]) : null);
      let valorTaxa = absOuNulo(colTaxaValor >= 0 ? parseNumeroBr(row[colTaxaValor]) : null);
      if (valorTaxa == null && valorBruto != null && valorLiquido != null) {
        valorTaxa = Math.round(Math.abs(valorBruto - valorLiquido) * 100) / 100;
      }
      const parcela =
        parcDeTexto ? Number(parcDeTexto[1]) : parcN != null && parcN > 0 ? Math.trunc(parcN) : null;
      const totalParcelas =
        totN != null && totN > 0
          ? Math.trunc(totN)
          : totDeTexto
            ? Number(totDeTexto[1])
            : null;
      linhas.push({
        linha: r + 1,
        nsu,
        autorizacao,
        parcela: parcela != null && parcela > 0 ? parcela : null,
        totalParcelas: totalParcelas != null && totalParcelas > 0 ? totalParcelas : null,
        valorBruto,
        valorLiquido,
        valorTotalVenda,
        taxaPct,
        valorTaxa,
        dataVenda: colData >= 0 ? parseDataPlanilha(row[colData]) : null,
        dataPagamento: colPag >= 0 ? parseDataPlanilha(row[colPag]) : null,
        cartaoFinal: cartaoRaw ? cartaoRaw.slice(-4) : null,
        bandeira: colBand >= 0 ? String(row[colBand] ?? '').trim() || null : null,
        tipo: colTipo >= 0 ? tipoPlanilha(row[colTipo]) : null,
        estabelecimento: colEstab >= 0 ? String(row[colEstab] ?? '').trim() || null : null,
      });
    }
  }

  if (linhas.length === 0) {
    avisos.push('Nenhuma linha com NSU ou autorização foi lida na planilha.');
  }
  return { formato: 'planilha', linhas, avisos };
}

function pareceEdi(texto: string): boolean {
  const linhas = texto.split(/\r?\n/).filter((l) => l.trim());
  if (linhas.length === 0) return false;
  const amostra = linhas.slice(0, 12);
  const temHeaderCielo = amostra.some((l) => l.startsWith('0') && /CIELO/i.test(l));
  const temE = amostra.some((l) => l.startsWith('E') && l.length > 180);
  return temHeaderCielo || temE;
}

export function lerArquivoCielo(buf: Buffer, nomeArquivo: string): CieloArquivoLido {
  const nome = nomeArquivo.toLowerCase();
  const textoUtf = buf.toString('utf8');
  const textoLatin = buf.toString('latin1');
  const texto = textoUtf.includes('\uFFFD') ? textoLatin : textoUtf;

  if (
    nome.endsWith('.txt') ||
    nome.endsWith('.ret') ||
    nome.endsWith('.edi') ||
    pareceEdi(texto)
  ) {
    if (pareceEdi(texto) || nome.endsWith('.ret') || nome.endsWith('.edi')) {
      return parseEdi15(texto);
    }
  }

  if (nome.endsWith('.csv') || nome.endsWith('.txt')) {
    return parseCsvTexto(texto);
  }

  return parsePlanilha(buf);
}
