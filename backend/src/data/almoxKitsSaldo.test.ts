import { describe, expect, it } from 'vitest';
import { aplicarLeituraNomus, baixaAtivaItem, deltaAposBase, kitsPossiveis, labelStatusSolicitacaoKit, qtdeTotalFilho, quantidadeAtivaProducao, saldoBaseGestao, saldoGestao, saldoGestaoKit, somarQtdeEmKit, statusSolicitacaoKit } from './almoxKitsSaldo.js';

describe('almoxKitsSaldo', () => {
  it('no corte inicial o Gestão parte do saldo Nomus', () => {
    expect(
      aplicarLeituraNomus({
        corteJaFeito: false,
        existente: null,
        saldoNomusAtual: 100,
      }),
    ).toEqual({ saldoInicial: 100, ultimoSaldoNomus: 100, entradasAposCorte: 0 });
  });

  it('entrada nova no Nomus soma no Gestão e queda no ERP não baixa', () => {
    const aposEntrada = aplicarLeituraNomus({
      corteJaFeito: true,
      existente: { saldoInicial: 100, ultimoSaldoNomus: 100, entradasAposCorte: 0 },
      saldoNomusAtual: 120,
    });
    expect(aposEntrada.entradasAposCorte).toBe(20);

    const aposQueda = aplicarLeituraNomus({
      corteJaFeito: true,
      existente: aposEntrada,
      saldoNomusAtual: 110,
    });
    expect(aposQueda.entradasAposCorte).toBe(20);
    expect(aposQueda.ultimoSaldoNomus).toBe(110);
  });

  it('saldo Gestão desconta só as baixas locais', () => {
    expect(saldoGestao({ saldoInicial: 100, entradasAposCorte: 20, saidasGestao: 30 })).toBe(90);
  });

  it('inventário troca a base do saldo Gestão pela quantidade inventariada', () => {
    expect(saldoBaseGestao({ saldoInicial: 40, saldoInventario: null })).toBe(40);
    expect(saldoBaseGestao({ saldoInicial: 40, saldoInventario: 7 })).toBe(7);
    expect(deltaAposBase(12, 10)).toBe(2);
    expect(
      saldoGestao({
        saldoInicial: saldoBaseGestao({ saldoInicial: 40, saldoInventario: 7 }),
        entradasAposCorte: 3,
        saidasGestao: deltaAposBase(12, 10),
      }),
    ).toBe(8);
  });

  it('estorno parcial deixa só a quantidade restante ativa', () => {
    expect(
      quantidadeAtivaProducao({ quantidade: 10, quantidadeEstornada: 3, estornada: false }),
    ).toBe(7);
    expect(
      baixaAtivaItem({
        quantidadeItem: 20,
        quantidadeKit: 10,
        quantidadeEstornada: 3,
        estornada: false,
      }),
    ).toBe(14);
    expect(
      quantidadeAtivaProducao({ quantidade: 10, quantidadeEstornada: 10, estornada: true }),
    ).toBe(0);
  });

  it('estoque do kit soma saldo inicial, entrada Nomus e apontamento ativo', () => {
    expect(saldoGestaoKit({ saldoInicial: 11, entradasAposCorte: 2, apontadoAtivo: 4 })).toBe(17);
  });

  it('saída ativa reduz o estoque do kit', () => {
    expect(
      saldoGestaoKit({ saldoInicial: 11, entradasAposCorte: 2, apontadoAtivo: 4, saidaAtiva: 3 }),
    ).toBe(14);
  });

  it('qtde em kit soma o componente dos kits em estoque e o total junta o saldo livre', () => {
    const emDoisKits = somarQtdeEmKit(somarQtdeEmKit(0, 10, 2), 3, 1);
    expect(emDoisKits).toBe(23);
    expect(somarQtdeEmKit(emDoisKits, 0, 4)).toBe(23);
    expect(qtdeTotalFilho(23, 7)).toBe(30);
  });

  it('solicitação fica pendente, parcial ou atendida conforme os kits baixados', () => {
    expect(statusSolicitacaoKit([])).toBe('pendente');
    expect(statusSolicitacaoKit([{ atendido: false }, { atendido: false }])).toBe('pendente');
    expect(statusSolicitacaoKit([{ atendido: true }, { atendido: false }])).toBe('parcial');
    expect(statusSolicitacaoKit([{ atendido: true }, { atendido: true }])).toBe('atendida');
    expect(labelStatusSolicitacaoKit('parcial')).toBe('Parcial');
    expect(labelStatusSolicitacaoKit('cancelada')).toBe('Cancelada');
  });

  it('kits possíveis respeitam o componente mais restrito', () => {
    expect(
      kitsPossiveis([
        { saldo: 20, qtdePorKit: 4 },
        { saldo: 7, qtdePorKit: 1 },
        { saldo: 0.2, qtdePorKit: 0.056 },
      ]),
    ).toBe(3);
  });
});
