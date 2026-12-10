/**
 * E-mail da conferência às cegas quando qualquer quantidade diverge.
 * Os destinatários são escolhidos na tela do conferente.
 */

import { prisma } from '../config/prisma.js';
import { sendSystemEmail } from './systemEmail.js';

const KEY_EMAIL = 'recebimento.digitacao.qualidade.email.usuarios';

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

function escHtml(valor: string): string {
  return valor
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function usuarioNaListaEmailQualidade(usuarioId: number): Promise<boolean> {
  const row = await prisma.config.findUnique({ where: { key: KEY_EMAIL } });
  return lerIds(row?.value).includes(usuarioId);
}

export async function listarDestinatariosQualidadeConferencia(): Promise<{
  ids: number[];
  usuarios: { id: number; nome: string | null; login: string; email: string | null }[];
}> {
  const [row, usuarios] = await Promise.all([
    prisma.config.findUnique({ where: { key: KEY_EMAIL } }),
    prisma.usuario.findMany({
      where: { ativo: true },
      select: { id: true, nome: true, login: true, email: true },
      orderBy: [{ nome: 'asc' }, { login: 'asc' }],
    }),
  ]);
  return { ids: lerIds(row?.value), usuarios };
}

export async function setDestinatariosQualidadeConferencia(usuarioIds: number[]): Promise<number[]> {
  const ativos = new Set(
    (await prisma.usuario.findMany({ where: { ativo: true }, select: { id: true } })).map((u) => u.id)
  );
  const ids = lerIds(JSON.stringify(usuarioIds)).filter((id) => ativos.has(id));
  await prisma.config.upsert({
    where: { key: KEY_EMAIL },
    create: { key: KEY_EMAIL, value: JSON.stringify(ids) },
    update: { value: JSON.stringify(ids) },
  });
  return ids;
}

export async function enviarEmailDivergenciaQualidade(params: {
  numeroDocumento: string;
  fornecedorNome: string;
  idDocumento: number;
}): Promise<{ enviado: boolean; aviso: string | null }> {
  const row = await prisma.config.findUnique({ where: { key: KEY_EMAIL } });
  const ids = lerIds(row?.value);
  if (ids.length === 0) {
    return {
      enviado: false,
      aviso: 'Nenhum destinatário de e-mail está configurado na digitação da conferência.',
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
      aviso: 'Os destinatários configurados não têm e-mail.',
    };
  }
  const nota = escHtml(params.numeroDocumento);
  const fornecedor = escHtml(params.fornecedorNome);
  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<body style="margin:0;padding:0;background:#f1f5f9;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="width:560px;max-width:560px;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
        <tr><td style="background:#0b0b0b;padding:22px 28px;">
          <img src="cid:soaco-email-logo" alt="Só Aço" width="168" style="display:block;border:0;width:168px;height:auto;" />
        </td></tr>
        <tr><td style="background:#d97706;height:4px;font-size:0;line-height:0;">&nbsp;</td></tr>
        <tr><td style="padding:26px 28px 8px;font-family:Arial,Helvetica,sans-serif;">
          <p style="margin:0 0 8px;font-size:12px;letter-spacing:0.06em;text-transform:uppercase;color:#b45309;font-weight:bold;">Conferência às cegas</p>
          <h1 style="margin:0;font-size:22px;line-height:1.3;color:#0f172a;">Divergência de quantidade</h1>
        </td></tr>
        <tr><td style="padding:14px 28px 8px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.55;color:#334155;">
          A conferência da nota <strong>${nota}</strong> de <strong>${fornecedor}</strong> encontrou diferença de quantidade. A linha está na Gestão Mesa para a Qualidade vincular uma RNC e levar o caso ao setor de compras.
        </td></tr>
        <tr><td style="padding:8px 28px 26px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;">
            <tr>
              <td style="padding:12px 16px;font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#64748b;width:140px;">Nota</td>
              <td style="padding:12px 16px;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#0f172a;font-weight:bold;">${nota}</td>
            </tr>
            <tr>
              <td style="padding:0 16px 14px;font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#64748b;">Fornecedor</td>
              <td style="padding:0 16px 14px;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#0f172a;">${fornecedor}</td>
            </tr>
          </table>
        </td></tr>
        <tr><td style="padding:14px 28px;background:#f8fafc;border-top:1px solid #e2e8f0;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.45;color:#64748b;">
          Gestão Smart · Só Aço<br />Abra a mesma linha na Gestão Mesa e vincule uma RNC em aberto ou em andamento.
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
  try {
    await sendSystemEmail(prisma, {
      to: para,
      subject: `Divergência de quantidade — NF ${params.numeroDocumento}`,
      html,
      forcarEnvio: true,
    });
    return { enviado: true, aviso: `E-mail enviado para ${para.join(', ')}.` };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { enviado: false, aviso: `A linha foi para a Qualidade. O e-mail não saiu: ${msg}` };
  }
}
