import { describe, expect, it } from 'vitest';
import { filtrarNotificacoesNaoVistas, resumoNotificacoes } from './notificacoesMenuVistas';

const ITENS = [
  { path: '/financeiro/crm', resumo: '2 pendências de crédito sem ação', chave: '/financeiro/crm:2:0' },
  { path: '/qualidade/calibracoes', resumo: '3 equipamentos com calibração ou verificação pendente', chave: '/qualidade/calibracoes:3' },
];

describe('notificacoesMenuVistas', () => {
  it('esconde a pendência depois que a mesma chave foi vista', () => {
    const visiveis = filtrarNotificacoesNaoVistas(ITENS, {
      '/financeiro/crm': '/financeiro/crm:2:0',
    });
    expect(visiveis.map((i) => i.path)).toEqual(['/qualidade/calibracoes']);
  });

  it('volta a mostrar quando a chave da pendência muda', () => {
    const visiveis = filtrarNotificacoesNaoVistas(ITENS, {
      '/financeiro/crm': '/financeiro/crm:1:0',
    });
    expect(visiveis.map((i) => i.path)).toContain('/financeiro/crm');
  });

  it('junta os resumos das telas do grupo', () => {
    expect(resumoNotificacoes(ITENS, (path) => path.startsWith('/qualidade/'))).toBe(
      '3 equipamentos com calibração ou verificação pendente',
    );
  });
});
