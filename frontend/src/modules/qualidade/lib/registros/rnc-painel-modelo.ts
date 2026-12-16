import { RNC_ACOES_IMEDIATAS } from "@qualidade/lib/registros/constants";
import {
  getRegistroCodigoDocumento,
  getRegistroDataOcorrencia,
  getRegistroProduto,
  getRegistroResponsavelNome,
  type Registro,
  type RegistroStatus,
} from "@qualidade/types/registro";
import type { RncDados } from "@qualidade/types/rnc";

const MESES = [
  "jan",
  "fev",
  "mar",
  "abr",
  "mai",
  "jun",
  "jul",
  "ago",
  "set",
  "out",
  "nov",
  "dez",
] as const;

const SEM_DATA = "";
const ACAO_VAZIA = "Não informada";
const SETOR_VAZIO = "Não informado";

export interface RncLinhaPainel {
  id: string;
  codigo: string;
  dataIso: string;
  mes: string | null;
  ano: string | null;
  status: RegistroStatus;
  setorOcorrencia: string;
  setorDeteccao: string;
  produto: string;
  acaoImediata: string;
  quantidade: number;
  responsavel: string;
  retrabalho: boolean;
  /** Unidades que entram na barra de retrabalho. Sem quantidade, conta 1. */
  quantidadeRetrabalho: number;
}

export interface PontoContagem {
  chave: string;
  rotulo: string;
  total: number;
  linhas: RncLinhaPainel[];
}

export interface PontoAcaoMes {
  chave: string;
  rotulo: string;
  total: number;
  valores: Record<string, number>;
  linhasPorAcao: Record<string, RncLinhaPainel[]>;
}

export interface PontoRetrabalho {
  chave: string;
  rotulo: string;
  total: number;
  rnc: number;
  linhas: RncLinhaPainel[];
}

export interface PeriodoPainel {
  inicio: string;
  fim: string;
}

export interface PainelRncModelo {
  inicio: string;
  fim: string;
  anos: string[];
  total: number;
  abertas: RncLinhaPainel[];
  emAndamento: RncLinhaPainel[];
  fechadas: RncLinhaPainel[];
  porMes: PontoContagem[];
  porOcorrencia: PontoContagem[];
  porDeteccao: PontoContagem[];
  acoes: string[];
  porAcaoMes: PontoAcaoMes[];
  semAcao: number;
  porRetrabalho: PontoRetrabalho[];
}

