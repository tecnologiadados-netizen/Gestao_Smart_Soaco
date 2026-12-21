/**
 * Gerador HTML térmico 80mm para impressão no balcão do PDV:
 * - DANFE NFC-e (padrão oficial SEFAZ — 7 divisões + QR Code)
 * - Cupom Não Fiscal (sem valor fiscal)
 */
import { urlQrCode } from './fiscal/sefaz.js';

export type CupomEmitente = {
  nome: string;
  fantasia?: string;
  cnpj?: string;
  ie?: string;
  logradouro?: string;
  numero?: string;
  bairro?: string;
  municipio?: string;
  uf?: string;
  cep?: string;
};

export type CupomItem = {
  codigo: string;
  descricao: string;
  quantidade: number;
  valorUnitario: number;
  descontoPercentual: number;
  unidade?: string;
};

export type CupomPagamento = {
  nomeForma: string;
  valor: number;
};

export type CupomVendaInput = {
  id: number;
  idPedidoNomus: number | null;
  idDocumentoNomus: number | null;
  fiscalTipo: string;
  statusFiscal: string;
  motivoFiscal: string;
  chave: string;
  protocolo: string;
  xmlNota: string;
  qrCode: string;
  total: number;
  troco: number;
  clienteNome: string;
  observacao: string;
  operador: string;
  emitidaEm: Date;
  ambiente: 'homologacao' | 'producao';
  serieFallback?: number;
  emitente: CupomEmitente;
  itens: CupomItem[];
  pagamentos: CupomPagamento[];
  autoPrint: boolean;
};

