import type { PrismaClient } from '@prisma/client';
import { sendSystemEmail } from './systemEmail.js';

export type LinhaEmailTarefa = {
  numeroNf: string;
  nomeFornecedor: string | null;
  valorTotal: number | null;
  gerarContasPagar: boolean;
  observacao: string | null;
};

function moeda(valor: number | null): string {
  if (valor == null || !Number.isFinite(valor)) return '—';
  const negativo = valor < 0;
  const [inteiro, cents] = Math.abs(valor).toFixed(2).split('.');
  const milhar = inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${negativo ? '-' : ''}R$ ${milhar},${cents}`;
}

function esc(valor: string): string {
  return valor
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function dataBr(agora: Date): string {
  return agora.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
}

export function montarHtmlTarefaFinanceira(input: {
  criadoPor: string;
  quando: Date;
  itens: LinhaEmailTarefa[];
}): { subject: string; html: string } {
  const linhas = input.itens
    .map((item) => {
      const decisao = item.gerarContasPagar ? 'Sim' : 'Não';
      const obs = item.observacao?.trim() ? esc(item.observacao.trim()) : '—';
      const fornecedor = item.nomeFornecedor?.trim() ? esc(item.nomeFornecedor.trim()) : '—';
      return `<tr><td>${esc(item.numeroNf)}</td><td>${fornecedor}</td><td>${esc(moeda(item.valorTotal))}</td><td>${decisao}</td><td>${obs}</td></tr>`;
    })
    .join('');
  const subject = 'Double Check — orientação de contas a pagar';
  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<body style="font-family:Arial,sans-serif;color:#0f172a;line-height:1.45">
  <p>Esta é a orientação do financeiro para a entrada da nota. Quem for dar a pré-entrada deve gerar ou não contas a pagar conforme a tabela.</p>
  <p><strong>Enviado por</strong> ${esc(input.criadoPor)} em ${esc(dataBr(input.quando))}.</p>
  <table cellpadding="8" cellspacing="0" style="border-collapse:collapse;width:100%;max-width:860px">
    <thead>
      <tr style="background:#f1f5f9;text-align:left">
        <th style="border:1px solid #cbd5e1">Nota fiscal</th>
        <th style="border:1px solid #cbd5e1">Fornecedor</th>
        <th style="border:1px solid #cbd5e1">Valor total</th>
        <th style="border:1px solid #cbd5e1">Gerar contas a pagar</th>
        <th style="border:1px solid #cbd5e1">Observação</th>
      </tr>
    </thead>
    <tbody>${linhas}</tbody>
  </table>
  <p style="color:#475569;font-size:13px">A tarefa fica pendente no Double Check até a conferência da pré-entrada, e só fecha se a flag do documento estiver de acordo com esta orientação.</p>
</body>
</html>`;
  return { subject, html };
}

export async function enviarEmailTarefaFinanceira(
  prisma: PrismaClient,
  input: {
    para: string[];
    copia?: string[];
    criadoPor: string;
    quando: Date;
    itens: LinhaEmailTarefa[];
  }
): Promise<void> {
  const { subject, html } = montarHtmlTarefaFinanceira(input);
  const copia = (input.copia ?? []).filter((email) => email && !input.para.includes(email));
  await sendSystemEmail(prisma, {
    to: input.para,
    cc: copia.length > 0 ? copia : undefined,
    subject,
    html,
  });
}
