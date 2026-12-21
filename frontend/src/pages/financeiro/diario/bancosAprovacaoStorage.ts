/**
 * Persistência do campo BANCO na aprovação do Diário.
 * Mantém os valores até a próxima aprovação enviada (substituídos no Aprovar).
 */
const STORAGE_KEY = 'financeiro.diario.bancos-aprovacao.v1';

function normalizarBanco(valor: string): string {
  return valor.trim().toLocaleUpperCase('pt-BR');
}

export function chaveBancoAprovacao(origem: string, codigo: number | string): string {
  return `${origem}:${codigo}`;
}

export function lerBancosAprovacaoSalvos(): Record<string, string> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const saida: Record<string, string> = {};
    for (const [chave, valor] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof valor !== 'string') continue;
      const banco = normalizarBanco(valor);
      if (banco) saida[chave] = banco;
    }
    return saida;
  } catch {
    return {};
  }
}

export function salvarBancosAprovacao(mapa: Record<string, string>): void {
  try {
    const limpo: Record<string, string> = {};
    for (const [chave, valor] of Object.entries(mapa)) {
      const banco = normalizarBanco(valor);
      if (banco) limpo[chave] = banco;
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(limpo));
  } catch {
    // navegador sem localStorage / quota
  }
}

/** Atualiza um banco sem apagar os demais (grades principal e vencidos compartilham o storage). */
export function atualizarBancoAprovacaoSalvo(chave: string, banco: string): void {
  const atual = lerBancosAprovacaoSalvos();
  const normalizado = normalizarBanco(banco);
  if (normalizado) atual[chave] = normalizado;
  else delete atual[chave];
  salvarBancosAprovacao(atual);
}

/** Nova aprovação enviada: substitui o mapa salvo pelos bancos deste lote. */
export function substituirBancosAprovacaoSalvos(
  itens: Array<{ origem: string; codigo: number; banco: string }>,
): void {
  const mapa: Record<string, string> = {};
  for (const item of itens) {
    const banco = normalizarBanco(item.banco);
    if (!banco) continue;
    mapa[chaveBancoAprovacao(item.origem, item.codigo)] = banco;
  }
  salvarBancosAprovacao(mapa);
}
