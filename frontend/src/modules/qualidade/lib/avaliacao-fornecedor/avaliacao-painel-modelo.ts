import {
  CRITERIOS_AVALIACAO,
  notaClassificada,
} from "@qualidade/lib/avaliacao-fornecedor/criterios";
import { rotuloMes } from "@qualidade/lib/registros/rnc-painel-modelo";
import {
  getDataAvaliacao,
  type AvaliacaoFornecedor,
} from "@qualidade/types/avaliacao-fornecedor";

const SEM_DATA = "";
const FORNECEDOR_VAZIO = "Não informado";

const ROTULO_CRITERIO: Record<string, string> = {
  ...Object.fromEntries(CRITERIOS_AVALIACAO.map((criterio) => [criterio.id, criterio.label])),
  compromisso: "Compromisso",
};

export interface PeriodoPainelAvaliacao {
  inicio: string;
  fim: string;
}

export interface AvaliacaoLinhaPainel {
  id: string;
  codigo: string;
  dataIso: string;
  mes: string | null;
  fornecedor: string;
  documento: string;
  aprovado: boolean | null;
  media: number;
  notas: Record<string, number>;
  avaliacao: AvaliacaoFornecedor;
}

export interface PontoContagemAvaliacao {
  chave: string;
  rotulo: string;
  total: number;
  linhas: AvaliacaoLinhaPainel[];
}

export interface PontoMediaAvaliacao {
  chave: string;
  nome: string;
  rotulo: string;
  media: number;
  linhas: AvaliacaoLinhaPainel[];
}

export interface PainelAvaliacaoModelo {
  inicio: string;
  fim: string;
  anos: string[];
  linhas: AvaliacaoLinhaPainel[];
  total: number;
  mediaGeral: number;
  aprovados: AvaliacaoLinhaPainel[];
  reprovados: AvaliacaoLinhaPainel[];
  porMes: PontoContagemAvaliacao[];
  mediaPorMes: PontoMediaAvaliacao[];
  porCriterio: PontoMediaAvaliacao[];
  porFornecedor: PontoContagemAvaliacao[];
  porNota: PontoContagemAvaliacao[];
}

function isoDia(valor: string | undefined | null): string {
  const match = String(valor ?? "").match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : "";
}

function mesDaData(iso: string): string | null {
  const match = iso.match(/^(\d{4})-(\d{2})/);
  return match ? `${match[1]}-${match[2]}` : null;
}

function mediaDe(valores: number[]): number {
  if (valores.length === 0) return 0;
  const soma = valores.reduce((total, valor) => total + valor, 0);
  return Math.round((soma / valores.length) * 10) / 10;
}

function encurtar(nome: string): string {
  return nome.length > 28 ? `${nome.slice(0, 27)}…` : nome;
}

function rotuloCriterio(id: string): string {
  return ROTULO_CRITERIO[id] ?? id;
}

function limitesDoPeriodo(inicio: string, fim: string): { inicio: string; fim: string } {
  const de = /^\d{4}-\d{2}-\d{2}$/.test(inicio) ? inicio : "";
  const ate = /^\d{4}-\d{2}-\d{2}$/.test(fim) ? fim : "";
  if (de && ate && de > ate) return { inicio: ate, fim: de };
  return { inicio: de, fim: ate };
}

function dentroDoPeriodo(dataIso: string, inicio: string, fim: string): boolean {
  if (!inicio && !fim) return true;
  if (!dataIso) return false;
  if (inicio && dataIso < inicio) return false;
  if (fim && dataIso > fim) return false;
  return true;
}

function mesesNoIntervalo(inicio: string, fim: string): string[] {
  const lista: string[] = [];
  let ano = Number(inicio.slice(0, 4));
  let mes = Number(inicio.slice(5, 7));
  const anoFim = Number(fim.slice(0, 4));
  const mesFim = Number(fim.slice(5, 7));
  if (!ano || !mes || !anoFim || !mesFim) return [];
  while (ano < anoFim || (ano === anoFim && mes <= mesFim)) {
    lista.push(`${ano}-${String(mes).padStart(2, "0")}`);
    mes += 1;
    if (mes > 12) {
      mes = 1;
      ano += 1;
    }
    if (lista.length > 60) break;
  }
  return lista;
}

function eixoMeses(valores: Array<string | null>): string[] {
  const presentes = [...new Set(valores.filter((mes): mes is string => Boolean(mes)))].sort();
  if (presentes.length === 0) return [];
  const cheio = mesesNoIntervalo(presentes[0], presentes[presentes.length - 1]);
  return cheio.length > 36 ? presentes : cheio;
}

function notasDa(avaliacao: AvaliacaoFornecedor): Record<string, number> {
  const notas: Record<string, number> = {};
  for (const [id, nota] of Object.entries(avaliacao.notas ?? {})) {
    if (notaClassificada(nota)) notas[id] = nota;
  }
  return notas;
}

