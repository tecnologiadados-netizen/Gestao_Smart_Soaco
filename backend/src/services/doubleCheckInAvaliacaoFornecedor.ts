/**
 * Avaliação negativa do fornecedor gerada ao confirmar a conferência do Double Check,
 * quando alguma divergência real foi aceita.
 *
 * Quantidade real marca o critério Qualidade.
 * IPI, condição de pagamento e valor unitário reais marcam Documentação e conformidade.
 * As duas notas ficam na mesma avaliação, vinculada àquele documento.
 */

import { prisma } from '../config/prisma.js';
import { queryCabecalhosDocumentosNomus } from '../data/recebimentoNomusRepository.js';
import type { DoubleCheckInComparativoLinha } from '../data/doubleCheckInRepository.js';
import type {
  DoubleCheckInCampoComparativo,
  DoubleCheckInComparativoDecisaoRow,
} from '../data/doubleCheckInLocalRepository.js';
import { classificarNaturezaDivergencia } from './doubleCheckInNatureza.js';
import { sendSystemEmail } from './systemEmail.js';

const KEY_EMAIL = 'double_checkin.avaliacao.email.usuarios';
const CRITERIO_QUANTIDADE = 'qualidade';
const CRITERIO_DOCUMENTAL = 'documentacao';
const NOTA_NEGATIVA = 1;

const ROTULO_CAMPO_DIVERGENCIA: Record<DoubleCheckInCampoComparativo, string> = {
  valor_unitario: 'Valor unitário',
  qtde: 'Quantidade',
  ipi: 'IPI',
  condicao_pagamento: 'Parcelas',
};

const ORDEM_CAMPO_DIVERGENCIA: DoubleCheckInCampoComparativo[] = [
  'valor_unitario',
  'qtde',
  'ipi',
  'condicao_pagamento',
];