export function parseQuantidade(valor: string | undefined | null): number {
  const texto = String(valor ?? "")
    .trim()
    .replace(/\s/g, "");
  if (!texto) return 0;
  let normalizado = texto;
  if (texto.includes(",")) {
    normalizado = texto.replace(/\./g, "").replace(",", ".");
  } else if (/^\d{1,3}(\.\d{3})+$/.test(texto)) {
    normalizado = texto.replace(/\./g, "");
  }
  const n = Number(normalizado);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function quantidadeDoRnc(rnc: RncDados | undefined): number {
  if (!rnc) return 0;
  const cabecalho = parseQuantidade(rnc.quantidade);
  if (cabecalho > 0) return cabecalho;
  let soma = 0;
  for (const item of rnc.itensProduto ?? []) {
    soma += parseQuantidade(item.quantidade);
  }
  return soma;
}

export function formatarQuantidade(valor: number): string {
  return valor.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
}

export function rotuloMes(mes: string): string {
  if (!mes) return "Sem data";
  const [ano, m] = mes.split("-");
  const nome = MESES[Number(m) - 1] ?? m;
  return `${nome}/${(ano ?? "").slice(2)}`;
}

function mesDaData(iso: string): string | null {
  const match = iso.match(/^(\d{4})-(\d{2})/);
  return match ? `${match[1]}-${match[2]}` : null;
}

function ehRetrabalho(acao: string): boolean {
  return acao.trim().toLocaleLowerCase("pt-BR").startsWith("retrabalh");
}

function paraLinha(registro: Registro): RncLinhaPainel {
  const rnc = registro.rnc;
  const dataBruta = getRegistroDataOcorrencia(registro) ?? "";
  const dataIso = /^\d{4}-\d{2}-\d{2}/.test(dataBruta) ? dataBruta.slice(0, 10) : "";
  const mes = mesDaData(dataIso);
  const acao = rnc?.acaoImediata?.trim() ?? "";
  const quantidade = quantidadeDoRnc(rnc);
  const retrabalho = ehRetrabalho(acao);
  return {
    id: registro.id,
    codigo: getRegistroCodigoDocumento(registro),
    dataIso,
    mes,
    ano: mes ? mes.slice(0, 4) : null,
    status: registro.status,
    setorOcorrencia: rnc?.setorOcorrencia?.trim() || SETOR_VAZIO,
    setorDeteccao: rnc?.setorDeteccao?.trim() || SETOR_VAZIO,
    produto: getRegistroProduto(registro).trim() || "—",
    acaoImediata: acao || ACAO_VAZIA,
    quantidade,
    responsavel: getRegistroResponsavelNome(registro).trim() || "—",
    retrabalho,
    quantidadeRetrabalho: retrabalho ? (quantidade > 0 ? quantidade : 1) : 0,
  };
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

function agrupar(
  linhas: RncLinhaPainel[],
  chave: (linha: RncLinhaPainel) => string
): Map<string, RncLinhaPainel[]> {
  const mapa = new Map<string, RncLinhaPainel[]>();
  for (const linha of linhas) {
    const id = chave(linha);
    const atual = mapa.get(id);
    if (atual) atual.push(linha);
    else mapa.set(id, [linha]);
  }
  return mapa;
}

function encurtar(nome: string): string {
  return nome.length > 24 ? `${nome.slice(0, 23)}…` : nome;
}

function pontosCategoria(mapa: Map<string, RncLinhaPainel[]>): PontoContagem[] {
  return [...mapa.entries()]
    .map(([nome, linhas]) => ({
      chave: nome,
      rotulo: encurtar(nome),
      total: linhas.length,
      linhas,
    }))
    .sort(
      (a, b) => b.total - a.total || a.rotulo.localeCompare(b.rotulo, "pt-BR")
    );
}

function ordenarAcoes(presentes: Iterable<string>): string[] {
  const conjunto = new Set(presentes);
  const conhecidas = RNC_ACOES_IMEDIATAS.filter((acao) => conjunto.has(acao));
  const extras = [...conjunto]
    .filter(
      (acao) =>
        acao !== ACAO_VAZIA &&
        !(RNC_ACOES_IMEDIATAS as readonly string[]).includes(acao)
    )
    .sort((a, b) => a.localeCompare(b, "pt-BR"));
  return [...conhecidas, ...extras];
}

function eixoMeses(linhas: RncLinhaPainel[]): string[] {
  const presentes = [
    ...new Set(linhas.map((linha) => linha.mes).filter((mes): mes is string => Boolean(mes))),
  ].sort();
  if (presentes.length === 0) return [];
  const cheio = mesesNoIntervalo(presentes[0], presentes[presentes.length - 1]);
  return cheio.length > 36 ? presentes : cheio;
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

export function montarPainelRnc(
  registros: Registro[],
  periodo: PeriodoPainel
): PainelRncModelo {
  const todas = registros
    .filter((registro) => registro.tipo === "rnc")
    .map(paraLinha);
  const anos = [
    ...new Set(
      todas.map((linha) => linha.ano).filter((ano): ano is string => Boolean(ano))
    ),
  ].sort((a, b) => b.localeCompare(a));
  const limites = limitesDoPeriodo(periodo.inicio, periodo.fim);
  const linhas = todas.filter((linha) =>
    dentroDoPeriodo(linha.dataIso, limites.inicio, limites.fim)
  );

  const fechadas = linhas.filter((linha) => linha.status === "encerrado");
  const emAndamento = linhas.filter((linha) => linha.status !== "encerrado");
  const abertas = linhas;

  const porMesMapa = agrupar(linhas, (linha) => linha.mes ?? SEM_DATA);
  const eixo = eixoMeses(linhas);
  const porMes: PontoContagem[] = eixo.map((mes) => {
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

  const comAcao = linhas.filter((linha) => linha.acaoImediata !== ACAO_VAZIA);
  const acoes = ordenarAcoes(comAcao.map((linha) => linha.acaoImediata));
  const porAcaoMapa = agrupar(comAcao, (linha) => linha.mes ?? SEM_DATA);
  const mesesAcao = eixoMeses(comAcao);
  if ((porAcaoMapa.get(SEM_DATA) ?? []).length > 0) mesesAcao.push(SEM_DATA);
  const porAcaoMes: PontoAcaoMes[] = mesesAcao.map((mes) => {
    const grupo = porAcaoMapa.get(mes) ?? [];
    const porTipo = agrupar(grupo, (linha) => linha.acaoImediata);
    const valores: Record<string, number> = {};
    const linhasPorAcao: Record<string, RncLinhaPainel[]> = {};
    for (const acao of acoes) {
      const fatia = porTipo.get(acao) ?? [];
      valores[acao] = fatia.length;
      linhasPorAcao[acao] = fatia;
    }
    return {
      chave: mes,
      rotulo: rotuloMes(mes),
      total: grupo.length,
      valores,
      linhasPorAcao,
    };
  });

  const retrabalhos = linhas.filter((linha) => linha.retrabalho);
  const porRetrabalhoMapa = agrupar(retrabalhos, (linha) => linha.mes ?? SEM_DATA);
  const mesesRetrabalho = [...porRetrabalhoMapa.keys()]
    .filter((mes) => mes !== SEM_DATA)
    .sort();
  if ((porRetrabalhoMapa.get(SEM_DATA) ?? []).length > 0) {
    mesesRetrabalho.push(SEM_DATA);
  }
  const porRetrabalho: PontoRetrabalho[] = mesesRetrabalho.map((mes) => {
    const grupo = porRetrabalhoMapa.get(mes) ?? [];
    const total = grupo.reduce((soma, linha) => soma + linha.quantidadeRetrabalho, 0);
    return {
      chave: mes,
      rotulo: rotuloMes(mes),
      total,
      rnc: grupo.length,
      linhas: grupo,
    };
  });

  return {
    inicio: limites.inicio,
    fim: limites.fim,
    anos,
    total: linhas.length,
    abertas,
    emAndamento,
    fechadas,
    porMes,
    porOcorrencia: pontosCategoria(agrupar(linhas, (linha) => linha.setorOcorrencia)),
    porDeteccao: pontosCategoria(agrupar(linhas, (linha) => linha.setorDeteccao)),
    acoes,
    porAcaoMes,
    semAcao: linhas.length - comAcao.length,
    porRetrabalho,
  };
}
