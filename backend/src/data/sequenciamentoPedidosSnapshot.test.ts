import { describe, expect, it } from 'vitest';
import { extrairPedidosDoPayload } from './sequenciamentoPedidosSnapshot.js';

describe('extrairPedidosDoPayload', () => {
  it('lê PD, emissão e cliente e ignora repetição do mesmo pedido', () => {
    const payload = JSON.stringify({
      linhas: [
        { PD: 'PD 10', Emissao: '2026-01-02T03:00:00.000Z', Cliente: 'Alfa' },
        { PD: 'PD 10', Emissao: '2026-01-02T03:00:00.000Z', Cliente: 'Alfa' },
        { PD: 'PD 11', Emissao: '2026-03-01T03:00:00.000Z', Cliente: 'Beta "Norte"' },
      ],
    });
    expect(extrairPedidosDoPayload(payload)).toEqual([
      { nome: 'PD 10', emissao: '2026-01-02', cliente: 'Alfa' },
      { nome: 'PD 11', emissao: '2026-03-01', cliente: 'Beta "Norte"' },
    ]);
  });

  it('ignora PD vazio e ainda encontra o pedido se a ordem dos campos mudar', () => {
    const payload = JSON.stringify({
      linhas: [
        { Cliente: 'Só cliente', PD: '—' },
        { Cliente: 'Gama', Emissao: '2026-05-01', PD: 'PD 20' },
      ],
    });
    expect(extrairPedidosDoPayload(payload)).toEqual([
      { nome: 'PD 20', emissao: '', cliente: '' },
    ]);
  });
});
