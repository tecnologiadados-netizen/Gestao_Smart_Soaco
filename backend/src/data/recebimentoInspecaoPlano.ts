export type ModoInspecao = 'numero' | 'escolha' | 'sim_nao' | 'texto';

export type CriterioInspecaoPlano = {
  idCaracteristica: number;
  nome: string;
  ajuda: string;
  modo: ModoInspecao;
  unidade: string | null;
  opcoes: string[];
  obrigatoria: boolean;
  minimo: number | null;
  maximo: number | null;
  esperadoNumero: number | null;
  esperadoTexto: string | null;
};

export type LinhaPlanoInspecao = {
  idProduto: number;
  idRoteiro: number;
  idRoteiroPadrao: number | null;
  idCaracteristica: number;
  nome: string;
  tipoEspecificacao: number;
  valorDesejado: string | null;
  tolerancia: unknown;
  toleranciaInferior: unknown;
  toleranciaSuperior: unknown;
  faixaPropria: boolean;
  valorMinimo: unknown;
  valorMaximo: unknown;
  unidade: string | null;
  obrigatoria: boolean;
  qtdeAmostras: number | null;
};

export type RespostaInspecaoSalva = {
  valorEncontrado: string | null;
  conforme: boolean | null;
};

const fmtNum = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 4 });

