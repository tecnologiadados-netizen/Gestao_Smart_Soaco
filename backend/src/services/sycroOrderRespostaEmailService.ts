import { prisma } from '../config/prisma.js';
import { resolveAppBaseUrl } from '../config/appBaseUrl.js';
import { buildSystemEmailHtml } from './emailHtmlTemplate.js';
import { sendSystemEmail } from './systemEmail.js';

export type SycroOrderRespostaEmailInput = {
  orderId: number;
  orderNumber: string;
  responderUserId: number | null;
  responderName: string;
  replyText: string;
  parentHistory: {
    id: number;
    user_id: number | null;
    user_name: string | null;
    observation: string | null;
    created_at: Date;
  };
};

function truncarPrevia(texto: string | null | undefined, maxLen: number): string {
  const limpo = (texto ?? '').replace(/\s+/g, ' ').trim();
  if (!limpo) return '—';
  if (limpo.length <= maxLen) return limpo;
  return `${limpo.slice(0, maxLen - 1).trimEnd()}…`;
}

function formatarDataHoraBr(date: Date): string {
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Sao_Paulo',
  }).format(date);
}

/**
 * Envia e-mail ao autor do comentário respondido na Comunicação PD,
 * informando que recebeu uma resposta e trazendo uma prévia.
 * Não lança erro para o chamador (disparo assíncrono / best-effort).
 */
export async function enviarEmailRespostaComentarioSycroOrder(
  input: SycroOrderRespostaEmailInput
): Promise<void> {
  const parentUserId = input.parentHistory.user_id;
  if (!parentUserId) return;
  if (input.responderUserId && parentUserId === input.responderUserId) return;

  try {
    const destinatario = await prisma.usuario.findUnique({
      where: { id: parentUserId },
      select: { id: true, nome: true, email: true, ativo: true },
    });
    if (!destinatario || !destinatario.ativo) return;

    const email = (destinatario.email ?? '').trim().toLowerCase();
    if (!email || !email.includes('@')) return;

    const destinatarioNome = (destinatario.nome ?? input.parentHistory.user_name ?? 'Usuário').trim();
    const orderNumber = (input.orderNumber || `#${input.orderId}`).trim();
    const previaOriginal = truncarPrevia(input.parentHistory.observation, 300);
    const previaResposta = truncarPrevia(input.replyText, 500);
    const dataHora = formatarDataHoraBr(new Date());
    const baseUrl = resolveAppBaseUrl();
    const linkTela = `${baseUrl}/pedidos/sycroorder`;

    const subject = `Comunicação PD — Nova resposta no seu comentário (${orderNumber})`;
    const html = buildSystemEmailHtml({
      badge: 'Comunicação PD',
      title: `Nova resposta no card ${orderNumber}`,
      subtitle: `${input.responderName} respondeu ao seu comentário`,
      greeting: `Olá, ${destinatarioNome}!`,
      intro: `O comentário que você registrou no card ${orderNumber} recebeu uma nova resposta na Comunicação PD.`,
      sections: [
        {
          heading: 'Detalhes da resposta',
          rows: [
            { label: 'Pedido', value: orderNumber },
            { label: 'Respondido por', value: input.responderName },
            { label: 'Data/hora', value: dataHora },
          ],
        },
        {
          heading: 'Seu comentário original',
          rows: [{ label: 'Prévia', value: previaOriginal }],
        },
        {
          heading: 'Prévia da resposta',
          rows: [{ label: 'Resposta', value: previaResposta }],
        },
      ],
      cta: {
        label: 'Abrir Comunicação PD',
        href: linkTela,
      },
      footerNote:
        'Caso você responda a este comentário na Comunicação PD, o autor da resposta também será notificado por e-mail.',
    });

    await sendSystemEmail(prisma, {
      to: email,
      subject,
      html,
    });
  } catch (err) {
    console.error('[sycroOrderRespostaEmailService] Falha ao enviar e-mail de resposta de comentário:', err);
  }
}
