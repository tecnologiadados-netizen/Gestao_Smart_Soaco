import { rotuloMes } from "@qualidade/lib/registros/rnc-painel-modelo";
import {
  getRegistroCodigoDocumento,
  getRegistroDataOcorrencia,
  type Registro,
  type RegistroStatus,
} from "@qualidade/types/registro";
import type { RccDados } from "@qualidade/types/rcc";

const SEM_DATA = "";
const CIDADE_VAZIA = "Não informada";
const GRUPO_VAZIO = "Não informado";

export interface PeriodoPainelRcc {
  inicio: string;
  fim: string;
}

export interface RccLinhaPainel {
  id: string;
  codigo: string;
  dataIso: string;
  mesRegistro: string | null;
  mesFechamento: string | null;
  cidade: string;
  cliente: string;
  grupo: string;
  problemas: string[];
  servicos: string[];
  causas: string[];
  /** Dias do registro até o fechamento. Cancelada ou sem data final fica de fora. */
  dias: number | null;
  status: RegistroStatus;
  cancelada: boolean;
}

export interface PontoContagemRcc {
  chave: string;
  rotulo: string;
  total: number;
  linhas: RccLinhaPainel[];
}

export interface PontoTextoRcc {
  nome: string;
  rotulo: string;
  total: number;
  itens: ItemListaRcc[];
}

export interface PontoMediaRcc {
  chave: string;
  rotulo: string;
  media: number;
  linhas: RccLinhaPainel[];
}

export interface ItemListaRcc {
  linha: RccLinhaPainel;
  detalhe: string;
}

export interface PainelRccModelo {
  inicio: string;
  fim: string;
  anos: string[];
  linhas: RccLinhaPainel[];
  total: number;
  emAndamento: RccLinhaPainel[];
  fechadas: RccLinhaPainel[];
  porMes: PontoContagemRcc[];
  porCidade: PontoTextoRcc[];
  mediaPorMes: PontoMediaRcc[];
  porGrupo: PontoTextoRcc[];
  grupos: string[];
}

function isoDia(valor: string | undefined | null): string {
  const match = String(valor ?? "").match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : "";
}

function mesDaData(iso: string): string | null {
  const match = iso.match(/^(\d{4})-(\d{2})/);
  return match ? `${match[1]}-${match[2]}` : null;
}

function diasEntre(inicio: string, fim: string): number | null {
  const a = inicio.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const b = fim.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!a || !b) return null;
  const da = Date.UTC(Number(a[1]), Number(a[2]) - 1, Number(a[3]));
  const db = Date.UTC(Number(b[1]), Number(b[2]) - 1, Number(b[3]));
  const dias = Math.round((db - da) / 86_400_000);
  return dias >= 0 ? dias : null;
}

function partes(valor: string | undefined, separador: RegExp): string[] {
  return [...new Set(String(valor ?? "").split(separador).map((parte) => parte.trim()).filter(Boolean))];
}

function problemasDaRcc(rcc: RccDados | undefined): string[] {
  if (!rcc) return [];
  const dasLinhas = (rcc.linhasReclamacao ?? [])
    .map((linha) => linha.lista.trim() || linha.texto.trim())
    .filter(Boolean);
  if (dasLinhas.length > 0) return dasLinhas;
  return partes(`${rcc.reclamacao1}; ${rcc.reclamacao2}`, /[;\n]/);
}

function servicosDaRcc(rcc: RccDados | undefined): string[] {
  if (!rcc) return [];
  const dasLinhas = (rcc.linhasServico ?? [])
    .map((linha) => linha.texto.trim() || linha.lista1.trim() || linha.lista2.trim())
    .filter(Boolean);
  if (dasLinhas.length > 0) return dasLinhas;
  return partes(
    [rcc.servicoRealizado, rcc.servicoRealizado1, rcc.servicoRealizado2].join("\n"),
    /[;\n]/
  );
}

function causasDaRcc(rcc: RccDados | undefined): string[] {
  if (!rcc) return [];
  const dasLinhas = (rcc.linhasReclamacao ?? [])
    .map((linha) => (linha.causa ?? "").trim())
    .filter(Boolean);
  if (dasLinhas.length > 0) return dasLinhas;
  return partes(rcc.causaProblema, /[;\n]/);
}

function grupoDaRcc(rcc: RccDados | undefined): string {
  const direto = rcc?.grupoProduto?.trim();
  if (direto) return direto;
  const item = (rcc?.itensProduto ?? []).find((linha) => linha.grupoProduto.trim());
  return item?.grupoProduto.trim() || GRUPO_VAZIO;
}

function cidadeDaRcc(rcc: RccDados | undefined): string {
  return rcc?.cidade?.trim() || rcc?.cidadeRevendedor?.trim() || CIDADE_VAZIA;
}

function fimDoAtendimento(rcc: RccDados): string {
  const fechamento = isoDia(rcc.dataFechamento);
  if (fechamento) return fechamento;
  const conclusao = isoDia(rcc.dataConclusaoServico);
  if (conclusao) return conclusao;
  for (const linha of rcc.linhasServico ?? []) {
    const data = isoDia(linha.dataFechamento) || isoDia(linha.dataConclusaoServico);
    if (data) return data;
  }
  return "";
}

