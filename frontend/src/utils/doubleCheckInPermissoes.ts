import { PERMISSOES, type CodigoPermissao } from '../config/permissoes';

type HasPermission = (codigo: CodigoPermissao) => boolean;

/** Acesso à tela Double Check NFe (isolado de Compras geral). */
export const PERMISSOES_ACESSO_DOUBLE_CHECKIN: CodigoPermissao[] = [
  PERMISSOES.COMPRAS_DOUBLE_CHECKIN,
];

/** Ver ou criar tarefas, sem abrir a conferência. */
export const PERMISSOES_ACESSO_TAREFAS_DOUBLE_CHECKIN: CodigoPermissao[] = [
  PERMISSOES.COMPRAS_DOUBLE_CHECKIN_TAREFAS_VER,
  PERMISSOES.COMPRAS_DOUBLE_CHECKIN_TAREFAS_CRIAR,
];

export function podeAcessarDoubleCheckIn(hasPermission: HasPermission): boolean {
  return PERMISSOES_ACESSO_DOUBLE_CHECKIN.some((p) => hasPermission(p));
}

export function podeAcessarTarefasDoubleCheck(hasPermission: HasPermission): boolean {
  return PERMISSOES_ACESSO_TAREFAS_DOUBLE_CHECKIN.some((p) => hasPermission(p));
}

/** Exibe o menu Compras se tiver Compras geral ou alguma tela isolada do setor. */
export function podeVerMenuCompras(hasPermission: HasPermission): boolean {
  return (
    hasPermission(PERMISSOES.COMPRAS_VER) ||
    podeAcessarDoubleCheckIn(hasPermission) ||
    podeAcessarTarefasDoubleCheck(hasPermission) ||
    hasPermission(PERMISSOES.COMPRAS_MATERIAIS_CHEGAR_VER) ||
    hasPermission(PERMISSOES.COMPRAS_SOLICITACOES_VER)
  );
}