function paraLinha(avaliacao: AvaliacaoFornecedor): AvaliacaoLinhaPainel {
  const dataIso = isoDia(getDataAvaliacao(avaliacao));
  return {
    id: avaliacao.id,
    codigo: avaliacao.codigo != null ? String(avaliacao.codigo) : "—",
    dataIso,
    mes: mesDaData(dataIso),
    fornecedor: avaliacao.fornecedorNome?.trim() || FORNECEDOR_VAZIO,
    documento: avaliacao.numeroDocumento?.trim() || "—",
    aprovado: typeof avaliacao.fornecedorAprovado === "boolean" ? avaliacao.fornecedorAprovado : null,
    media: Number.isFinite(avaliacao.media) ? avaliacao.media : 0,
    notas: notasDa(avaliacao),
    avaliacao,
  };
}

function porContagem(
  linhas: AvaliacaoLinhaPainel[],
  chaveDe: (linha: AvaliacaoLinhaPainel) => string
): PontoContagemAvaliacao[] {
  const mapa = new Map<string, AvaliacaoLinhaPainel[]>();
  for (const linha of linhas) {
    const chave = chaveDe(linha);
    const atual = mapa.get(chave);
    if (atual) atual.push(linha);
    else mapa.set(chave, [linha]);
  }
  return [...mapa.entries()]
    .map(([nome, grupo]) => ({
      chave: nome,
      rotulo: encurtar(nome),
      total: grupo.length,
      linhas: grupo,
    }))
    .sort((a, b) => b.total - a.total || a.rotulo.localeCompare(b.rotulo, "pt-BR"));
}

export function montarPainelAvaliacao(
  avaliacoes: AvaliacaoFornecedor[],
  periodo: PeriodoPainelAvaliacao
): PainelAvaliacaoModelo {
  const todas = avaliacoes.map(paraLinha);
  const anos = [
    ...new Set(
      todas.map((linha) => linha.mes?.slice(0, 4) ?? null).filter((ano): ano is string => Boolean(ano))
    ),
  ].sort((a, b) => b.localeCompare(a));
  const limites = limitesDoPeriodo(periodo.inicio, periodo.fim);
  const linhas = todas.filter((linha) => dentroDoPeriodo(linha.dataIso, limites.inicio, limites.fim));

  const porMesMapa = new Map<string, AvaliacaoLinhaPainel[]>();
  for (const linha of linhas) {
    const chave = linha.mes ?? SEM_DATA;
    const atual = porMesMapa.get(chave);
    if (atual) atual.push(linha);
    else porMesMapa.set(chave, [linha]);
  }
  const porMes: PontoContagemAvaliacao[] = eixoMeses(linhas.map((linha) => linha.mes)).map((mes) => {
    const grupo = porMesMapa.get(mes) ?? [];
    return { chave: mes, rotulo: rotuloMes(mes), total: grupo.length, linhas: grupo };
  });
  const semData = porMesMapa.get(SEM_DATA) ?? [];
  if (semData.length > 0) {
    porMes.push({
      chave: SEM_DATA,
      rotulo: rotuloMes(SEM_DATA),
      total: semData.length,
      linhas: semData,
    });
  }

  const mediaPorMes: PontoMediaAvaliacao[] = [...porMesMapa.keys()]
    .filter((mes) => mes !== SEM_DATA)
    .sort()
    .map((mes) => {
      const grupo = porMesMapa.get(mes) ?? [];
      return {
        chave: mes,
        nome: rotuloMes(mes),
        rotulo: rotuloMes(mes),
        media: mediaDe(grupo.map((linha) => linha.media)),
        linhas: grupo,
      };
    });

  const idsOficiais = CRITERIOS_AVALIACAO.map((criterio) => criterio.id);
  const extras = [
    ...new Set(linhas.flatMap((linha) => Object.keys(linha.notas).filter((id) => !idsOficiais.includes(id as never)))),
  ].sort((a, b) => rotuloCriterio(a).localeCompare(rotuloCriterio(b), "pt-BR"));
  const porCriterio: PontoMediaAvaliacao[] = [...idsOficiais, ...extras].flatMap((id) => {
    const grupo = linhas.filter((linha) => linha.notas[id] != null);
    if (grupo.length === 0) return [];
    return [
      {
        chave: id,
        nome: rotuloCriterio(id),
        rotulo: encurtar(rotuloCriterio(id)),
        media: mediaDe(grupo.map((linha) => linha.notas[id])),
        linhas: grupo,
      },
    ];
  });

  const porNota = porContagem(linhas, (linha) => mediaDe([linha.media]).toFixed(1)).map((ponto) => ({
    ...ponto,
    rotulo: Number(ponto.chave).toLocaleString("pt-BR", {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }),
  }));
  porNota.sort((a, b) => Number(b.chave) - Number(a.chave));

  return {
    inicio: limites.inicio,
    fim: limites.fim,
    anos,
    linhas,
    total: linhas.length,
    mediaGeral: mediaDe(linhas.map((linha) => linha.media)),
    aprovados: linhas.filter((linha) => linha.aprovado === true),
    reprovados: linhas.filter((linha) => linha.aprovado === false),
    porMes,
    mediaPorMes,
    porCriterio,
    porFornecedor: porContagem(linhas, (linha) => linha.fornecedor),
    porNota,
  };
}
