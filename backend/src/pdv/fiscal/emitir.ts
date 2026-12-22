import { createHash } from 'crypto';
import https from 'https';
import QRCode from 'qrcode';
import { assinarInfNfe, type CertificadoAberto } from './certificado.js';
import { casParaSefaz } from './icpBrasilCas.js';
import { codigoUf, urlAutorizacao, urlQrCode } from './sefaz.js';

export type ItemNota = {
  codigo: string;
  descricao: string;
  ncm: string;
  origem: string;
  unidade: string;
  quantidade: number;
  valorUnitario: number;
  desconto: number;
  aliquotaIpi: number;
};

export type EmitenteNota = {
  cnpj: string;
  nome: string;
  fantasia: string;
  ie: string;
  crt: string;
  logradouro: string;
  numero: string;
  bairro: string;
  municipio: string;
  cMun: string;
  uf: string;
  cep: string;
};

export type DestinatarioNota = {
  documento: string;
  nome: string;
  ie: string;
  uf: string;
  contribuinte: boolean;
  logradouro?: string;
  numero?: string;
  bairro?: string;
  municipio?: string;
  cMun?: string;
  cep?: string;
} | null;

function xml(v: string): string {
  return v
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function dec(n: number, casas = 2): string {
  return (Number.isFinite(n) ? n : 0).toFixed(casas);
}

function digitos(v: string, tam: number): string {
  return v.replace(/\D/g, '').padStart(tam, '0').slice(-tam);
}

/** Formata data/hora atual no fuso horário -03:00 (Brasília/Piauí) exigido pela SEFAZ. */
function dataHoraBrasiliaIso(agora: Date): string {
  const br = new Date(agora.getTime() - 3 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${br.getUTCFullYear()}-${pad(br.getUTCMonth() + 1)}-${pad(br.getUTCDate())}` +
    `T${pad(br.getUTCHours())}:${pad(br.getUTCMinutes())}:${pad(br.getUTCSeconds())}-03:00`
  );
}

function dvChave(chave43: string): string {
  let peso = 2;
  let soma = 0;
  for (let i = chave43.length - 1; i >= 0; i--) {
    soma += Number(chave43[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const resto = soma % 11;
  return String(resto < 2 ? 0 : 11 - resto);
}

function crtCodigo(crt: string): string {
  const codigo = crt.trim().match(/^[1-4]/)?.[0];
  return codigo ?? '1';
}

const PAG_EXIGE_CARD = new Set(['03', '04', '17']);

export async function emitirNota(input: {
  modelo: '55' | '65';
  ambiente: 'homologacao' | 'producao';
  serie: number;
  numero: number;
  emitente: EmitenteNota;
  destinatario: DestinatarioNota;
  itens: ItemNota[];
  pagamentos: { tPag: string; valor: number }[];
  certificado: CertificadoAberto;
  cscId: string;
  csc: string;
}): Promise<{ autorizado: boolean; chave: string; protocolo: string; motivo: string; xml: string; qrDataUrl: string }> {
  const uf = (input.emitente.uf || 'PI').trim().toUpperCase();
  const cUF = codigoUf(uf);
  const tpAmb = input.ambiente === 'producao' ? '1' : '2';
  const crt = crtCodigo(input.emitente.crt);
  const simples = crt === '1' || crt === '2' || crt === '4';
  const agora = new Date();
  const brAgora = new Date(agora.getTime() - 3 * 60 * 60 * 1000);
  const aamm = `${String(brAgora.getUTCFullYear()).slice(2)}${String(brAgora.getUTCMonth() + 1).padStart(2, '0')}`;
  const cnpj = digitos(input.certificado.cnpj || input.emitente.cnpj, 14);
  const cNF = String(Math.floor(10000000 + Math.random() * 89999999));
  const base =
    cUF +
    aamm +
    cnpj +
    input.modelo +
    digitos(String(input.serie), 3) +
    digitos(String(input.numero), 9) +
    '1' +
    cNF;
  const chave = base + dvChave(base);
  const dh = dataHoraBrasiliaIso(agora);

  const ufDest = (input.destinatario?.uf || uf).trim().toUpperCase();
  const interestadual = input.modelo === '55' && Boolean(ufDest) && ufDest !== uf;
  const cfopPadrao = interestadual ? '6102' : '5102';
  const aliqIcmsPadrao = uf === 'PI' ? 21 : 18;

  let vProd = 0;
  let vDesc = 0;
  let vIpi = 0;
  let vBcIcmsTotal = 0;
  let vIcmsTotal = 0;
  const dets = input.itens.map((item, idx) => {
    const bruto = Number((item.quantidade * item.valorUnitario).toFixed(2));
    const desc = Number(Math.min(bruto, item.desconto).toFixed(2));
    const liquido = Number((bruto - desc).toFixed(2));
    const ipi = input.modelo === '55' ? Number((liquido * (item.aliquotaIpi / 100)).toFixed(2)) : 0;
    vProd += bruto;
    vDesc += desc;
    vIpi += ipi;
    const xProd =
      input.ambiente === 'homologacao' && idx === 0
        ? 'NOTA FISCAL EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL'
        : item.descricao || item.codigo;
    const origem = digitos(item.origem || '0', 1).slice(-1) || '0';

    let blocoIcms: string;
    let blocoPis: string;
    let blocoCofins: string;
    if (simples) {
      blocoIcms = `<ICMS><ICMSSN102><orig>${origem}</orig><CSOSN>102</CSOSN></ICMSSN102></ICMS>`;
      blocoPis = `<PIS><PISNT><CST>07</CST></PISNT></PIS>`;
      blocoCofins = `<COFINS><COFINSNT><CST>07</CST></COFINSNT></COFINS>`;
    } else {
      const vIcmsItem = Number((liquido * (aliqIcmsPadrao / 100)).toFixed(2));
      vBcIcmsTotal += liquido;
      vIcmsTotal += vIcmsItem;
      blocoIcms =
        `<ICMS><ICMS00><orig>${origem}</orig><CST>00</CST><modBC>3</modBC>` +
        `<vBC>${dec(liquido)}</vBC><pICMS>${dec(aliqIcmsPadrao)}</pICMS><vICMS>${dec(vIcmsItem)}</vICMS></ICMS00></ICMS>`;
      blocoPis = `<PIS><PISOutr><CST>49</CST><vBC>0.00</vBC><pPIS>0.00</pPIS><vPIS>0.00</vPIS></PISOutr></PIS>`;
      blocoCofins = `<COFINS><COFINSOutr><CST>49</CST><vBC>0.00</vBC><pCOFINS>0.00</pCOFINS><vCOFINS>0.00</vCOFINS></COFINSOutr></COFINS>`;
    }

    const blocoIpi =
      input.modelo === '55'
        ? item.aliquotaIpi > 0
          ? `<IPI><cEnq>999</cEnq><IPITrib><CST>50</CST><vBC>${dec(liquido)}</vBC><pIPI>${dec(item.aliquotaIpi)}</pIPI><vIPI>${dec(ipi)}</vIPI></IPITrib></IPI>`
          : `<IPI><cEnq>999</cEnq><IPINT><CST>53</CST></IPINT></IPI>`
        : '';

    return (
      `<det nItem="${idx + 1}"><prod>` +
      `<cProd>${xml(item.codigo || String(idx + 1))}</cProd>` +
      `<cEAN>SEM GTIN</cEAN>` +
      `<xProd>${xml(xProd.slice(0, 120))}</xProd>` +
      `<NCM>${digitos(item.ncm || '00000000', 8)}</NCM>` +
      `<CFOP>${cfopPadrao}</CFOP>` +
      `<uCom>${xml((item.unidade || 'UN').slice(0, 6))}</uCom>` +
      `<qCom>${dec(item.quantidade, 4)}</qCom>` +
      `<vUnCom>${dec(item.valorUnitario, 10)}</vUnCom>` +
      `<vProd>${dec(bruto)}</vProd>` +
      `<cEANTrib>SEM GTIN</cEANTrib>` +
      `<uTrib>${xml((item.unidade || 'UN').slice(0, 6))}</uTrib>` +
      `<qTrib>${dec(item.quantidade, 4)}</qTrib>` +
      `<vUnTrib>${dec(item.valorUnitario, 10)}</vUnTrib>` +
      (desc > 0 ? `<vDesc>${dec(desc)}</vDesc>` : '') +
      `<indTot>1</indTot></prod><imposto>` +
      blocoIcms +
      blocoIpi +
      blocoPis +
      blocoCofins +
      `</imposto></det>`
    );
  });

  const vNF = Number((vProd - vDesc + vIpi).toFixed(2));
  const pagamentos = input.pagamentos.length
    ? input.pagamentos
    : [{ tPag: '01', valor: vNF }];
  const somaPag = pagamentos.reduce((s, p) => s + (Number.isFinite(p.valor) ? p.valor : 0), 0);
  const vTroco = somaPag > vNF + 0.005 ? Number((somaPag - vNF).toFixed(2)) : 0;
  const detPag = pagamentos
    .map((p) => {
      const tPag = digitos(p.tPag || '01', 2);
      const card = PAG_EXIGE_CARD.has(tPag) ? '<card><tpIntegra>2</tpIntegra></card>' : '';
      return `<detPag><indPag>0</indPag><tPag>${tPag}</tPag><vPag>${dec(p.valor)}</vPag>${card}</detPag>`;
    })
    .join('');

  const cMunEmit = digitos(input.emitente.cMun || '2211001', 7);
  const enderDest =
    input.modelo === '55' && input.destinatario
      ? `<enderDest>` +
        `<xLgr>${xml((input.destinatario.logradouro || 'NAO INFORMADO').slice(0, 60))}</xLgr>` +
        `<nro>${xml((input.destinatario.numero || 'S/N').slice(0, 60))}</nro>` +
        `<xBairro>${xml((input.destinatario.bairro || 'CENTRO').slice(0, 60))}</xBairro>` +
        `<cMun>${digitos(input.destinatario.cMun || cMunEmit, 7)}</cMun>` +
        `<xMun>${xml((input.destinatario.municipio || input.emitente.municipio || 'TERESINA').slice(0, 60))}</xMun>` +
        `<UF>${xml(ufDest)}</UF>` +
        `<CEP>${digitos(input.destinatario.cep || input.emitente.cep || '64000000', 8)}</CEP>` +
        `<cPais>1058</cPais><xPais>BRASIL</xPais></enderDest>`
      : '';

  const dest = input.destinatario
    ? `<dest>` +
      (input.destinatario.documento.replace(/\D/g, '').length > 11
        ? `<CNPJ>${digitos(input.destinatario.documento, 14)}</CNPJ>`
        : `<CPF>${digitos(input.destinatario.documento, 11)}</CPF>`) +
      `<xNome>${xml((input.ambiente === 'homologacao' ? 'NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL' : input.destinatario.nome).slice(0, 60))}</xNome>` +
      enderDest +
      `<indIEDest>${input.modelo === '65' ? '9' : input.destinatario.contribuinte ? '1' : '9'}</indIEDest>` +
      (input.modelo === '55' && input.destinatario.contribuinte && input.destinatario.ie
        ? `<IE>${xml(input.destinatario.ie.replace(/\D/g, ''))}</IE>`
        : '') +
      `</dest>`
    : '';

  const indFinal = input.modelo === '65' || !input.destinatario?.contribuinte ? '1' : '0';
  const inf =
    `<infNFe Id="NFe${chave}" versao="4.00">` +
    `<ide><cUF>${cUF}</cUF><cNF>${cNF}</cNF><natOp>VENDA DE MERCADORIA</natOp><mod>${input.modelo}</mod>` +
    `<serie>${input.serie}</serie><nNF>${input.numero}</nNF><dhEmi>${dh}</dhEmi>` +
    `<tpNF>1</tpNF><idDest>${interestadual ? '2' : '1'}</idDest><cMunFG>${cMunEmit}</cMunFG>` +
    `<tpImp>${input.modelo === '65' ? '4' : '1'}</tpImp><tpEmis>1</tpEmis><cDV>${chave.slice(-1)}</cDV>` +
    `<tpAmb>${tpAmb}</tpAmb><finNFe>1</finNFe><indFinal>${indFinal}</indFinal>` +
    `<indPres>1</indPres><procEmi>0</procEmi><verProc>GestaoSmartPDV</verProc></ide>` +
    `<emit><CNPJ>${cnpj}</CNPJ><xNome>${xml(input.emitente.nome.slice(0, 60))}</xNome>` +
    (input.emitente.fantasia ? `<xFant>${xml(input.emitente.fantasia.slice(0, 60))}</xFant>` : '') +
    `<enderEmit><xLgr>${xml((input.emitente.logradouro || 'NAO INFORMADO').slice(0, 60))}</xLgr>` +
    `<nro>${xml((input.emitente.numero || 'S/N').slice(0, 60))}</nro><xBairro>${xml((input.emitente.bairro || 'CENTRO').slice(0, 60))}</xBairro>` +
    `<cMun>${cMunEmit}</cMun><xMun>${xml((input.emitente.municipio || 'TERESINA').slice(0, 60))}</xMun>` +
    `<UF>${xml(uf)}</UF><CEP>${digitos(input.emitente.cep || '64000000', 8)}</CEP><cPais>1058</cPais><xPais>BRASIL</xPais></enderEmit>` +
    `<IE>${xml((input.emitente.ie || 'ISENTO').replace(/\D/g, '') || 'ISENTO')}</IE><CRT>${crt}</CRT></emit>` +
    dest +
    dets.join('') +
    `<total><ICMSTot><vBC>${dec(vBcIcmsTotal)}</vBC><vICMS>${dec(vIcmsTotal)}</vICMS><vICMSDeson>0.00</vICMSDeson><vFCP>0.00</vFCP>` +
    `<vBCST>0.00</vBCST><vST>0.00</vST><vFCPST>0.00</vFCPST><vFCPSTRet>0.00</vFCPSTRet>` +
    `<vProd>${dec(vProd)}</vProd><vFrete>0.00</vFrete><vSeg>0.00</vSeg><vDesc>${dec(vDesc)}</vDesc><vII>0.00</vII>` +
    `<vIPI>${dec(vIpi)}</vIPI><vIPIDevol>0.00</vIPIDevol><vPIS>0.00</vPIS><vCOFINS>0.00</vCOFINS><vOutro>0.00</vOutro>` +
    `<vNF>${dec(vNF)}</vNF></ICMSTot></total>` +
    `<transp><modFrete>9</modFrete></transp>` +
    `<pag>${detPag}${vTroco > 0 ? `<vTroco>${dec(vTroco)}</vTroco>` : ''}</pag>` +
    `</infNFe>`;

  const assinatura = assinarInfNfe(inf, `NFe${chave}`, input.certificado.certPem, input.certificado.keyPem);
  let supl = '';
  let qrTexto = '';
  if (input.modelo === '65') {
    const urls = urlQrCode(uf, input.ambiente);
    const idCscLimpo = String(parseInt(String(input.cscId || '1').replace(/\D/g, ''), 10) || 1);
    const semHash = `${chave}|2|${tpAmb}|${idCscLimpo}`;
    const hash = createHash('sha1')
      .update(semHash + (input.csc || '').trim())
      .digest('hex')
      .toUpperCase();
    qrTexto = `${urls.qr}?p=${semHash}|${hash}`;
    supl = `<infNFeSupl><qrCode><![CDATA[${qrTexto}]]></qrCode><urlChave>${xml(urls.chave)}</urlChave></infNFeSupl>`;
  }
  const nfeCorpo = `<NFe xmlns="http://www.portalfiscal.inf.br/nfe">${inf}${assinatura}${supl}</NFe>`;
  const lote = String(input.numero).padStart(15, '0');
  const envi = `<enviNFe xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><idLote>${lote}</idLote><indSinc>1</indSinc>${nfeCorpo}</enviNFe>`;
  const soap =
    `<?xml version="1.0" encoding="utf-8"?>` +
    `<soap12:Envelope xmlns:soap12="http://www.w3.org/2003/05/soap-envelope">` +
    `<soap12:Body><nfeDadosMsg xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeAutorizacao4">${envi}</nfeDadosMsg></soap12:Body>` +
    `</soap12:Envelope>`;

  const url = urlAutorizacao(uf, input.modelo, input.ambiente);
  const resposta = await postSefaz(url, soap, input.certificado.certPem, input.certificado.keyPem);
  const cStat = /<cStat>(\d+)<\/cStat>/g;
  const stats = [...resposta.matchAll(cStat)].map((m) => m[1]);
  const motivos = [...resposta.matchAll(/<xMotivo>([^<]*)<\/xMotivo>/g)].map((m) => m[1]);
  const protocolo = resposta.match(/<nProt>([^<]+)<\/nProt>/)?.[1] ?? '';
  const autorizado = stats.includes('100') || stats.includes('150');
  const motivo = motivos[motivos.length - 1] || (resposta ? 'Resposta da SEFAZ sem motivo.' : 'Sem resposta da SEFAZ.');
  const protNFeMatch = resposta.match(/<protNFe[\s\S]*?<\/protNFe>/);
  const xmlFinal =
    autorizado && protNFeMatch
      ? `<?xml version="1.0" encoding="UTF-8"?><nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00">${nfeCorpo}${protNFeMatch[0]}</nfeProc>`
      : `<?xml version="1.0" encoding="UTF-8"?>${nfeCorpo}`;
  const qrDataUrl = qrTexto ? await QRCode.toDataURL(qrTexto) : '';
  return { autorizado, chave, protocolo, motivo, xml: xmlFinal, qrDataUrl };
}

function postSefaz(url: string, soap: string, certPem: string, keyPem: string): Promise<string> {
  const alvo = new URL(url);
  const agent = new https.Agent({
    cert: certPem,
    key: keyPem,
    ca: casParaSefaz(),
    rejectUnauthorized: true,
  });
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        protocol: alvo.protocol,
        hostname: alvo.hostname,
        port: alvo.port || 443,
        path: alvo.pathname + alvo.search,
        method: 'POST',
        agent,
        headers: {
          'Content-Type':
            'application/soap+xml; charset=utf-8; action="http://www.portalfiscal.inf.br/nfe/wsdl/NFeAutorizacao4/nfeAutorizacaoLote"',
          'Content-Length': Buffer.byteLength(soap),
        },
        timeout: 30000,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(Buffer.from(c)));
        res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      },
    );
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('Tempo esgotado ao falar com a SEFAZ.')));
    req.write(soap);
    req.end();
  });
}