function paraLinha(registro: Registro): RccLinhaPainel {
  const rcc = registro.rcc;
  const dataBruta = getRegistroDataOcorrencia(registro) ?? "";
  const dataIso = isoDia(dataBruta);
  const fim = rcc ? fimDoAtendimento(rcc) : "";
  const dias =
    rcc && !rcc.cancelada && dataIso && fim ? diasEntre(dataIso, fim) : null;
  return {
    id: registro.id,
    codigo: getRegistroCodigoDocumento(registro),
    dataIso,
    mesRegistro: mesDaData(dataIso),
    mesFechamento: mesDaData(fim),
    cidade: cidadeDaRcc(rcc),
    cliente: rcc?.nomeClienteConsumidor?.trim() || "—",
    grupo: grupoDaRcc(rcc),
    problemas: problemasDaRcc(rcc),
    servicos: servicosDaRcc(rcc),
    causas: causasDaRcc(rcc),
    dias,
    status: registro.status,
    cancelada: Boolean(rcc?.cancelada),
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

function eixoMeses(valores: Array<string | null>): string[] {
  const presentes = [...new Set(valores.filter((mes): mes is string => Boolean(mes)))].sort();
  if (presentes.length === 0) return [];
  const cheio = mesesNoIntervalo(presentes[0], presentes[presentes.length - 1]);
  return cheio.length > 36 ? presentes : cheio;
}

function encurtar(nome: string): string {
  return nome.length > 24 ? `${nome.slice(0, 23)}…` : nome;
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

export function rankingTextos(
  linhas: RccLinhaPainel[],
  extrair: (linha: RccLinhaPainel) => string[],
  grupo = ""
): PontoTextoRcc[] {
  const mapa = new Map<string, ItemListaRcc[]>();
  for (const linha of linhas) {
    if (grupo && linha.grupo !== grupo) continue;
    for (const texto of extrair(linha)) {
      const item = { linha, detalhe: texto };
      const atual = mapa.get(texto);
      if (atual) atual.push(item);
      else mapa.set(texto, [item]);
    }
  }
  return [...mapa.entries()]
    .map(([nome, itens]) => ({
      nome,
      rotulo: encurtar(nome),
      total: itens.length,
      itens,
    }))
    .sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome, "pt-BR"));
}

export function montarPainelRcc(
  registros: Registro[],
  periodo: PeriodoPainelRcc
): PainelRccModelo {
  const todas = registros.filter((registro) => registro.tipo === "rcc").map(paraLinha);
  const anos = [
    ...new Set(
      todas
        .map((linha) => linha.mesRegistro?.slice(0, 4) ?? null)
        .filter((ano): ano is string => Boolean(ano))
    ),
  ].sort((a, b) => b.localeCompare(a));
  const limites = limitesDoPeriodo(periodo.inicio, periodo.fim);
  const linhas = todas.filter((linha) =>
    dentroDoPeriodo(linha.dataIso, limites.inicio, limites.fim)
  );

  const porMesMapa = new Map<string, RccLinhaPainel[]>();
  for (const linha of linhas) {
    const chave = linha.mesRegistro ?? SEM_DATA;
    const atual = porMesMapa.get(chave);
    if (atual) atual.push(linha);
    else porMesMapa.set(chave, [linha]);
  }
  const porMes: PontoContagemRcc[] = eixoMeses(linhas.map((linha) => linha.mesRegistro)).map(
    (mes) => {
      const grupo = porMesMapa.get(mes) ?? [];
      return { chave: mes, rotulo: rotuloMes(mes), total: grupo.length, linhas: grupo };
    }
  );
  const semData = porMesMapa.get(SEM_DATA) ?? [];
  if (semData.length > 0) {
    porMes.push({
      chave: SEM_DATA,
      rotulo: rotuloMes(SEM_DATA),
      total: semData.length,
      linhas: semData,
    });
  }

  const comPrazo = linhas.filter((linha) => linha.dias !== null && linha.mesFechamento);
  const porFechamento = new Map<string, RccLinhaPainel[]>();
  for (const linha of comPrazo) {
    const chave = linha.mesFechamento as string;
    const atual = porFechamento.get(chave);
    if (atual) atual.push(linha);
    else porFechamento.set(chave, [linha]);
  }
  const mediaPorMes: PontoMediaRcc[] = [...porFechamento.keys()].sort().map((mes) => {
    const grupo = porFechamento.get(mes) ?? [];
    const soma = grupo.reduce((total, linha) => total + (linha.dias ?? 0), 0);
    return {
      chave: mes,
      rotulo: rotuloMes(mes),
      media: grupo.length > 0 ? soma / grupo.length : 0,
      linhas: grupo,
    };
  });

  const grupos = [
    ...new Set(linhas.map((linha) => linha.grupo).filter((grupo) => grupo !== GRUPO_VAZIO)),
  ].sort((a, b) => a.localeCompare(b, "pt-BR"));

  const fechadas = linhas.filter((linha) => linha.status === "encerrado");
  const emAndamento = linhas.filter((linha) => linha.status !== "encerrado");

  return {
    inicio: limites.inicio,
    fim: limites.fim,
    anos,
    linhas,
    total: linhas.length,
    emAndamento,
    fechadas,
    porMes,
    porCidade: rankingTextos(linhas, (linha) => [linha.cidade]),
    mediaPorMes,
    porGrupo: agruparAssistencias(linhas),
    grupos,
  };
}

function agruparAssistencias(linhas: RccLinhaPainel[]): PontoTextoRcc[] {
  const mapa = new Map<string, ItemListaRcc[]>();
  for (const linha of linhas) {
    if (linha.servicos.length === 0) continue;
    const itens = linha.servicos.map((servico) => ({ linha, detalhe: servico }));
    const atual = mapa.get(linha.grupo);
    if (atual) atual.push(...itens);
    else mapa.set(linha.grupo, itens);
  }
  return [...mapa.entries()]
    .map(([nome, itens]) => ({
      nome,
      rotulo: encurtar(nome),
      total: itens.length,
      itens,
    }))
    .sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome, "pt-BR"));
}
