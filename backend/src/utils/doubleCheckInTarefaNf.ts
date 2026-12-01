import { ehTipoPreEntrada } from '../data/recebimentoNomusRepository.js';

/** Dígitos da NF, sem zeros à esquerda. Vazio quando não há número. */
export function normalizarNumeroNf(valor: string | null | undefined): string {
  const digitos = String(valor ?? '').replace(/\D/g, '').replace(/^0+/, '');
  return digitos;
}

/** `geraAgendamentoFinanceiro = 0` não gera contas a pagar. Ausente conta como gera. */
export function flagConfereComOrientacao(
  gerarContasPagar: boolean,
  geraAgendamentoFinanceiro: number
): boolean {
  const naoGera = geraAgendamentoFinanceiro === 0;
  return gerarContasPagar ? !naoGera : naoGera;
}

export function mensagemBloqueioTarefaFinanceira(gerarContasPagar: boolean): string {
  return gerarContasPagar
    ? 'O financeiro orientou gerar contas a pagar. A flag do documento está desmarcada. A conferência só fecha quando a flag estiver de acordo.'
    : 'O financeiro orientou não gerar contas a pagar. A flag do documento ainda gera contas a pagar. A conferência só fecha quando a flag estiver de acordo.';
}

/**
 * A pré-entrada carrega a orientação. A entrada efetivada só carrega quando
 * não existe outra pré-entrada da mesma NF.
 */
export function documentoCarregaTarefaFinanceira(input: {
  idTipoMovimentacao: number | null;
  existeOutraPreEntradaDaMesmaNf: boolean;
}): boolean {
  if (ehTipoPreEntrada(input.idTipoMovimentacao)) return true;
  return !input.existeOutraPreEntradaDaMesmaNf;
}
