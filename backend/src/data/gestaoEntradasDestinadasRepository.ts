/**
 * Gestão entradas — notas destinadas à Só Aço Industrial no Nomus, com documento,
 * Otimiza, Double Check e conferência física.
 */

import { prisma } from '../config/prisma.js';
import { getNomusPool, isNomusEnabled, nomusQueryWithRetry } from '../config/nomusDb.js';
import { formatSqlDateYmd } from './dfcDateUtils.js';
import {
  DOUBLE_CHECKIN_CAMPOS,
  listarDocumentosConferidos,
} from './doubleCheckInLocalRepository.js';
import { consultarStatusesOtimiza } from './doubleCheckInOtimiza.js';
import {
  chamadosPorPalavra,
  DESTINADAS_TIPOS_EFETIVOS,
  documentoExibidoDestinada,
  fisicaDeStatus,
  fundirChamadosDestinada,
  preferirFisicaDestinada,
  montarLinhaDestinada,
  avisoConsultaOtimizaDestinadas,
  palavrasDaNota,
  type ChamadoDestinada,
  type DocDestinadaEfetivado,
  type DocDestinadaOrigem,
  type GradeDestinadas,
  type LinhaDestinada,
  type PedidoDestinada,
  type ResumoOtimizaPeriodo,
  type StatusChamadoDestinada,
} from './gestaoEntradasDestinadas.js';
import { consultarChamadosPorPalavra, type ChamadoOtimizaKeyword } from './otimizaLookupChamado.js';
import { carregarTrilhasOtimiza, chaveTrilhaOtimiza } from './otimizaContextoCache.js';
import {
  completarCamposDivergencia,
  enriquecerCamposDaObservacao,
  trilhaFallbackDaEtapa,
  trilhaFallbackDoTipo,
} from './otimizaCamposDivergencia.js';
import {
  listarSolicitacoesOtimiza,
  REQUEST_TYPE_DIVERGENCIA_PC_NF,
  requestTypeEhDivergencia,
  requestTypeEhReconhecimento,
  resumirDivergenciaPcNf,
  type SolicitacaoOtimizaLista,
} from './otimizaListRequests.js';
import {
  carregarPrimeirasLeituras,
  type PrimeiraLeituraDocumento,
} from './doubleCheckInDivergenciaApontada.js';
import { classificarNaturezaDivergencia } from '../services/doubleCheckInNatureza.js';
import { listarConferenciasPorDocumentos } from './recebimentoConferenciaRepository.js';
import {
  RECEBIMENTO_ID_EMPRESA_SO_ACO,
  ehTipoPreEntrada,
} from './recebimentoNomusRepository.js';

const SQL_NOTAS = `
SELECT
  n.id AS idDestinada,
  TRIM(n.numero) AS numero,
  NULLIF(TRIM(n.serie), '') AS serie,
  NULLIF(TRIM(n.nomeFornecedor), '') AS nomeFornecedor,
  DATE(n.dataHoraEmissao) AS dataEmissao,
  CASE
    WHEN n.xml LIKE '%<vNF>%</vNF>%' THEN
      CAST(SUBSTRING_INDEX(SUBSTRING_INDEX(n.xml, '</vNF>', 1), '<vNF>', -1) AS DECIMAL(18,2))
    ELSE NULL
  END AS valor,
  n.status AS statusNomus,
  n.manifestacao AS manifestacao,
  n.finalidade AS finalidade,
  n.idEmpresa AS idEmpresa,
  NULLIF(TRIM(e.nome), '') AS nomeEmpresa,
  de.id AS idDocumento,
  NULLIF(TRIM(de.numeroDocumentoFiscal), '') AS numeroDocumentoFiscal,
  de.idTipoMovimentacao AS idTipoMovimentacao,
  NULLIF(TRIM(tm.nome), '') AS nomeTipo,
  DATE(de.dataEntrada) AS dataEntrada,
  de.idParceiro AS idParceiro
FROM nfedestinadaimportada n
LEFT JOIN empresa e ON e.id = n.idEmpresa
LEFT JOIN documentoestoque de ON de.id = n.idDocumentoEntrada
LEFT JOIN tipomovimentacao tm ON tm.id = de.idTipoMovimentacao
WHERE n.idEmpresa = ${RECEBIMENTO_ID_EMPRESA_SO_ACO}
  AND DATE(n.dataHoraEmissao) BETWEEN ? AND ?
ORDER BY n.dataHoraEmissao DESC, n.id DESC
LIMIT 2000
`.trim();

