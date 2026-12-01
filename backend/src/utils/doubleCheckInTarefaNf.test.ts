import { describe, expect, it } from 'vitest';
import {
  documentoCarregaTarefaFinanceira,
  flagConfereComOrientacao,
  mensagemBloqueioTarefaFinanceira,
  normalizarNumeroNf,
} from './doubleCheckInTarefaNf';

describe('normalizarNumeroNf', () => {
  it('ignora texto, espaços e zeros à esquerda', () => {
    expect(normalizarNumeroNf(' NF 00012345 ')).toBe('12345');
    expect(normalizarNumeroNf('00012345')).toBe('12345');
    expect(normalizarNumeroNf('')).toBe('');
    expect(normalizarNumeroNf(null)).toBe('');
  });
});

describe('flag da tarefa financeira', () => {
  it('exige a flag desmarcada quando o financeiro disse para não gerar', () => {
    expect(flagConfereComOrientacao(false, 0)).toBe(true);
    expect(flagConfereComOrientacao(false, 1)).toBe(false);
  });

  it('exige a flag marcada quando o financeiro disse para gerar', () => {
    expect(flagConfereComOrientacao(true, 1)).toBe(true);
    expect(flagConfereComOrientacao(true, 0)).toBe(false);
  });

  it('explica o desencontro', () => {
    expect(mensagemBloqueioTarefaFinanceira(false)).toContain('não gerar');
    expect(mensagemBloqueioTarefaFinanceira(true)).toContain('gerar contas a pagar');
  });
});

describe('documento que carrega a tarefa', () => {
  it('a pré-entrada carrega mesmo quando existe outra pré-entrada', () => {
    expect(
      documentoCarregaTarefaFinanceira({
        idTipoMovimentacao: 46,
        existeOutraPreEntradaDaMesmaNf: true,
      })
    ).toBe(true);
    expect(
      documentoCarregaTarefaFinanceira({
        idTipoMovimentacao: 189,
        existeOutraPreEntradaDaMesmaNf: false,
      })
    ).toBe(true);
  });

  it('a entrada efetivada só carrega se não houver pré-entrada da mesma NF', () => {
    expect(
      documentoCarregaTarefaFinanceira({
        idTipoMovimentacao: 11,
        existeOutraPreEntradaDaMesmaNf: true,
      })
    ).toBe(false);
    expect(
      documentoCarregaTarefaFinanceira({
        idTipoMovimentacao: 11,
        existeOutraPreEntradaDaMesmaNf: false,
      })
    ).toBe(true);
  });
});
