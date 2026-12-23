/**
 * Escolhe o retrato congelado do link de evidência.
 * Link já gravado não acompanha a leitura atual do Nomus.
 */

export type LinhaRetratoEvidencia = {
  temDivergencia?: boolean;
  divergValorUnitario?: boolean;
  divergQtde?: boolean;
  divergIpi?: boolean;
  divergCondicaoPagamento?: boolean;
};

export type LeituraRetratoEvidencia<T extends LinhaRetratoEvidencia = LinhaRetratoEvidencia> = {
  ordem: number;
  gravadoEm: string | Date | null;
  linhas: T[];
};

export type RetratoEvidenciaEscolhido<T extends LinhaRetratoEvidencia = LinhaRetratoEvidencia> = {
  linhas: T[];
  semVinculo: boolean;
  ordemLeitura: number | null;
};

export function retratoTemDivergencia(linhas: LinhaRetratoEvidencia[]): boolean {
  return linhas.some(
    (linha) =>
      Boolean(linha.temDivergencia) ||
      Boolean(linha.divergValorUnitario) ||
      Boolean(linha.divergQtde) ||
      Boolean(linha.divergIpi) ||
      Boolean(linha.divergCondicaoPagamento)
  );
}

function instante(valor: string | Date | null | undefined): number | null {
  if (valor == null || valor === '') return null;
  if (valor instanceof Date) {
    const t = valor.getTime();
    return Number.isNaN(t) ? null : t;
  }
  const bruto = String(valor).trim();
  const normalizado = bruto.includes('T') ? bruto : bruto.replace(' ', 'T');
  const comFuso = /Z$|[+-]\d{2}:\d{2}$/.test(normalizado) ? normalizado : `${normalizado}Z`;
  const t = new Date(comFuso).getTime();
  return Number.isNaN(t) ? null : t;
}

/** Leitura vigente no instante em que o link foi criado. */
export function escolherLeituraNaData<T extends LinhaRetratoEvidencia>(
  leituras: LeituraRetratoEvidencia<T>[],
  criadoEm: string | Date | null | undefined
): LeituraRetratoEvidencia<T> | null {
  if (leituras.length === 0) return null;
  const limite = instante(criadoEm);
  if (limite == null) return leituras[0] ?? null;
  let escolhida: LeituraRetratoEvidencia<T> | null = null;
  for (const leitura of leituras) {
    const quando = instante(leitura.gravadoEm);
    if (quando == null || quando <= limite) escolhida = leitura;
  }
  return escolhida ?? leituras[0] ?? null;
}

/** Link antigo: congela a leitura da época, sem olhar o Nomus de agora. */
export function escolherRetratoLinkExistente<T extends LinhaRetratoEvidencia>(params: {
  criadoEm: string | Date | null | undefined;
  leituras: LeituraRetratoEvidencia<T>[];
}): RetratoEvidenciaEscolhido<T> | null {
  const leitura = escolherLeituraNaData(params.leituras, params.criadoEm);
  if (!leitura || leitura.linhas.length === 0) return null;
  return { linhas: leitura.linhas, semVinculo: false, ordemLeitura: leitura.ordem };
}

/**
 * Link novo: se a leitura atual ainda diverge, congela essa leitura.
 * Se o pedido já foi corrigido, congela a última leitura gravada que divergiu.
 */
export function escolherRetratoLinkNovo<T extends LinhaRetratoEvidencia>(params: {
  atual: { linhas: T[]; semVinculo: boolean };
  leituras: LeituraRetratoEvidencia<T>[];
}): RetratoEvidenciaEscolhido<T> {
  if (retratoTemDivergencia(params.atual.linhas) || params.leituras.length === 0) {
    const ultima = params.leituras[params.leituras.length - 1];
    return {
      linhas: params.atual.linhas,
      semVinculo: params.atual.semVinculo,
      ordemLeitura: ultima?.ordem ?? (params.atual.linhas.length > 0 ? 1 : null),
    };
  }
  for (let i = params.leituras.length - 1; i >= 0; i--) {
    const leitura = params.leituras[i]!;
    if (retratoTemDivergencia(leitura.linhas)) {
      return { linhas: leitura.linhas, semVinculo: false, ordemLeitura: leitura.ordem };
    }
  }
  const ultima = params.leituras[params.leituras.length - 1]!;
  return { linhas: ultima.linhas, semVinculo: false, ordemLeitura: ultima.ordem };
}