function esc(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function brl(n: number): string {
  return (Number.isFinite(n) ? n : 0).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function fmtQtd(n: number): string {
  if (!Number.isFinite(n)) return '0';
  return Number.isInteger(n) ? String(n) : n.toLocaleString('pt-BR', { maximumFractionDigits: 3 });
}

function fmtCnpjCpf(raw: string): string {
  const d = raw.replace(/\D/g, '');
  if (d.length === 14) {
    return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
  }
  if (d.length === 11) {
    return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
  }
  return raw;
}

function fmtChaveBlocos(chave: string): string {
  const d = chave.replace(/\D/g, '');
  return d.replace(/(\d{4})(?=\d)/g, '$1 ');
}

function fmtDataHoraBr(d: Date): string {
  return d.toLocaleString('pt-BR', {
    timeZone: 'America/Fortaleza',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function extrairTag(xml: string, tag: string): string {
  if (!xml) return '';
  const m = xml.match(new RegExp(`<${tag}>([^<]*)</${tag}>`));
  return m?.[1]?.trim() ?? '';
}

function extrairBloco(xml: string, tag: string): string {
  if (!xml) return '';
  const m = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`));
  return m?.[1] ?? '';
}

function fmtCep(raw: string): string {
  const d = raw.replace(/\D/g, '');
  if (d.length === 8) return `${d.slice(0, 5)}-${d.slice(5)}`;
  return raw.trim();
}

function nomesIguais(a: string, b: string): boolean {
  const n = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toUpperCase();
  return Boolean(a && b && n(a) === n(b));
}

function enderecoLinhas(e: CupomEmitente): string[] {
  const rua = [e.logradouro, e.numero].filter(Boolean).join(', ');
  const cidadeUf = e.municipio && e.uf ? `${e.municipio}/${e.uf}` : e.municipio || '';
  const local = [e.bairro, cidadeUf].filter(Boolean).join(' · ');
  const cep = e.cep ? `CEP ${fmtCep(e.cep)}` : '';
  return [rua, local, cep].filter(Boolean);
}

function blocoCabecalhoEmitenteHtml(e: CupomEmitente): string {
  const fantasia = String(e.fantasia || '').trim();
  const nome = String(e.nome || '').trim();
  const titulo = fantasia || nome || 'EMITENTE';
  const razao = nome && fantasia && !nomesIguais(nome, fantasia) ? nome : '';
  const linhasEndereco = enderecoLinhas(e);
  return `
    <div class="cabecalho">
      <div class="emp-marca">SÓ AÇO</div>
      <div class="emp-nome">${esc(titulo.toUpperCase())}</div>
      ${razao ? `<div class="emp-razao">${esc(razao)}</div>` : ''}
      ${e.cnpj ? `<div class="emp-doc">CNPJ ${esc(fmtCnpjCpf(e.cnpj))}</div>` : ''}
      ${e.ie ? `<div class="emp-doc">IE ${esc(e.ie)}</div>` : ''}
      ${linhasEndereco.map((linha) => `<div class="emp-end">${esc(linha)}</div>`).join('')}
    </div>
  `;
}

export function montarHtmlCupom80mm(input: CupomVendaInput): string {
  const isNfce = input.fiscalTipo === 'nfce' && Boolean(input.chave);
  const uf = (input.emitente.uf || 'PI').trim().toUpperCase();

  let brutoTotal = 0;
  let descontoTotal = 0;
  const linhasItens = input.itens.map((item, idx) => {
    const bruto = item.quantidade * item.valorUnitario;
    const desc = bruto * ((item.descontoPercentual || 0) / 100);
    const liquido = bruto - desc;
    brutoTotal += bruto;
    descontoTotal += desc;
    return {
      seq: String(idx + 1).padStart(3, '0'),
      codigo: item.codigo || String(idx + 1),
      descricao: item.descricao || item.codigo || 'Item',
      qtd: fmtQtd(item.quantidade),
      un: item.unidade || 'UN',
      unit: brl(item.valorUnitario),
      total: brl(liquido),
    };
  });

  const somaPag = input.pagamentos.reduce((s, p) => s + (Number.isFinite(p.valor) ? p.valor : 0), 0);
  const trocoExibir =
    input.troco > 0.005 ? input.troco : somaPag > input.total + 0.005 ? somaPag - input.total : 0;

  const xml = input.xmlNota || '';
  const nNF = extrairTag(xml, 'nNF') || String(input.id);
  const serie = extrairTag(xml, 'serie') || String(input.serieFallback || 1);
  const tpAmbXml = extrairTag(xml, 'tpAmb');
  const homologacao = tpAmbXml ? tpAmbXml === '2' : input.ambiente !== 'producao';
  const dhRecbto = extrairTag(extrairBloco(xml, 'infProt'), 'dhRecbto');
  const blocoDest = extrairBloco(xml, 'dest');
  const docDest = extrairTag(blocoDest, 'CNPJ') || extrairTag(blocoDest, 'CPF');
  const nomeDest = extrairTag(blocoDest, 'xNome') || input.clienteNome;

  const tituloPagina = isNfce
    ? `DANFE NFC-e ${nNF} - Venda ${input.id}`
    : `Cupom Não Fiscal - Venda ${input.id}`;

  const urlConsulta = urlQrCode(uf, homologacao ? 'homologacao' : 'producao').chave;

  const blocoCabecalhoEmitente = blocoCabecalhoEmitenteHtml(input.emitente);

  const blocoItens = `
    <table class="itens">
      <thead>
        <tr>
          <th class="left">ITEM / DESCRIÇÃO</th>
          <th class="right">QTD×UNIT</th>
          <th class="right">TOTAL</th>
        </tr>
      </thead>
      <tbody>
        ${linhasItens
          .map(
            (it) => `
          <tr>
            <td colspan="3" class="item-desc">${esc(it.seq)} ${esc(it.codigo)} ${esc(it.descricao)}</td>
          </tr>
          <tr class="item-vals">
            <td class="left">${esc(it.qtd)} ${esc(it.un)}</td>
            <td class="right">× ${esc(it.unit)}</td>
            <td class="right bold">${esc(it.total)}</td>
          </tr>`,
          )
          .join('')}
      </tbody>
    </table>
  `;

  const blocoTotais = `
    <div class="totais">
      <div class="row"><span>Qtd. total de itens</span><span>${input.itens.length}</span></div>
      <div class="row"><span>Valor total R$</span><span>${brl(brutoTotal)}</span></div>
      ${descontoTotal > 0.005 ? `<div class="row"><span>Desconto R$</span><span>-${brl(descontoTotal)}</span></div>` : ''}
      <div class="row bold fs-13"><span>VALOR A PAGAR R$</span><span>${brl(input.total)}</span></div>
    </div>
    <div class="sep"></div>
    <div class="pagamentos">
      <div class="row bold"><span>FORMA DE PAGAMENTO</span><span>VALOR PAGO</span></div>
      ${
        input.pagamentos.length
          ? input.pagamentos
              .map(
                (p) =>
                  `<div class="row"><span>${esc(p.nomeForma || 'Pagamento')}</span><span>${brl(p.valor)}</span></div>`,
              )
              .join('')
          : `<div class="row"><span>A receber</span><span>${brl(input.total)}</span></div>`
      }
      ${trocoExibir > 0.005 ? `<div class="row bold"><span>Troco R$</span><span>${brl(trocoExibir)}</span></div>` : ''}
    </div>
  `;

  const corpoEspecifico = isNfce
    ? `
      <div class="sep"></div>
      <div class="center bold fs-10">
        DANFE NFC-e — Documento Auxiliar da Nota Fiscal de Consumidor Eletrônica
      </div>
      <div class="center fs-10">Não permite aproveitamento de crédito de ICMS</div>
      ${
        homologacao
          ? `<div class="banner-hom">EMITIDA EM AMBIENTE DE HOMOLOGAÇÃO<br/>SEM VALOR FISCAL</div>`
          : ''
      }
      <div class="sep"></div>
      ${blocoItens}
      <div class="sep"></div>
      ${blocoTotais}
      <div class="sep"></div>
      <div class="center fs-10">
        <div class="bold">Consulte pela Chave de Acesso em</div>
        <div class="break">${esc(urlConsulta)}</div>
        <div class="chave">${esc(fmtChaveBlocos(input.chave))}</div>
      </div>
      <div class="sep"></div>
      <div class="center fs-10">
        ${
          docDest
            ? `<div class="bold">CONSUMIDOR: ${esc(fmtCnpjCpf(docDest))}</div>${nomeDest ? `<div>${esc(nomeDest)}</div>` : ''}`
            : `<div class="bold">CONSUMIDOR NÃO IDENTIFICADO</div>`
        }
      </div>
      <div class="sep"></div>
      <div class="center fs-10">
        <div class="bold">NFC-e nº ${esc(nNF.padStart(9, '0'))} · Série ${esc(serie.padStart(3, '0'))}</div>
        <div>Emissão: ${esc(fmtDataHoraBr(input.emitidaEm))} · Via Consumidor</div>
        ${input.protocolo ? `<div class="bold">Protocolo de Autorização: ${esc(input.protocolo)}</div>` : ''}
        ${dhRecbto ? `<div>Autorização: ${esc(dhRecbto.replace('T', ' ').slice(0, 19))}</div>` : ''}
        ${input.idPedidoNomus ? `<div>Pedido Nomus: ${esc(input.idPedidoNomus)}</div>` : ''}
      </div>
      ${
        input.qrCode
          ? `<div class="sep"></div>
             <div class="center">
               <img src="${esc(input.qrCode)}" alt="QR Code NFC-e" class="qr" />
             </div>`
          : ''
      }
    `
    : `
      <div class="banner-nf">
        <div>CUPOM NÃO FISCAL</div>
        <div class="banner-sub">SEM VALOR FISCAL</div>
      </div>
      <div class="fs-10">
        <div><strong>Venda:</strong> #${esc(input.id)}${input.idPedidoNomus ? ` · <strong>Pedido Nomus:</strong> ${esc(input.idPedidoNomus)}` : ''}</div>
        <div><strong>Data/Hora:</strong> ${esc(fmtDataHoraBr(input.emitidaEm))}</div>
        ${input.operador ? `<div><strong>Operador:</strong> ${esc(input.operador)}</div>` : ''}
        <div><strong>Cliente:</strong> ${esc(input.clienteNome || 'CONSUMIDOR')}</div>
      </div>
      <div class="sep"></div>
      ${blocoItens}
      <div class="sep"></div>
      ${blocoTotais}
      ${
        input.observacao?.trim()
          ? `<div class="sep"></div><div class="fs-10"><strong>Obs.:</strong> ${esc(input.observacao.trim())}</div>`
          : ''
      }
      <div class="sep"></div>
      <div class="center fs-10">Obrigado pela preferência!</div>
    `;

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>${esc(tituloPagina)}</title>
  <style>
    @page {
      size: 80mm auto;
      margin: 2mm;
    }
    * {
      box-sizing: border-box;
    }
    html, body {
      margin: 0;
      padding: 0;
      background: #f1f5f9;
      color: #000;
      font-family: 'Courier New', Courier, monospace;
      font-size: 11px;
      line-height: 1.3;
    }
    .toolbar {
      display: flex;
      justify-content: center;
      gap: 8px;
      padding: 10px;
      background: #0f172a;
    }
    .toolbar button {
      border: 0;
      border-radius: 6px;
      padding: 8px 14px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .btn-print {
      background: #1e22aa;
      color: #fff;
    }
    .btn-close {
      background: #e2e8f0;
      color: #0f172a;
    }
    .cupom {
      width: 76mm;
      margin: 10px auto;
      padding: 3mm 2mm;
      background: #fff;
      box-shadow: 0 2px 10px rgba(0, 0, 0, 0.12);
    }
    .center { text-align: center; }
    .left { text-align: left; }
    .right { text-align: right; }
    .bold { font-weight: 700; }
    .fs-10 { font-size: 10px; }
    .fs-13 { font-size: 13px; }
    .break { word-break: break-all; }
    .cabecalho {
      text-align: center;
      padding: 2px 0 6px;
      border-bottom: 2px solid #000;
      margin-bottom: 6px;
    }
    .emp-marca {
      font-size: 9px;
      letter-spacing: 2.4px;
      font-weight: 700;
    }
    .emp-nome {
      margin-top: 2px;
      font-size: 15px;
      font-weight: 700;
      line-height: 1.2;
    }
    .emp-razao {
      margin-top: 1px;
      font-size: 10px;
    }
    .emp-doc, .emp-end {
      margin-top: 1px;
      font-size: 10px;
    }
    .sep {
      border-top: 1px dashed #000;
      margin: 5px 0;
    }
    .banner-hom, .banner-nf {
      margin: 6px 0;
      padding: 6px 4px;
      border: 1.5px solid #000;
      text-align: center;
      font-weight: 700;
      font-size: 12px;
      letter-spacing: 0.4px;
    }
    .banner-sub {
      margin-top: 1px;
      font-size: 10px;
      font-weight: 700;
    }
    table.itens {
      width: 100%;
      border-collapse: collapse;
      font-size: 10px;
    }
    table.itens th {
      border-bottom: 1px dashed #000;
      padding-bottom: 2px;
      font-weight: 700;
    }
    .item-desc {
      padding-top: 3px;
      word-break: break-word;
    }
    .item-vals td {
      padding-bottom: 2px;
    }
    .row {
      display: flex;
      justify-content: space-between;
      gap: 6px;
    }
    .chave {
      margin-top: 3px;
      font-weight: 700;
      font-size: 10px;
      letter-spacing: 0.3px;
      word-break: break-word;
    }
    .qr {
      width: 44mm;
      height: 44mm;
      display: block;
      margin: 4px auto;
    }
    @media print {
      html, body {
        background: #fff;
      }
      .toolbar {
        display: none !important;
      }
      .cupom {
        width: 76mm;
        margin: 0;
        padding: 0;
        box-shadow: none;
      }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <button type="button" class="btn-print" onclick="window.print()">Imprimir (80mm)</button>
    <button type="button" class="btn-close" onclick="window.close()">Fechar</button>
  </div>
  <main class="cupom">
    ${blocoCabecalhoEmitente}
    ${corpoEspecifico}
  </main>
  ${
    input.autoPrint
      ? `<script>window.addEventListener('load', function () { setTimeout(function () { window.print(); }, 200); });</script>`
      : ''
  }
</body>
</html>`;
}