const SQL_EFETIVADOS = `
SELECT
  de.id AS idDocumento,
  NULLIF(TRIM(de.numeroDocumentoFiscal), '') AS numeroDocumentoFiscal,
  de.idParceiro AS idParceiro,
  de.idTipoMovimentacao AS idTipoMovimentacao,
  de.idEmpresaEntrada AS idEmpresa,
  NULLIF(TRIM(tm.nome), '') AS nomeTipo,
  DATE(de.dataEntrada) AS dataEntrada
FROM documentoestoque de
INNER JOIN tipomovimentacao tm ON tm.id = de.idTipoMovimentacao
WHERE de.idEmpresaEntrada = ${RECEBIMENTO_ID_EMPRESA_SO_ACO}
  AND de.idTipoMovimentacao IN (${DESTINADAS_TIPOS_EFETIVOS.join(', ')})
  AND NULLIF(TRIM(de.numeroDocumentoFiscal), '') IN (__NUMEROS__)
`.trim();

const SQL_PEDIDOS = `
SELECT
  ide.idDocumentoEstoque AS idDocumento,
  pc.id AS idPedido,
  NULLIF(TRIM(pc.nome), '') AS nomePedido
FROM itemdocumentoestoque ide
INNER JOIN itemdocumentoestoque_itempedidocompra ideipc ON ideipc.idItemDocumentoEstoque = ide.id
INNER JOIN itempedidocompra ipc ON ipc.id = ideipc.idItemPedidoCompra
INNER JOIN pedidocompra pc ON pc.id = ipc.idPedidoCompra
WHERE ide.discriminador = 'ItemDocumentoEntrada'
  AND ide.idDocumentoEstoque IN (__IDS__)
`.trim();

type NotaBruta = {
  idDestinada: number;
  numero: string;
  serie: string | null;
  nomeFornecedor: string | null;
  dataEmissao: string | null;
  valor: number | null;
  statusNomus: number | null;
  manifestacao: number | null;
  finalidade: number | null;
  idEmpresa: number | null;
  nomeEmpresa: string | null;
  origem: DocDestinadaOrigem;
};

function toInt(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
}

function toIntOrNull(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

function strOrNull(v: unknown): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  return s || null;
}