export function numeroInspecao(valor: unknown): number | null {
  if (valor == null || valor === '') return null;
  if (typeof valor === 'number') return Number.isFinite(valor) ? valor : null;
  const n = Number(String(valor).trim().replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

function textoUnidade(unidade: string | null): string {
  const u = unidade?.trim();
  return u ? ` ${u}` : '';
}

function fmt(n: number): string {
  return fmtNum.format(n);
}

function quaseIgual(a: number, b: number): boolean {
  return Math.abs(a - b) <= 0.0001;
}

function dentro(valor: number, minimo: number | null, maximo: number | null): boolean {
  if (minimo != null && valor < minimo && !quaseIgual(valor, minimo)) return false;
  if (maximo != null && valor > maximo && !quaseIgual(valor, maximo)) return false;
  return minimo != null || maximo != null;
}

export function escolherLinhasDoRoteiro(linhas: LinhaPlanoInspecao[]): LinhaPlanoInspecao[] {
  if (linhas.length === 0) return [];
  const padrao = linhas.find((l) => l.idRoteiroPadrao != null)?.idRoteiroPadrao ?? null;
  if (padrao != null) {
    const doPadrao = linhas.filter((l) => l.idRoteiro === padrao);
    if (doPadrao.length > 0) return doPadrao;
  }
  const menor = Math.min(...linhas.map((l) => l.idRoteiro));
  return linhas.filter((l) => l.idRoteiro === menor);
}

export function montarCriterio(linha: LinhaPlanoInspecao, opcoes: string[]): CriterioInspecaoPlano {
  const nome = linha.nome.trim();
  const unidade = linha.unidade?.trim() || null;
  const un = textoUnidade(unidade);
  const desejadoNum = numeroInspecao(linha.valorDesejado);
  const desejadoTexto = linha.valorDesejado?.trim() || null;
  const minimo = numeroInspecao(linha.valorMinimo);
  const maximo = numeroInspecao(linha.valorMaximo);
  const tolerancia = numeroInspecao(linha.tolerancia);
  const tolInf = numeroInspecao(linha.toleranciaInferior);
  const tolSup = numeroInspecao(linha.toleranciaSuperior);
  const amostras =
    linha.qtdeAmostras != null && linha.qtdeAmostras > 1
      ? ` O plano pede ${linha.qtdeAmostras} amostras. Registre o resultado que representa o lote.`
      : '';
  const base = {
    idCaracteristica: linha.idCaracteristica,
    nome,
    unidade,
    opcoes,
    obrigatoria: linha.obrigatoria,
    minimo: null as number | null,
    maximo: null as number | null,
    esperadoNumero: null as number | null,
    esperadoTexto: desejadoTexto,
  };

  if (opcoes.length > 0 && linha.tipoEspecificacao !== 2 && linha.tipoEspecificacao !== 3 && linha.tipoEspecificacao !== 4) {
    return {
      ...base,
      modo: 'escolha',
      ajuda: `Escolha o que você encontrou em ${nome}.${amostras}`,
    };
  }

  if (linha.tipoEspecificacao === 6) {
    return {
      ...base,
      modo: 'sim_nao',
      ajuda: `Diga se ${nome} está conforme.${amostras}`,
    };
  }

  if (linha.tipoEspecificacao === 2 && maximo != null) {
    return {
      ...base,
      modo: 'numero',
      maximo,
      ajuda: `Informe o valor encontrado. Ele precisa ser de no máximo ${fmt(maximo)}${un}.${amostras}`,
    };
  }

  if (linha.tipoEspecificacao === 3 && (minimo != null || maximo != null)) {
    const ajuda =
      minimo != null && maximo != null
        ? `O valor precisa ficar entre ${fmt(minimo)} e ${fmt(maximo)}${un}.`
        : minimo != null
          ? `O valor precisa ser de no mínimo ${fmt(minimo)}${un}.`
          : `O valor precisa ser de no máximo ${fmt(maximo)}${un}.`;
    return { ...base, modo: 'numero', minimo, maximo, ajuda: `${ajuda}${amostras}` };
  }

  if (linha.tipoEspecificacao === 4 && desejadoNum != null) {
    let min = desejadoNum;
    let max = desejadoNum;
    let ajuda = `O esperado é ${fmt(desejadoNum)}${un}.`;
    if (linha.faixaPropria && tolInf != null && tolSup != null) {
      min = desejadoNum - tolInf;
      max = desejadoNum + tolSup;
      ajuda = `O esperado é ${fmt(desejadoNum)}${un}. Pode ficar até ${fmt(tolInf)} abaixo ou ${fmt(tolSup)} acima.`;
    } else if (tolerancia != null) {
      min = desejadoNum - tolerancia;
      max = desejadoNum + tolerancia;
      ajuda = `O esperado é ${fmt(desejadoNum)}${un}, com tolerância de ${fmt(tolerancia)} para mais ou para menos.`;
    }
    return {
      ...base,
      modo: 'numero',
      minimo: min,
      maximo: max,
      esperadoNumero: desejadoNum,
      ajuda: `${ajuda}${amostras}`,
    };
  }

  if (linha.tipoEspecificacao === 5 && desejadoNum != null) {
    return {
      ...base,
      modo: 'numero',
      minimo: desejadoNum,
      maximo: desejadoNum,
      esperadoNumero: desejadoNum,
      ajuda: `O esperado é ${fmt(desejadoNum)}${un}.${amostras}`,
    };
  }

  if (linha.tipoEspecificacao === 5 && desejadoTexto) {
    return {
      ...base,
      modo: 'texto',
      ajuda: `O esperado é ${desejadoTexto}. Informe o que você encontrou.${amostras}`,
    };
  }

  return {
    ...base,
    modo: 'sim_nao',
    ajuda: `Diga se ${nome} está conforme.${amostras}`,
  };
}

export const AVALIACOES_FINAIS = ['aprovado', 'ressalva', 'reprovado'] as const;
export type AvaliacaoFinalCodigo = (typeof AVALIACOES_FINAIS)[number];

/** Nenhum não conforme aprova. Até metade é ressalva. Acima da metade reprova. */
export function sugerirAvaliacaoFinal(total: number, naoConformes: number): AvaliacaoFinalCodigo | null {
  if (!Number.isInteger(total) || total <= 0 || !Number.isInteger(naoConformes) || naoConformes < 0) return null;
  if (naoConformes === 0) return 'aprovado';
  if (naoConformes * 2 <= total) return 'ressalva';
  return 'reprovado';
}

export function avaliacaoFinalValida(valor: string): valor is AvaliacaoFinalCodigo {
  return (AVALIACOES_FINAIS as readonly string[]).includes(valor);
}

export function ehPrazoDeEntrega(nome: string): boolean {
  const texto = nome
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR')
    .trim();
  return texto === 'prazo de entrega';
}

export type PrazoEntregaCalculado = {
  dias: number;
  conforme: boolean;
  valorEncontrado: string;
  previsao: string;
  envio: string;
  toleranciaDias: number;
};

function dataYmd(valor: string): string | null {
  const texto = valor.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) return null;
  const [ano, mes, dia] = texto.split('-').map(Number);
  const prova = new Date(Date.UTC(ano, mes - 1, dia));
  if (prova.getUTCFullYear() !== ano || prova.getUTCMonth() !== mes - 1 || prova.getUTCDate() !== dia) return null;
  return texto;
}

function dataBr(ymd: string): string {
  const [ano, mes, dia] = ymd.split('-');
  return `${dia}/${mes}/${ano}`;
}

/** Dias de calendário de `previsao` até `envio`. Positivo: o envio é depois da previsão. */
export function diferencaDiasCalendario(envio: string, previsao: string): number {
  const [anoEnvio, mesEnvio, diaEnvio] = envio.split('-').map(Number);
  const [anoPrevisao, mesPrevisao, diaPrevisao] = previsao.split('-').map(Number);
  const a = Date.UTC(anoEnvio, mesEnvio - 1, diaEnvio);
  const b = Date.UTC(anoPrevisao, mesPrevisao - 1, diaPrevisao);
  return Math.round((a - b) / 86_400_000);
}

/**
 * O prazo não é digitado. A data em que a Mesa enviou ao conferente é comparada
 * com a previsão de entrega do pedido. Qualquer data antes da previsão é conforme.
 * Depois da previsão, só entra na tolerância cadastrada.
 */
export function avaliarPrazoEntrega(params: {
  dataPrevisao: string;
  dataEnvio: string;
  toleranciaDias: number;
}): PrazoEntregaCalculado | { erro: string } {
  const previsao = dataYmd(params.dataPrevisao);
  const envio = dataYmd(params.dataEnvio);
  if (!previsao || !envio) return { erro: 'Não foi possível ler as datas do prazo.' };
  const tolerancia = Math.round(params.toleranciaDias);
  if (!Number.isFinite(tolerancia) || tolerancia < 0) {
    return { erro: 'O cadastro do prazo não informa quantos dias de tolerância.' };
  }
  const dias = diferencaDiasCalendario(envio, previsao);
  const conforme = dias <= tolerancia;
  const distancia =
    dias === 0
      ? 'No dia da previsão'
      : dias > 0
        ? `${dias} ${dias === 1 ? 'dia' : 'dias'} depois da previsão`
        : `${Math.abs(dias)} ${Math.abs(dias) === 1 ? 'dia' : 'dias'} antes da previsão`;
  return {
    dias,
    conforme,
    valorEncontrado: `${distancia} · previsão ${dataBr(previsao)} · envio ${dataBr(envio)}`,
    previsao,
    envio,
    toleranciaDias: tolerancia,
  };
}

export function avaliarResposta(
  criterio: CriterioInspecaoPlano,
  entrada: { valor: string | null; conforme: boolean | null }
): { valorEncontrado: string; conforme: boolean } | { erro: string } {
  if (criterio.modo === 'sim_nao') {
    if (entrada.conforme == null) return { erro: `Diga se ${criterio.nome} está conforme.` };
    return {
      valorEncontrado: entrada.conforme ? 'Conforme' : 'Não conforme',
      conforme: entrada.conforme,
    };
  }

  if (criterio.modo === 'escolha') {
    const valor = entrada.valor?.trim() ?? '';
    if (!criterio.opcoes.includes(valor)) return { erro: `Escolha uma opção de ${criterio.nome}.` };
    if (entrada.conforme == null) return { erro: `Diga se ${criterio.nome} está conforme.` };
    return { valorEncontrado: valor, conforme: entrada.conforme };
  }

  const valor = entrada.valor?.trim() ?? '';
  if (!valor) return { erro: `Informe o que você encontrou em ${criterio.nome}.` };

  if (criterio.modo === 'texto') {
    const achado = valor.toLocaleLowerCase('pt-BR');
    const esperado = (criterio.esperadoTexto ?? '').trim().toLocaleLowerCase('pt-BR');
    return { valorEncontrado: valor, conforme: achado === esperado };
  }

  const numero = numeroInspecao(valor);
  if (numero == null) return { erro: `Informe um número em ${criterio.nome}.` };
  return {
    valorEncontrado: fmt(numero),
    conforme: dentro(numero, criterio.minimo, criterio.maximo),
  };
}

export function respostaInspecaoPreenchida(
  criterio: Pick<CriterioInspecaoPlano, 'modo'>,
  resposta: RespostaInspecaoSalva | undefined
): boolean {
  if (!resposta) return false;
  if (criterio.modo === 'sim_nao') return resposta.conforme != null;
  if (criterio.modo === 'escolha') {
    return Boolean(resposta.valorEncontrado?.trim()) && resposta.conforme != null;
  }
  return Boolean(resposta.valorEncontrado?.trim()) && resposta.conforme != null;
}