function escHtml(valor: string): string {
  return valor
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function rotulosProblema(campos: DoubleCheckInCampoComparativo[]): string[] {
  return ORDEM_CAMPO_DIVERGENCIA.filter((campo) => campos.includes(campo)).map(
    (campo) => ROTULO_CAMPO_DIVERGENCIA[campo]
  );
}

/** Assunto e corpo do e-mail da avaliação negativa gerada no Double Check. */
export function montarEmailAvaliacaoFornecedor(params: {
  fornecedorNome: string;
  numeroDocumento: string;
  idDocumento: number;
  idAvaliacao: number;
  campos: DoubleCheckInCampoComparativo[];
}): { subject: string; html: string } {
  const fornecedor = escHtml(params.fornecedorNome);
  const nota = escHtml(params.numeroDocumento);
  const numeroAvaliacao = escHtml(String(params.idAvaliacao));
  const documento = escHtml(String(params.idDocumento));
  const rotulos = rotulosProblema(params.campos);
  const criterios =
    rotulos.length > 0
      ? rotulos
          .map(
            (nome) =>
              `<tr><td style="padding:7px 0 7px 14px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.4;color:#0f172a;border-left:3px solid #d97706;">${escHtml(nome)}</td></tr>`
          )
          .join('')
      : `<tr><td style="padding:7px 0;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#64748b;">Nenhum critério informado.</td></tr>`;

  const subject = `Avaliação negativa de fornecedor nº ${params.idAvaliacao} — NF ${params.numeroDocumento}`;
  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<body style="margin:0;padding:0;background:#f1f5f9;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="width:560px;max-width:560px;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
          <tr>
            <td style="background:#0b0b0b;padding:22px 28px;">
              <img src="cid:soaco-email-logo" alt="Só Aço" width="168" style="display:block;border:0;width:168px;height:auto;" />
            </td>
          </tr>
          <tr>
            <td style="background:#d97706;height:4px;font-size:0;line-height:0;">&nbsp;</td>
          </tr>
          <tr>
            <td style="padding:26px 28px 6px;font-family:Arial,Helvetica,sans-serif;">
              <p style="margin:0 0 8px;font-size:12px;letter-spacing:0.06em;text-transform:uppercase;color:#b45309;font-weight:bold;">Double Check</p>
              <h1 style="margin:0;font-size:22px;line-height:1.3;color:#0f172a;font-weight:bold;">Avaliação negativa de fornecedor</h1>
              <p style="margin:10px 0 0;font-size:15px;line-height:1.4;color:#334155;">Nº <strong>${numeroAvaliacao}</strong> · Nota <strong>${nota}</strong></p>
            </td>
          </tr>
          <tr>
            <td style="padding:14px 28px 6px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.55;color:#334155;">
              A confirmação da conferência do Double Check gerou esta avaliação de <strong>${fornecedor}</strong>. Ela fica vinculada à nota <strong>${nota}</strong>.
            </td>
          </tr>
          <tr>
            <td style="padding:16px 28px 8px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;">
                <tr>
                  <td style="padding:12px 16px;font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#64748b;width:140px;">Fornecedor</td>
                  <td style="padding:12px 16px;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#0f172a;font-weight:bold;">${fornecedor}</td>
                </tr>
                <tr>
                  <td style="padding:0 16px 12px;font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#64748b;">Nota</td>
                  <td style="padding:0 16px 12px;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#0f172a;">${nota}</td>
                </tr>
                <tr>
                  <td style="padding:0 16px 12px;font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#64748b;">Avaliação</td>
                  <td style="padding:0 16px 12px;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#0f172a;">${numeroAvaliacao}</td>
                </tr>
                <tr>
                  <td style="padding:0 16px 14px;font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#64748b;">Documento</td>
                  <td style="padding:0 16px 14px;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#0f172a;">${documento}</td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:8px 28px 26px;font-family:Arial,Helvetica,sans-serif;">
              <p style="margin:0 0 8px;font-size:13px;font-weight:bold;color:#0f172a;">Tivemos problema nos critérios</p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${criterios}</table>
            </td>
          </tr>
          <tr>
            <td style="padding:14px 28px;background:#f8fafc;border-top:1px solid #e2e8f0;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.45;color:#64748b;">
              Gestão Smart · Só Aço<br />
              Aviso gerado na confirmação da conferência documental.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
  return { subject, html };
}

/** Observação da avaliação: cita os critérios de divergência do Double Check, sem descrever o problema. */
export function observacaoAvaliacaoConferencia(
  numeroDocumento: string,
  campos: DoubleCheckInCampoComparativo[]
): string {
  const rotulos = ORDEM_CAMPO_DIVERGENCIA.filter((campo) => campos.includes(campo)).map(
    (campo) => ROTULO_CAMPO_DIVERGENCIA[campo]
  );
  const titulo =
    rotulos.length === 1
      ? 'Tivemos problema no critério:'
      : 'Tivemos problema nos critérios:';
  return [
    `Avaliação gerada na confirmação da conferência do Double Check do documento ${numeroDocumento}.`,
    '',
    titulo,
    ...rotulos.map((nome) => `• ${nome}`),
  ].join('\n');
}

export type UsuarioEmailAvaliacao = {
  id: number;
  login: string;
  nome: string | null;
  email: string | null;
};

export function criterioAvaliacaoDoAceite(
  campo: DoubleCheckInCampoComparativo,
  natureza: 'benigna' | 'real'
): string | null {
  if (natureza !== 'real') return null;
  if (campo === 'qtde') return CRITERIO_QUANTIDADE;
  if (campo === 'ipi' || campo === 'condicao_pagamento' || campo === 'valor_unitario') {
    return CRITERIO_DOCUMENTAL;
  }
  return null;
}

function divergenciaDoCampo(
  linha: Pick<
    DoubleCheckInComparativoLinha,
    'divergQtde' | 'divergValorUnitario' | 'divergIpi' | 'divergCondicaoPagamento'
  >,
  campo: DoubleCheckInCampoComparativo
): boolean {
  if (campo === 'qtde') return linha.divergQtde;
  if (campo === 'valor_unitario') return linha.divergValorUnitario;
  if (campo === 'ipi') return linha.divergIpi;
  if (campo === 'condicao_pagamento') return linha.divergCondicaoPagamento;
  return false;
}

type DecisaoConferencia = Pick<
  DoubleCheckInComparativoDecisaoRow,
  | 'idItemDocumentoEstoque'
  | 'idItemPedidoCompra'
  | 'campo'
  | 'decisao'
  | 'vigente'
  | 'justificativaCodigo'
>;

/** Critérios de divergência real aceitos no Double Check, na ordem da tela. */
export function camposProblemaDaConferencia(
  linhas: DoubleCheckInComparativoLinha[],
  decisoes: DecisaoConferencia[]
): DoubleCheckInCampoComparativo[] {
  const campos = new Set<DoubleCheckInCampoComparativo>();
  for (const decisao of decisoes) {
    if (decisao.vigente === false || decisao.decisao !== 'aceita') continue;
    const linha = linhas.find(
      (item) =>
        item.idItemDocumentoEstoque === decisao.idItemDocumentoEstoque &&
        item.idItemPedidoCompra === decisao.idItemPedidoCompra
    );
    if (!linha || !divergenciaDoCampo(linha, decisao.campo)) continue;
    const natureza = classificarNaturezaDivergencia({
      linha,
      campo: decisao.campo,
      justificativaCodigo: decisao.justificativaCodigo,
    });
    if (criterioAvaliacaoDoAceite(decisao.campo, natureza)) campos.add(decisao.campo);
  }
  return ORDEM_CAMPO_DIVERGENCIA.filter((campo) => campos.has(campo));
}

/** Critérios da avaliação a partir das divergências reais que foram aceitas. */
export function criteriosDaConferencia(
  linhas: DoubleCheckInComparativoLinha[],
  decisoes: DecisaoConferencia[]
): string[] {
  const criterios = new Set<string>();
  for (const campo of camposProblemaDaConferencia(linhas, decisoes)) {
    const criterio = criterioAvaliacaoDoAceite(campo, 'real');
    if (criterio) criterios.add(criterio);
  }
  return [...criterios];
}

function lerIds(valor: string | null | undefined): number[] {
  if (!valor) return [];
  try {
    const arr = JSON.parse(valor) as unknown;
    if (!Array.isArray(arr)) return [];
    return [...new Set(arr.map((n) => Math.trunc(Number(n))).filter((n) => Number.isFinite(n) && n > 0))];
  } catch {
    return [];
  }
}

function ymdHojeSaoPaulo(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function mediaDasNotas(notas: Record<string, number>): number {
  const valores = Object.values(notas).filter((n) => Number.isFinite(n));
  if (valores.length === 0) return NOTA_NEGATIVA;
  const soma = valores.reduce((acc, n) => acc + n, 0);
  return Math.round((soma / valores.length) * 10) / 10;
}

export async function getDestinatariosAvaliacaoDoubleCheck(): Promise<{
  usuarioIds: number[];
  usuarios: UsuarioEmailAvaliacao[];
}> {
  const [row, usuarios] = await Promise.all([
    prisma.config.findUnique({ where: { key: KEY_EMAIL } }),
    prisma.usuario.findMany({
      where: { ativo: true },
      select: { id: true, login: true, nome: true, email: true },
      orderBy: [{ nome: 'asc' }, { login: 'asc' }],
    }),
  ]);
  return { usuarioIds: lerIds(row?.value), usuarios };
}

export async function setDestinatariosAvaliacaoDoubleCheck(usuarioIds: number[]): Promise<number[]> {
  const ativos = new Set(
    (
      await prisma.usuario.findMany({
        where: { ativo: true },
        select: { id: true },
      })
    ).map((u) => u.id)
  );
  const ids = lerIds(JSON.stringify(usuarioIds)).filter((id) => ativos.has(id));
  await prisma.config.upsert({
    where: { key: KEY_EMAIL },
    create: { key: KEY_EMAIL, value: JSON.stringify(ids) },
    update: { value: JSON.stringify(ids) },
  });
  return ids;
}

export type ResultadoAvaliacaoConferencia = {
  gerada: boolean;
  id: number | null;
  emailEnviado: boolean;
  aviso: string | null;
};

function notasIguais(atual: Record<string, number>, criterios: string[]): boolean {
  const chaves = Object.keys(atual);
  if (chaves.length !== criterios.length) return false;
  return criterios.every((criterio) => atual[criterio] === NOTA_NEGATIVA);
}

export async function listarIdsAvaliacaoDoubleCheck(idsDocumento: number[]): Promise<Map<number, number>> {
  const ids = [...new Set(idsDocumento.filter((id) => Number.isInteger(id) && id > 0))];
  const mapa = new Map<number, number>();
  if (ids.length === 0) return mapa;
  const rows = await prisma.sgqAvaliacaoFornecedor.findMany({
    where: { idDocumentoEstoque: { in: ids }, origem: 'double_check' },
    select: { id: true, idDocumentoEstoque: true },
  });
  for (const row of rows) {
    if (row.idDocumentoEstoque != null) mapa.set(row.idDocumentoEstoque, row.id);
  }
  return mapa;
}

export async function registrarAvaliacaoNaConferencia(params: {
  idDocumento: number;
  usuarioLogin: string;
  linhas: DoubleCheckInComparativoLinha[];
  decisoes: Array<
    Pick<
      DoubleCheckInComparativoDecisaoRow,
      | 'idItemDocumentoEstoque'
      | 'idItemPedidoCompra'
      | 'campo'
      | 'decisao'
      | 'vigente'
      | 'justificativaCodigo'
    >
  >;
}): Promise<ResultadoAvaliacaoConferencia> {
  const camposProblema = camposProblemaDaConferencia(params.linhas, params.decisoes);
  const criterios = criteriosDaConferencia(params.linhas, params.decisoes);
  if (criterios.length === 0) {
    return { gerada: false, id: null, emailEnviado: false, aviso: null };
  }

  const { documentos } = await queryCabecalhosDocumentosNomus([params.idDocumento]);
  const cab = documentos[0];
  const fornecedorId = cab?.idParceiro != null ? String(cab.idParceiro) : `doc-${params.idDocumento}`;
  const fornecedorNome = cab?.nomeParceiro?.trim() || 'Fornecedor não identificado';
  const numeroDocumento = cab?.numeroDocumentoFiscal?.trim() || cab?.numeroNfe?.trim() || String(params.idDocumento);
  const uid = `dc-aval-${params.idDocumento}`;
  const hoje = ymdHojeSaoPaulo();
  const notas: Record<string, number> = {};
  for (const criterio of criterios) notas[criterio] = NOTA_NEGATIVA;
  const observacoes = observacaoAvaliacaoConferencia(numeroDocumento, camposProblema);

  const existente = await prisma.sgqAvaliacaoFornecedor.findUnique({ where: { uid } });
  if (existente) {
    let notasAtuais: Record<string, number> = {};
    try {
      notasAtuais = JSON.parse(existente.notasJson) as Record<string, number>;
    } catch {
      notasAtuais = {};
    }
    if (notasIguais(notasAtuais, criterios)) {
      const email = await enviarEmailAvaliacao({
        fornecedorNome,
        numeroDocumento,
        idDocumento: params.idDocumento,
        idAvaliacao: existente.id,
        campos: camposProblema,
      });
      return {
        gerada: true,
        id: existente.id,
        emailEnviado: email.enviado,
        aviso: email.aviso,
      };
    }
  }

  const gravada = await prisma.sgqAvaliacaoFornecedor.upsert({
    where: { uid },
    create: {
      uid,
      fornecedorId,
      fornecedorNome,
      avaliadorLogin: params.usuarioLogin,
      dataReferencia: hoje,
      dataAvaliacao: hoje,
      numeroDocumento,
      fornecedorAprovado: false,
      notasJson: JSON.stringify(notas),
      media: mediaDasNotas(notas),
      observacoes,
      origem: 'double_check',
      idDocumentoEstoque: params.idDocumento,
    },
    update: {
      fornecedorId,
      fornecedorNome,
      avaliadorLogin: params.usuarioLogin,
      dataAvaliacao: hoje,
      numeroDocumento,
      fornecedorAprovado: false,
      notasJson: JSON.stringify(notas),
      media: mediaDasNotas(notas),
      observacoes,
      origem: 'double_check',
      idDocumentoEstoque: params.idDocumento,
    },
  });

  const email = await enviarEmailAvaliacao({
    fornecedorNome,
    numeroDocumento,
    idDocumento: params.idDocumento,
    idAvaliacao: gravada.id,
    campos: camposProblema,
  });

  return {
    gerada: true,
    id: gravada.id,
    emailEnviado: email.enviado,
    aviso: email.aviso,
  };
}

async function enviarEmailAvaliacao(params: {
  fornecedorNome: string;
  numeroDocumento: string;
  idDocumento: number;
  idAvaliacao: number;
  campos: DoubleCheckInCampoComparativo[];
}): Promise<{ enviado: boolean; aviso: string | null }> {
  const row = await prisma.config.findUnique({ where: { key: KEY_EMAIL } });
  const ids = lerIds(row?.value);
  if (ids.length === 0) {
    return {
      enviado: false,
      aviso: 'Avaliação gravada. Nenhum responsável de e-mail está configurado no Double Check.',
    };
  }
  const usuarios = await prisma.usuario.findMany({
    where: { id: { in: ids }, ativo: true },
    select: { email: true },
  });
  const para = [...new Set(usuarios.map((u) => u.email?.trim()).filter((e): e is string => Boolean(e)))];
  if (para.length === 0) {
    return {
      enviado: false,
      aviso: 'Avaliação gravada. Os responsáveis configurados não têm e-mail.',
    };
  }
  const email = montarEmailAvaliacaoFornecedor(params);
  try {
    await sendSystemEmail(prisma, {
      to: para,
      subject: email.subject,
      html: email.html,
      forcarEnvio: true,
    });
    return { enviado: true, aviso: `E-mail da avaliação enviado para ${para.join(', ')}.` };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { enviado: false, aviso: `Avaliação gravada. O e-mail não saiu: ${msg}` };
  }
}