function toValor(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

function statusChamado(valor: string | null | undefined): StatusChamadoDestinada {
  if (valor === 'in_progress' || valor === 'completed' || valor === 'cancelled') return valor;
  return null;
}

function chamadoDeKeyword(item: ChamadoOtimizaKeyword): ChamadoDestinada {
  return {
    numero: item.numero,
    status: item.status,
    responsavel: item.responsavel,
    processo: item.processo,
    etapa: item.etapa,
    atrasoDias: item.atrasoDias,
  };
}

function chamadoDeLista(item: SolicitacaoOtimizaLista): ChamadoDestinada {
  return {
    numero: item.numero,
    status: item.status,
    responsavel: item.currentResponsible,
    processo: item.processName,
    etapa: item.currentStage,
    atrasoDias: item.overdueDays,
  };
}

function montarResumoOtimizaPeriodo(lista: SolicitacaoOtimizaLista[]): ResumoOtimizaPeriodo {
  const ranking = new Map<string, number>();
  const numerosDivergenciaAbertos: number[] = [];
  const numerosDivergenciaPeriodo: number[] = [];
  let abertos = 0;
  let atrasados = 0;
  let divergenciaAbertos = 0;
  let reconhecimentoAbertos = 0;
  for (const item of lista) {
    const divergencia = requestTypeEhDivergencia(item.requestType);
    const reconhecimento = requestTypeEhReconhecimento(item.requestType);
    if (divergencia) numerosDivergenciaPeriodo.push(item.numero);
    if (item.isOpen || item.status === 'in_progress') {
      abertos += 1;
      if (divergencia) {
        divergenciaAbertos += 1;
        numerosDivergenciaAbertos.push(item.numero);
      }
      if (reconhecimento) reconhecimentoAbertos += 1;
    }
    if ((item.isOpen || item.status === 'in_progress') && (item.overdueDays ?? 0) > 0) {
      atrasados += 1;
      const nome = item.currentResponsible?.trim() || '(sem responsável)';
      ranking.set(nome, (ranking.get(nome) ?? 0) + 1);
    }
  }
  return {
    abertos,
    atrasados,
    divergenciaAbertos,
    reconhecimentoAbertos,
    rankingAtrasados: [...ranking.entries()]
      .map(([responsavel, qtde]) => ({ responsavel, qtde }))
      .sort((a, b) => b.qtde - a.qtde || a.responsavel.localeCompare(b.responsavel, 'pt-BR')),
    numerosDivergenciaAbertos: [...new Set(numerosDivergenciaAbertos)].sort((a, b) => a - b),
    numerosDivergenciaPeriodo: [...new Set(numerosDivergenciaPeriodo)].sort((a, b) => a - b),
    divergenciaTotal: 0,
    divergenciaListaCompleta: false,
    chamadosDivergencia: [],
  };
}

function aplicarListaNoChamado(
  chamado: ChamadoDestinada,
  fresco: SolicitacaoOtimizaLista
): ChamadoDestinada {
  return {
    ...chamado,
    status: fresco.status ?? chamado.status,
    responsavel: fresco.currentResponsible ?? chamado.responsavel,
    processo: fresco.processName ?? chamado.processo,
    etapa: fresco.currentStage ?? chamado.etapa,
    atrasoDias: fresco.overdueDays ?? chamado.atrasoDias,
  };
}

function linhaOrfaOtimiza(chamado: ChamadoDestinada): LinhaDestinada {
  return {
    idDestinada: -chamado.numero,
    numero: '—',
    serie: null,
    nomeFornecedor: 'Chamado sem NF destinada no período',
    dataEmissao: null,
    valor: null,
    statusNomus: null,
    manifestacao: null,
    finalidade: null,
    idEmpresa: null,
    nomeEmpresa: null,
    idDocumento: null,
    numeroDocumento: null,
    idTipoMovimentacao: null,
    nomeTipo: null,
    dataEntrada: null,
    pedidos: [],
    conferencia: 'sem_documento',
    conferidoPor: null,
    fisica: 'sem_registro',
    chamados: [chamado],
    situacao: 'aguardando_confirmacao',
    etapa: 'sem_documento',
    preEntradaCriada: false,
    materialPreEntrada: null,
  };
}

function mapNota(r: Record<string, unknown>): NotaBruta | null {
  const idDestinada = toInt(r.idDestinada);
  const numero = strOrNull(r.numero);
  if (idDestinada <= 0 || !numero) return null;
  const idDocumento = toIntOrNull(r.idDocumento);
  return {
    idDestinada,
    numero,
    serie: strOrNull(r.serie),
    nomeFornecedor: strOrNull(r.nomeFornecedor),
    dataEmissao: formatSqlDateYmd(r.dataEmissao),
    valor: toValor(r.valor),
    statusNomus: toIntOrNull(r.statusNomus),
    manifestacao: toIntOrNull(r.manifestacao),
    finalidade: toIntOrNull(r.finalidade),
    idEmpresa: toIntOrNull(r.idEmpresa),
    nomeEmpresa: strOrNull(r.nomeEmpresa),
    origem: {
      idDocumento: idDocumento != null && idDocumento > 0 ? idDocumento : null,
      numeroDocumentoFiscal: strOrNull(r.numeroDocumentoFiscal),
      idTipoMovimentacao: toIntOrNull(r.idTipoMovimentacao),
      nomeTipo: strOrNull(r.nomeTipo),
      dataEntrada: formatSqlDateYmd(r.dataEntrada),
      idParceiro: toIntOrNull(r.idParceiro),
    },
  };
}

function chaveFiscal(numero: string | null, idParceiro: number | null, idEmpresa: number | null): string {
  return `${(numero ?? '').trim().toUpperCase()}|${idParceiro ?? 0}|${idEmpresa ?? 0}`;
}

async function queryNotas(
  dataInicio: string,
  dataFim: string
): Promise<{ notas: NotaBruta[]; erro?: string }> {
  if (!isNomusEnabled()) return { notas: [], erro: 'NOMUS_DB_URL não configurado' };
  const pool = getNomusPool();
  if (!pool) return { notas: [], erro: 'NOMUS_DB_URL não configurado' };
  try {
    const [rows] = await nomusQueryWithRetry<Record<string, unknown>[]>(pool, SQL_NOTAS, [
      dataInicio,
      dataFim,
    ]);
    const notas = (Array.isArray(rows) ? rows : [])
      .map(mapNota)
      .filter((nota): nota is NotaBruta => nota != null);
    return { notas };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[gestaoEntradasDestinadas] notas:', msg);
    return { notas: [], erro: 'Falha ao ler as notas destinadas no Nomus.' };
  }
}

async function queryEfetivados(numeros: string[]): Promise<Map<string, DocDestinadaEfetivado>> {
  const mapa = new Map<string, DocDestinadaEfetivado>();
  const unicos = [...new Set(numeros.map((numero) => numero.trim()).filter((numero) => numero.length > 0))];
  if (unicos.length === 0 || !isNomusEnabled()) return mapa;
  const pool = getNomusPool();
  if (!pool) return mapa;
  for (const parte of chunk(unicos, 200)) {
    const sql = SQL_EFETIVADOS.replace('__NUMEROS__', parte.map(() => '?').join(', '));
    const [rows] = await nomusQueryWithRetry<Record<string, unknown>[]>(pool, sql, parte);
    for (const row of Array.isArray(rows) ? rows : []) {
      const idDocumento = toInt(row.idDocumento);
      const numeroDocumentoFiscal = strOrNull(row.numeroDocumentoFiscal);
      const idTipoMovimentacao = toInt(row.idTipoMovimentacao);
      if (idDocumento <= 0 || !numeroDocumentoFiscal || idTipoMovimentacao <= 0) continue;
      const efetivado: DocDestinadaEfetivado = {
        idDocumento,
        numeroDocumentoFiscal,
        idParceiro: toIntOrNull(row.idParceiro),
        idTipoMovimentacao,
        nomeTipo: strOrNull(row.nomeTipo),
        dataEntrada: formatSqlDateYmd(row.dataEntrada),
      };
      const chave = chaveFiscal(numeroDocumentoFiscal, efetivado.idParceiro, toIntOrNull(row.idEmpresa));
      const atual = mapa.get(chave);
      if (!atual || atual.idDocumento < idDocumento) mapa.set(chave, efetivado);
    }
  }
  return mapa;
}

async function queryPedidos(ids: number[]): Promise<Map<number, PedidoDestinada[]>> {
  const mapa = new Map<number, Map<number, string>>();
  const unicos = [...new Set(ids.filter((id) => id > 0))];
  if (unicos.length === 0 || !isNomusEnabled()) return new Map();
  const pool = getNomusPool();
  if (!pool) return new Map();
  for (const parte of chunk(unicos, 400)) {
    const sql = SQL_PEDIDOS.replace('__IDS__', parte.join(', '));
    const [rows] = await nomusQueryWithRetry<Record<string, unknown>[]>(pool, sql);
    for (const row of Array.isArray(rows) ? rows : []) {
      const idDocumento = toInt(row.idDocumento);
      const idPedido = toInt(row.idPedido);
      if (idDocumento <= 0 || idPedido <= 0) continue;
      const pedidos = mapa.get(idDocumento) ?? new Map<number, string>();
      const nome = strOrNull(row.nomePedido) || `Pedido ${idPedido}`;
      if (!pedidos.has(idPedido)) pedidos.set(idPedido, nome);
      mapa.set(idDocumento, pedidos);
    }
  }
  const saida = new Map<number, PedidoDestinada[]>();
  for (const [idDocumento, pedidos] of mapa) {
    saida.set(
      idDocumento,
      [...pedidos.entries()]
        .map(([idPedido, nome]) => ({ idPedido, nome }))
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR') || a.idPedido - b.idPedido)
    );
  }
  return saida;
}

export function campoGravadoEhDivergenciaReal(
  leitura: PrimeiraLeituraDocumento | undefined,
  item: {
    idItemDocumentoEstoque: number;
    idItemPedidoCompra: number;
    campo: string;
  }
): boolean {
  const apontado = leitura?.campos.find(
    (campo) =>
      campo.idItemDocumentoEstoque === item.idItemDocumentoEstoque &&
      campo.idItemPedidoCompra === item.idItemPedidoCompra &&
      campo.campo === item.campo
  );
  if (!apontado) return false;
  const campoComparativo = DOUBLE_CHECKIN_CAMPOS.find((campo) => campo === item.campo);
  const retrato = leitura?.retratos.find(
    (linha) =>
      linha.idItemDocumentoEstoque === item.idItemDocumentoEstoque &&
      linha.idItemPedidoCompra === item.idItemPedidoCompra
  );
  if (!campoComparativo || !retrato) return apontado.natureza === 'real';
  return classificarNaturezaDivergencia({
    linha: retrato,
    campo: campoComparativo,
  }) === 'real';
}

/** Cache curto: Painel gestão e guia Destinadas pedem o mesmo período em sequência. */
const CACHE_DESTINADAS_TTL_MS = 90_000;
const cacheDestinadas = new Map<string, { em: number; data: GradeDestinadas }>();

export async function queryGestaoEntradasDestinadas(params: {
  dataInicio: string;
  dataFim: string;
}): Promise<{ data?: GradeDestinadas; erro?: string }> {
  const chaveCache = `${params.dataInicio}|${params.dataFim}`;
  const hit = cacheDestinadas.get(chaveCache);
  if (hit && Date.now() - hit.em < CACHE_DESTINADAS_TTL_MS) {
    return { data: hit.data };
  }

  const { notas, erro } = await queryNotas(params.dataInicio, params.dataFim);
  if (erro) return { erro };

  const preEntradas = notas.filter(
    (nota) =>
      nota.origem.idDocumento != null &&
      ehTipoPreEntrada(nota.origem.idTipoMovimentacao) &&
      nota.origem.numeroDocumentoFiscal
  );
  const efetivados = await queryEfetivados(
    preEntradas.map((nota) => nota.origem.numeroDocumentoFiscal || '')
  );

  const ids = new Set<number>();
  for (const nota of notas) {
    const irmao = nota.origem.numeroDocumentoFiscal
      ? efetivados.get(chaveFiscal(nota.origem.numeroDocumentoFiscal, nota.origem.idParceiro, nota.idEmpresa)) ?? null
      : null;
    const exibido = documentoExibidoDestinada(nota.origem, irmao && irmao.idDocumento !== nota.origem.idDocumento ? irmao : null);
    if (nota.origem.idDocumento) ids.add(nota.origem.idDocumento);
    if (exibido.idDocumento) ids.add(exibido.idDocumento);
  }
  const listaIds = [...ids];

  const [pedidos, conferidos, solicitacoes, fisicas, primeirasLeituras] = await Promise.all([
    queryPedidos(listaIds),
    listarDocumentosConferidos(listaIds),
    prisma.doubleCheckInSolicitacaoOtimiza.findMany({
      where: { idDocumentoEstoque: { in: listaIds.length > 0 ? listaIds : [-1] } },
      select: {
        idDocumentoEstoque: true,
        idItemDocumentoEstoque: true,
        idItemPedidoCompra: true,
        numero: true,
        status: true,
        campo: true,
      },
    }),
    listarConferenciasPorDocumentos(listaIds),
    carregarPrimeirasLeituras(listaIds),
  ]);

  const gravadosPorDoc = new Map<number, ChamadoDestinada[]>();
  const camposReaisGravados = new Map<string, string[]>();
  for (const row of solicitacoes) {
    const campoReal =
      row.campo === 'sem_vinculo_pedido' ||
      campoGravadoEhDivergenciaReal(primeirasLeituras.get(row.idDocumentoEstoque), row);
    if (campoReal) {
      const chave = `${row.idDocumentoEstoque}|${row.numero}`;
      const campos = camposReaisGravados.get(chave) ?? [];
      if (!campos.includes(row.campo)) campos.push(row.campo);
      camposReaisGravados.set(chave, campos);
    }
    const lista = gravadosPorDoc.get(row.idDocumentoEstoque) ?? [];
    if (!lista.some((item) => item.numero === row.numero)) {
      lista.push({
        numero: row.numero,
        status: statusChamado(row.status),
        responsavel: null,
        processo: null,
        etapa: null,
        atrasoDias: null,
      });
    }
    gravadosPorDoc.set(row.idDocumentoEstoque, lista);
  }

  const numerosAtualizar = [
    ...new Set(
      [...gravadosPorDoc.values()]
        .flat()
        .filter((item) => item.status == null || item.status === 'in_progress')
        .map((item) => item.numero)
    ),
  ];
  const statusFrescos = await consultarStatusesOtimiza(numerosAtualizar);
  for (const lista of gravadosPorDoc.values()) {
    for (const item of lista) {
      const fresco = statusFrescos.get(item.numero);
      if (!fresco?.found) continue;
      if (fresco.status) item.status = fresco.status;
      if (fresco.currentResponsible) item.responsavel = fresco.currentResponsible;
      if (fresco.currentStage) item.etapa = fresco.currentStage;
      if (fresco.overdueDays != null) item.atrasoDias = fresco.overdueDays;
    }
  }

  const palavras = notas.flatMap((nota) => {
    const irmao = nota.origem.numeroDocumentoFiscal
      ? efetivados.get(chaveFiscal(nota.origem.numeroDocumentoFiscal, nota.origem.idParceiro, nota.idEmpresa)) ?? null
      : null;
    const exibido = documentoExibidoDestinada(
      nota.origem,
      irmao && irmao.idDocumento !== nota.origem.idDocumento ? irmao : null
    );
    return palavrasDaNota(nota.numero, [nota.origem.numeroDocumentoFiscal, exibido.numeroDocumentoFiscal]);
  });

  let porPalavra = new Map<string, ChamadoDestinada[]>();
  let otimizaIndisponivel = false;
  let otimizaAviso: string | null = null;
  try {
    const consulta = chamadosPorPalavra(await consultarChamadosPorPalavra(palavras));
    porPalavra = new Map(
      [...consulta.entries()].map(([palavra, lista]) => [palavra, lista.map(chamadoDeKeyword)])
    );
  } catch (err) {
    otimizaIndisponivel = true;
    otimizaAviso = avisoConsultaOtimizaDestinadas(err);
    console.error(
      '[gestaoEntradasDestinadas] otimiza:',
      err instanceof Error ? err.message : String(err)
    );
  }

  const nomes = new Map<number, string>();
  const idsUsuario = [...new Set([...conferidos.values()].map((item) => item.usuarioId).filter((id) => id > 0))];
  if (idsUsuario.length > 0) {
    const usuarios = await prisma.usuario.findMany({
      where: { id: { in: idsUsuario } },
      select: { id: true, nome: true, login: true },
    });
    for (const usuario of usuarios) {
      nomes.set(usuario.id, usuario.nome?.trim() || usuario.login);
    }
  }

  const montadas = notas.map((nota) => {
    const irmaoBruto = nota.origem.numeroDocumentoFiscal
      ? efetivados.get(chaveFiscal(nota.origem.numeroDocumentoFiscal, nota.origem.idParceiro, nota.idEmpresa)) ?? null
      : null;
    const irmao =
      irmaoBruto && irmaoBruto.idDocumento !== nota.origem.idDocumento ? irmaoBruto : null;
    const exibido = documentoExibidoDestinada(nota.origem, irmao);
    const idsLinha = [nota.origem.idDocumento, exibido.idDocumento].filter(
      (id): id is number => id != null && id > 0
    );
    const conferido = idsLinha.some((id) => conferidos.has(id));
    const infoConferido = idsLinha.map((id) => conferidos.get(id)).find(Boolean) ?? null;
    const fisicaOrigem = nota.origem.idDocumento ? fisicas.get(nota.origem.idDocumento) : undefined;
    const fisicaAtual =
      exibido.idDocumento && exibido.idDocumento !== nota.origem.idDocumento
        ? fisicas.get(exibido.idDocumento)
        : undefined;
    const gravados = idsLinha.flatMap((id) => gravadosPorDoc.get(id) ?? []);
    const porNome = palavrasDaNota(nota.numero, [
      nota.origem.numeroDocumentoFiscal,
      exibido.numeroDocumentoFiscal,
    ]).flatMap((palavra) => porPalavra.get(palavra.toUpperCase()) ?? []);
    return {
      idsLinha,
      linha: montarLinhaDestinada({
      idDestinada: nota.idDestinada,
      numero: nota.numero,
      serie: nota.serie,
      nomeFornecedor: nota.nomeFornecedor,
      dataEmissao: nota.dataEmissao,
      valor: nota.valor,
      statusNomus: nota.statusNomus,
      manifestacao: nota.manifestacao,
      finalidade: nota.finalidade,
      idEmpresa: nota.idEmpresa,
      nomeEmpresa: nota.nomeEmpresa,
      origem: nota.origem,
      irmao,
      pedidosOrigem: nota.origem.idDocumento ? pedidos.get(nota.origem.idDocumento) ?? [] : [],
      pedidosAtual: exibido.idDocumento ? pedidos.get(exibido.idDocumento) ?? [] : [],
      conferido,
      conferidoPor: infoConferido
        ? nomes.get(infoConferido.usuarioId) || infoConferido.usuarioLogin
        : null,
      fisica: preferirFisicaDestinada(
        fisicaDeStatus(fisicaOrigem?.status),
        fisicaDeStatus(fisicaAtual?.status)
      ),
      chamados: fundirChamadosDestinada(porNome, gravados),
    }),
    };
  });
  const linhas: LinhaDestinada[] = montadas.map((item) => item.linha);

  /**
   * Abertos (qualquer tipo) desde dataInicio: saldo em atraso e quantidade aberta no total.
   * A lista completa de divergência PC × NF usa o intervalo do filtro, em qualquer status.
   * O filtro de tipo evita o dump de todas as solicitações do período.
   */
  let otimizaPeriodo: ResumoOtimizaPeriodo | null = null;
  let listaAbertos: SolicitacaoOtimizaLista[] = [];
  let listaDivergencia: SolicitacaoOtimizaLista[] | null = null;
  let falhaAbertos = false;
  try {
    listaAbertos = await listarSolicitacoesOtimiza({
      openedFrom: params.dataInicio,
      onlyOpen: true,
      onlyOverdue: false,
    });
  } catch (err) {
    falhaAbertos = true;
    if (!otimizaIndisponivel) {
      otimizaIndisponivel = true;
      otimizaAviso = avisoConsultaOtimizaDestinadas(err);
    }
    console.error(
      '[gestaoEntradasDestinadas] list-requests abertos:',
      err instanceof Error ? err.message : String(err)
    );
  }
  try {
    listaDivergencia = await listarSolicitacoesOtimiza({
      openedFrom: params.dataInicio,
      openedTo: params.dataFim,
      onlyOpen: false,
      requestType: REQUEST_TYPE_DIVERGENCIA_PC_NF,
    });
  } catch (err) {
    if (!otimizaIndisponivel) {
      otimizaIndisponivel = true;
      otimizaAviso = avisoConsultaOtimizaDestinadas(err);
    }
    console.error(
      '[gestaoEntradasDestinadas] list-requests divergência:',
      err instanceof Error ? err.message : String(err)
    );
  }

  if (!falhaAbertos || listaDivergencia) {
    const base = montarResumoOtimizaPeriodo(listaAbertos);
    const abertosNoRecorte = listaAbertos.filter((item) => {
      const dia = item.openedAt?.slice(0, 10) ?? '';
      return (
        requestTypeEhDivergencia(item.requestType) &&
        dia >= params.dataInicio &&
        dia <= params.dataFim
      );
    });
    const doPeriodo = listaDivergencia ? resumirDivergenciaPcNf(listaDivergencia) : null;
    const filtroTipoFalhou = doPeriodo != null && doPeriodo.total === 0 && abertosNoRecorte.length > 0;
    const divergencia = !doPeriodo || filtroTipoFalhou
      ? resumirDivergenciaPcNf(filtroTipoFalhou ? abertosNoRecorte : listaAbertos)
      : resumirDivergenciaPcNf([...(listaDivergencia ?? []), ...abertosNoRecorte]);
    otimizaPeriodo = {
      ...base,
      divergenciaTotal: divergencia.total,
      divergenciaAbertos: divergencia.abertos,
      divergenciaListaCompleta: doPeriodo != null && !filtroTipoFalhou,
      numerosDivergenciaAbertos: divergencia.numerosAbertos,
      numerosDivergenciaPeriodo: divergencia.numeros,
      chamadosDivergencia: divergencia.chamados,
    };
    if (falhaAbertos) {
      otimizaPeriodo.abertos = divergencia.abertos;
      otimizaPeriodo.atrasados = divergencia.atrasados;
    }
  }

  const porLista = new Map<number, SolicitacaoOtimizaLista>();
  for (const item of [...(listaDivergencia ?? []), ...listaAbertos]) {
    porLista.set(item.numero, item);
  }
  const numerosNasLinhas = new Set<number>();
  for (const linha of linhas) {
    linha.chamados = linha.chamados.map((chamado) => {
      numerosNasLinhas.add(chamado.numero);
      const fresco = porLista.get(chamado.numero);
      return fresco ? aplicarListaNoChamado(chamado, fresco) : chamado;
    });
  }

  const numerosEmAndamento = new Set(otimizaPeriodo?.numerosDivergenciaAbertos ?? []);
  const vistosOrfa = new Set<number>();
  const orfaosDivergencia: SolicitacaoOtimizaLista[] = [];
  for (const item of [...(listaDivergencia ?? []), ...listaAbertos]) {
    if (!numerosEmAndamento.has(item.numero) || numerosNasLinhas.has(item.numero)) continue;
    if (vistosOrfa.has(item.numero)) continue;
    vistosOrfa.add(item.numero);
    orfaosDivergencia.push(item);
  }
  const linhasOrfasDivergencia: LinhaDestinada[] = orfaosDivergencia.map((item) =>
    linhaOrfaOtimiza(chamadoDeLista(item))
  );
  const paraTrilha = [...linhas, ...linhasOrfasDivergencia];

  const trilhas = await carregarTrilhasOtimiza(
    paraTrilha.flatMap((linha) =>
      linha.chamados.map((chamado) => ({
        numero: chamado.numero,
        status: chamado.status,
        numeroNota: linha.numero,
        numeroDocumento: linha.numeroDocumento,
      }))
    )
  );
  const idsPorDestinada = new Map(montadas.map((item) => [item.linha.idDestinada, item.idsLinha]));
  for (const linha of paraTrilha) {
    const idsLinha = idsPorDestinada.get(linha.idDestinada) ?? [];
    linha.chamados = linha.chamados.map((chamado) => {
      const gravados = idsLinha.flatMap(
        (id) => camposReaisGravados.get(`${id}|${chamado.numero}`) ?? []
      );
      const doCache =
        trilhas.get(chaveTrilhaOtimiza(chamado.numero, linha.numero, linha.numeroDocumento)) ?? null;
      const fresco = porLista.get(chamado.numero);
      const fallback =
        trilhaFallbackDoTipo(fresco?.requestType, chamado.etapa) ??
        trilhaFallbackDaEtapa(chamado.etapa);
      return {
        ...chamado,
        trilha: completarCamposDivergencia(
          enriquecerCamposDaObservacao(doCache) ?? fallback,
          gravados
        ),
      };
    });
  }

  const data: GradeDestinadas = {
    dataInicio: params.dataInicio,
    dataFim: params.dataFim,
    otimizaIndisponivel,
    otimizaAviso,
    otimizaPeriodo,
    linhas,
    linhasOrfasDivergencia,
  };
  cacheDestinadas.set(chaveCache, { em: Date.now(), data });
  return { data };
}
