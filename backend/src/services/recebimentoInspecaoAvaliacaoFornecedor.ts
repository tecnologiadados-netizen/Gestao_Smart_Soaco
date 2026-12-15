/**
 * Avaliação negativa do fornecedor gerada ao concluir a inspeção com material reprovado.
 * Usa a mesma lista de e-mail do Double Check e força o envio no localhost.
 */

import { prisma } from '../config/prisma.js';
import { queryCabecalhosDocumentosNomus } from '../data/recebimentoNomusRepository.js';
import { sendSystemEmail } from './systemEmail.js';

const KEY_EMAIL = 'double_checkin.avaliacao.email.usuarios';
const NOTA_NEGATIVA = 1;

function escHtml(valor: string): string {
  return valor
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function ymdHojeSaoPaulo(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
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

export function montarEmailAvaliacaoInspecao(params: {
  fornecedorNome: string;
  numeroDocumento: string;
  idAvaliacao: number;
  itens: Array<{ descricao: string; qtdeReprovada: number }>;
}): { subject: string; html: string } {
  const fornecedor = escHtml(params.fornecedorNome);
  const nota = escHtml(params.numeroDocumento);
  const numeroAvaliacao = escHtml(String(params.idAvaliacao));
  const linhas = params.itens
    .map(
      (item) =>
        `<tr><td style="padding:7px 0 7px 14px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.4;color:#0f172a;border-left:3px solid #d97706;">${escHtml(item.descricao)} · ${escHtml(String(item.qtdeReprovada))} guardada</td></tr>`
    )
    .join('');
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
              <p style="margin:0 0 8px;font-size:12px;letter-spacing:0.06em;text-transform:uppercase;color:#b45309;font-weight:bold;">Inspeção de recebimento</p>
              <h1 style="margin:0;font-size:22px;line-height:1.3;color:#0f172a;font-weight:bold;">Avaliação negativa de fornecedor</h1>
              <p style="margin:10px 0 0;font-size:15px;line-height:1.4;color:#334155;">Nº <strong>${numeroAvaliacao}</strong> · Nota <strong>${nota}</strong></p>
            </td>
          </tr>
          <tr>
            <td style="padding:14px 28px 6px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.55;color:#334155;">
              A conclusão da inspeção da nota <strong>${nota}</strong> de <strong>${fornecedor}</strong> reprovou material. A quantidade reprovada fica guardada.
            </td>
          </tr>
          <tr>
            <td style="padding:8px 28px 22px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${linhas}</table>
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

export async function registrarAvaliacaoInspecaoReprovada(params: {
  idDocumento: number;
  usuarioLogin: string;
  itens: Array<{ descricao: string; qtdeReprovada: number }>;
}): Promise<{ aviso: string | null }> {
  if (params.itens.length === 0) return { aviso: null };
  const { documentos } = await queryCabecalhosDocumentosNomus([params.idDocumento]);
  const cab = documentos[0];
  const fornecedorId = cab?.idParceiro != null ? String(cab.idParceiro) : `doc-${params.idDocumento}`;
  const fornecedorNome = cab?.nomeParceiro?.trim() || 'Fornecedor não identificado';
  const numeroDocumento = cab?.numeroDocumentoFiscal?.trim() || cab?.numeroNfe?.trim() || String(params.idDocumento);
  const uid = `insp-aval-${params.idDocumento}`;
  const hoje = ymdHojeSaoPaulo();
  const notas = { qualidade: NOTA_NEGATIVA };
  const observacoes = params.itens
    .map((item) => `${item.descricao}: ${item.qtdeReprovada} guardada`)
    .join(' · ');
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
      media: NOTA_NEGATIVA,
      observacoes,
      origem: 'inspecao_recebimento',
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
      media: NOTA_NEGATIVA,
      observacoes,
      origem: 'inspecao_recebimento',
      idDocumentoEstoque: params.idDocumento,
    },
  });
  const email = montarEmailAvaliacaoInspecao({
    fornecedorNome,
    numeroDocumento,
    idAvaliacao: gravada.id,
    itens: params.itens,
  });
  const row = await prisma.config.findUnique({ where: { key: KEY_EMAIL } });
  const ids = lerIds(row?.value);
  if (ids.length === 0) {
    return { aviso: 'Avaliação gravada. Nenhum responsável de e-mail está configurado no Double Check.' };
  }
  const usuarios = await prisma.usuario.findMany({
    where: { id: { in: ids }, ativo: true },
    select: { email: true },
  });
  const para = [...new Set(usuarios.map((u) => u.email?.trim()).filter((e): e is string => Boolean(e)))];
  if (para.length === 0) {
    return { aviso: 'Avaliação gravada. Os responsáveis configurados não têm e-mail.' };
  }
  try {
    await sendSystemEmail(prisma, {
      to: para,
      subject: email.subject,
      html: email.html,
      forcarEnvio: true,
    });
    return { aviso: `E-mail da avaliação enviado para ${para.join(', ')}.` };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { aviso: `Avaliação gravada. O e-mail não saiu: ${msg}` };
  }
}
