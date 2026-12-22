import { prisma } from '../config/prisma.js';
import { getNomusPool, isNomusEnabled, nomusQueryWithRetry } from '../config/nomusDb.js';
import { termoParaPadraoLikeSql } from '../utils/textoLivreBusca.js';
import { normasComPreEntradaNomus } from './doubleCheckInRepository.js';
import { formatSqlDateYmd } from './dfcDateUtils.js';
import {
  ehTipoPreEntrada,
  RECEBIMENTO_IDS_TIPO_PRE_ENTRADA_SQL,
  RECEBIMENTO_IDS_TIPOS_ENTRADA_EFETIVA_SQL,
} from './recebimentoNomusRepository.js';
import { PCP_ID_EMPRESA_SO_ACO } from './sql/sqlComprasEstoqueFragments.js';
import { SQL_EXCLUIR_DOCUMENTOS_OCULTOS_DOUBLE_CHECKIN } from './doubleCheckInDocumentosOcultos.js';
import {
  documentoCarregaTarefaFinanceira,
  flagConfereComOrientacao,
  mensagemBloqueioTarefaFinanceira,
  normalizarNumeroNf,
} from '../utils/doubleCheckInTarefaNf.js';

export type TarefaFinanceiraNota = {
  itemId: number;
  gerarContasPagar: boolean;
  observacao: string | null;
  criadoPor: string;
  criadoEm: string;
  flagConfere: boolean;
  bloqueio: string | null;
};

export type TarefaListaItem = {
  id: number;
  tarefaId: number;
  numeroNf: string;
  nomeFornecedor: string | null;
  valorTotal: number | null;
  gerarContasPagar: boolean;
  observacao: string | null;
  status: 'pendente' | 'concluida';
  criadoEm: string;
  criadoPor: string;
  destinatarios: string[];
  copias: string[];
  idDocumentoEstoque: number | null;
  concluidoEm: string | null;
  concluidoPor: string | null;
};

export type NovaTarefaItemInput = {
  numeroNf: string;
  nomeFornecedor: string | null;
  valorTotal: number | null;
  gerarContasPagar: boolean;
  observacao: string | null;
};

export type DestinatarioTarefa = {
  usuarioId: number;
  nome: string | null;
  email: string;
  papel: 'para' | 'copia';
};

export type SugestaoNotaDestinada = {
  id: number;
  numero: string;
  nomeFornecedor: string | null;
  valorTotal: number | null;
  dataEmissao: string | null;
  /** Já existe pré-entrada ou entrada efetivada dessa NF no Nomus. */
  lancada: boolean;
};

const SQL_VALOR_NF = `
CASE
  WHEN n.xml LIKE '%<vNF>%</vNF>%' THEN
    CAST(SUBSTRING_INDEX(SUBSTRING_INDEX(n.xml, '</vNF>', 1), '<vNF>', -1) AS DECIMAL(18,2))
  ELSE NULL
END`.trim();

function valorNota(valor: unknown): number | null {
  if (valor == null || valor === '') return null;
  const n = typeof valor === 'number' ? valor : Number(String(valor).replace(',', '.'));
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100) / 100;
}

const OBS_MAX = 2000;

function nomeExibicao(nome: string | null | undefined, login: string): string {
  const n = String(nome ?? '').trim();
  return n || login;
}

export async function listarTarefas(): Promise<TarefaListaItem[]> {
  const rows = await prisma.doubleCheckInTarefaItem.findMany({
    include: {
      tarefa: {
        include: { destinatarios: { select: { nome: true, email: true, papel: true } } },
      },
    },
    orderBy: { id: 'desc' },
  });
  return rows.map((row) => ({
    id: row.id,
    tarefaId: row.tarefaId,
    numeroNf: row.numeroNf,
    nomeFornecedor: row.nomeFornecedor,
    valorTotal: valorNota(row.valorTotal),
    gerarContasPagar: row.gerarContasPagar,
    observacao: row.observacao,
    status: row.status === 'concluida' ? 'concluida' : 'pendente',
    criadoEm: row.tarefa.criadoEm.toISOString(),
    criadoPor: nomeExibicao(row.tarefa.criadoPorNome, row.tarefa.criadoPorLogin),
    destinatarios: row.tarefa.destinatarios
      .filter((d) => d.papel !== 'copia')
      .map((d) => d.nome?.trim() || d.email),
    copias: row.tarefa.destinatarios
      .filter((d) => d.papel === 'copia')
      .map((d) => d.nome?.trim() || d.email),
    idDocumentoEstoque: row.idDocumentoEstoque,
    concluidoEm: row.concluidoEm?.toISOString() ?? null,
    concluidoPor: row.concluidoPorLogin,
  }));
}

export async function listarUsuariosEmailTarefa(): Promise<
  Array<{ id: number; login: string; nome: string | null; email: string | null }>
> {
  const rows = await prisma.usuario.findMany({
    where: { ativo: true, email: { not: null } },
    select: { id: true, login: true, nome: true, email: true },
    orderBy: [{ nome: 'asc' }, { login: 'asc' }],
  });
  return rows
    .map((u) => ({
      id: u.id,
      login: u.login,
      nome: u.nome,
      email: u.email?.trim() || null,
    }))
    .filter((u) => Boolean(u.email?.includes('@')));
}

export async function buscarSugestoesNotaDestinada(
  termo: string
): Promise<{ notas: SugestaoNotaDestinada[]; erro?: string }> {
  const q = termo.trim();
  if (q.length < 1) return { notas: [] };
  if (!isNomusEnabled()) return { notas: [], erro: 'NOMUS_DB_URL não configurado' };
  const pool = getNomusPool();
  if (!pool) return { notas: [], erro: 'NOMUS_DB_URL não configurado' };
  const like = termoParaPadraoLikeSql(q);
  const sql = `
SELECT
  n.id AS id,
  TRIM(n.numero) AS numero,
  NULLIF(TRIM(n.nomeFornecedor), '') AS nomeFornecedor,
  ${SQL_VALOR_NF} AS valorTotal,
  DATE(n.dataHoraEmissao) AS dataEmissao,
  n.idDocumentoEntrada AS idDocumentoEntrada
FROM nfedestinadaimportada n
WHERE n.idEmpresa = ${PCP_ID_EMPRESA_SO_ACO}
  AND (
    TRIM(n.numero) LIKE ?
    OR IFNULL(n.nomeFornecedor, '') LIKE ?
  )
ORDER BY n.dataHoraEmissao DESC, n.id DESC
LIMIT 15
`.trim();
  try {
    const [rows] = await nomusQueryWithRetry<Record<string, unknown>[]>(pool, sql, [like, like]);
    const lista = Array.isArray(rows) ? rows : [];
    const vistas = new Set<string>();
    const notas: SugestaoNotaDestinada[] = [];
    for (const row of lista) {
      const numero = String(row.numero ?? '').trim();
      if (!numero || vistas.has(numero)) continue;
      vistas.add(numero);
      const fornecedor = row.nomeFornecedor == null ? null : String(row.nomeFornecedor).trim() || null;
      const idDocumento = Number(row.idDocumentoEntrada);
      notas.push({
        id: Number(row.id) || notas.length + 1,
        numero,
        nomeFornecedor: fornecedor,
        valorTotal: valorNota(row.valorTotal),
        dataEmissao: formatSqlDateYmd(row.dataEmissao),
        lancada: Number.isFinite(idDocumento) && idDocumento > 0,
      });
    }
    const lancadas = await numerosComDocumentoLancado(notas.map((nota) => nota.numero));
    for (const nota of notas) {
      if (lancadas.has(normalizarNumeroNf(nota.numero))) nota.lancada = true;
    }
    return { notas };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[doubleCheckInTarefa] sugestões de nota:', msg);
    return { notas: [], erro: msg };
  }
}

/** NF que já tem pré-entrada ou entrada efetivada no Nomus. */
async function numerosComDocumentoLancado(numeros: string[]): Promise<Set<string>> {
  const achados = new Set<string>();
  const normas = [...new Set(numeros.map((n) => normalizarNumeroNf(n)).filter(Boolean))].slice(0, 40);
  if (normas.length === 0 || !isNomusEnabled()) return achados;
  const pool = getNomusPool();
  if (!pool) return achados;
  const marcas = normas.map(() => '?').join(', ');
  const sql = `
SELECT DISTINCT TRIM(nfe.numero) AS numero
FROM documentoestoque de
INNER JOIN nfe ON nfe.idDocumentoEstoque = de.id
WHERE de.idEmpresaEntrada = ${PCP_ID_EMPRESA_SO_ACO}
  AND de.idTipoMovimentacao IN (${RECEBIMENTO_IDS_TIPO_PRE_ENTRADA_SQL}, ${RECEBIMENTO_IDS_TIPOS_ENTRADA_EFETIVA_SQL})
  ${SQL_EXCLUIR_DOCUMENTOS_OCULTOS_DOUBLE_CHECKIN}
  AND nfe.numero IS NOT NULL
  AND TRIM(LEADING '0' FROM TRIM(nfe.numero)) IN (${marcas})
`.trim();
  try {
    const [rows] = await nomusQueryWithRetry<Record<string, unknown>[]>(pool, sql, normas);
    for (const row of Array.isArray(rows) ? rows : []) {
      const norm = normalizarNumeroNf(String(row.numero ?? ''));
      if (norm) achados.add(norm);
    }
  } catch (err) {
    console.error(
      '[doubleCheckInTarefa] notas já lançadas:',
      err instanceof Error ? err.message : err
    );
  }
  return achados;
}

/** Fornecedor e valor da nota destinada, pela chave normalizada do número. */
export async function resolverDadosNotasDestinadas(
  numeros: string[]
): Promise<Map<string, { nomeFornecedor: string | null; valorTotal: number | null }>> {
  const mapa = new Map<string, { nomeFornecedor: string | null; valorTotal: number | null }>();
  const normas = [...new Set(numeros.map((n) => normalizarNumeroNf(n)).filter(Boolean))].slice(0, 40);
  if (normas.length === 0 || !isNomusEnabled()) return mapa;
  const pool = getNomusPool();
  if (!pool) return mapa;
  const marcas = normas.map(() => '?').join(', ');
  const sql = `
SELECT
  TRIM(n.numero) AS numero,
  NULLIF(TRIM(n.nomeFornecedor), '') AS nomeFornecedor,
  ${SQL_VALOR_NF} AS valorTotal
FROM nfedestinadaimportada n
WHERE n.idEmpresa = ${PCP_ID_EMPRESA_SO_ACO}
  AND TRIM(LEADING '0' FROM TRIM(n.numero)) IN (${marcas})
ORDER BY n.dataHoraEmissao DESC, n.id DESC
LIMIT 80
`.trim();
  const [rows] = await nomusQueryWithRetry<Record<string, unknown>[]>(pool, sql, normas);
  for (const row of Array.isArray(rows) ? rows : []) {
    const norm = normalizarNumeroNf(String(row.numero ?? ''));
    if (!norm || mapa.has(norm)) continue;
    const fornecedor = row.nomeFornecedor == null ? null : String(row.nomeFornecedor).trim() || null;
    mapa.set(norm, { nomeFornecedor: fornecedor, valorTotal: valorNota(row.valorTotal) });
  }
  return mapa;
}

export async function criarTarefaFinanceira(input: {
  criadoPorId: number;
  criadoPorLogin: string;
  criadoPorNome: string | null;
  itens: NovaTarefaItemInput[];
  destinatarios: DestinatarioTarefa[];
}): Promise<{ id: number; itens: NovaTarefaItemInput[] }> {
  if (input.itens.length === 0) throw new Error('Informe ao menos uma nota fiscal.');
  const para = input.destinatarios.filter((d) => d.papel !== 'copia');
  if (para.length === 0) throw new Error('Selecione ao menos um destinatário com e-mail.');

  const preparados: Array<NovaTarefaItemInput & { numeroNfNorm: string }> = [];
  const vistos = new Set<string>();
  for (const item of input.itens) {
    const numeroNf = item.numeroNf.trim();
    const numeroNfNorm = normalizarNumeroNf(numeroNf);
    if (!numeroNfNorm) throw new Error('Informe o número da nota fiscal em todas as linhas.');
    if (vistos.has(numeroNfNorm)) throw new Error(`A nota ${numeroNf} está repetida neste envio.`);
    vistos.add(numeroNfNorm);
    const observacao = item.observacao?.trim() || null;
    if (observacao && observacao.length > OBS_MAX) {
      throw new Error('A observação passa de 2000 caracteres.');
    }
    preparados.push({
      numeroNf,
      numeroNfNorm,
      nomeFornecedor: item.nomeFornecedor?.trim() || null,
      valorTotal: valorNota(item.valorTotal),
      gerarContasPagar: item.gerarContasPagar,
      observacao,
    });
  }

  try {
    const oficiais = await resolverDadosNotasDestinadas(preparados.map((item) => item.numeroNfNorm));
    for (const item of preparados) {
      const oficial = oficiais.get(item.numeroNfNorm);
      if (!oficial) continue;
      item.nomeFornecedor = oficial.nomeFornecedor;
      item.valorTotal = oficial.valorTotal;
    }
  } catch (err) {
    console.error('[doubleCheckInTarefa] fornecedor/valor da nota:', err instanceof Error ? err.message : err);
  }

  const existentes = await prisma.doubleCheckInTarefaItem.findMany({
    where: { status: 'pendente', numeroNfNorm: { in: [...vistos] } },
    select: { numeroNf: true },
  });
  if (existentes.length > 0) {
    const nums = existentes.map((e) => e.numeroNf).join(', ');
    throw new Error(`Já existe tarefa pendente para a nota ${nums}.`);
  }

  const agora = new Date();
  const criada = await prisma.doubleCheckInTarefa.create({
    data: {
      criadoPorId: input.criadoPorId,
      criadoPorLogin: input.criadoPorLogin,
      criadoPorNome: input.criadoPorNome,
      criadoEm: agora,
      enviadoEm: agora,
      itens: {
        create: preparados.map((item) => ({
          numeroNf: item.numeroNf,
          numeroNfNorm: item.numeroNfNorm,
          nomeFornecedor: item.nomeFornecedor,
          valorTotal: item.valorTotal,
          gerarContasPagar: item.gerarContasPagar,
          observacao: item.observacao,
          status: 'pendente',
        })),
      },
      destinatarios: {
        create: input.destinatarios.map((d) => ({
          usuarioId: d.usuarioId,
          nome: d.nome,
          email: d.email,
          papel: d.papel === 'copia' ? 'copia' : 'para',
        })),
      },
    },
  });
  return {
    id: criada.id,
    itens: preparados.map((item) => ({
      numeroNf: item.numeroNf,
      nomeFornecedor: item.nomeFornecedor,
      valorTotal: item.valorTotal,
      gerarContasPagar: item.gerarContasPagar,
      observacao: item.observacao,
    })),
  };
}

type NotaParaTarefa = {
  idDocumento: number;
  numeroNfe: string | null;
  idTipoMovimentacao: number | null;
  geraAgendamentoFinanceiro: number;
};

export async function anexarTarefaFinanceiraNasNotas<T extends NotaParaTarefa>(
  notas: T[]
): Promise<Array<T & { tarefaFinanceiro: TarefaFinanceiraNota | null }>> {
  if (notas.length === 0) return [];
  const pendentes = await prisma.doubleCheckInTarefaItem.findMany({
    where: { status: 'pendente' },
    include: {
      tarefa: { select: { criadoPorNome: true, criadoPorLogin: true, criadoEm: true } },
    },
    orderBy: { id: 'asc' },
  });
  const porNorm = new Map<string, (typeof pendentes)[number]>();
  for (const item of pendentes) {
    if (!porNorm.has(item.numeroNfNorm)) porNorm.set(item.numeroNfNorm, item);
  }

  const preEntrada = new Set<string>();
  const normasCandidatas: string[] = [];
  for (const nota of notas) {
    const norm = normalizarNumeroNf(nota.numeroNfe);
    if (!norm || !porNorm.has(norm)) continue;
    if (ehTipoPreEntrada(nota.idTipoMovimentacao)) preEntrada.add(norm);
    else normasCandidatas.push(norm);
  }
  const foraDaGrade = await normasComPreEntradaNomus(normasCandidatas);
  for (const norm of foraDaGrade) preEntrada.add(norm);

  return notas.map((nota) => {
    const norm = normalizarNumeroNf(nota.numeroNfe);
    const item = norm ? porNorm.get(norm) : undefined;
    if (!item) return { ...nota, tarefaFinanceiro: null };
    const carrega = documentoCarregaTarefaFinanceira({
      idTipoMovimentacao: nota.idTipoMovimentacao,
      existeOutraPreEntradaDaMesmaNf:
        preEntrada.has(norm) && !ehTipoPreEntrada(nota.idTipoMovimentacao),
    });
    if (!carrega) return { ...nota, tarefaFinanceiro: null };
    const flagConfere = flagConfereComOrientacao(
      item.gerarContasPagar,
      nota.geraAgendamentoFinanceiro
    );
    return {
      ...nota,
      tarefaFinanceiro: {
        itemId: item.id,
        gerarContasPagar: item.gerarContasPagar,
        observacao: item.observacao,
        criadoPor: nomeExibicao(item.tarefa.criadoPorNome, item.tarefa.criadoPorLogin),
        criadoEm: item.tarefa.criadoEm.toISOString(),
        flagConfere,
        bloqueio: flagConfere ? null : mensagemBloqueioTarefaFinanceira(item.gerarContasPagar),
      },
    };
  });
}

export async function avaliarPendenciaNoDocumento(input: {
  numeroNfe: string | null;
  idTipoMovimentacao: number | null;
  geraAgendamentoFinanceiro: number;
  existeOutraPreEntradaDaMesmaNf: boolean;
}): Promise<{ bloqueio: string | null; itemIds: number[] }> {
  const norm = normalizarNumeroNf(input.numeroNfe);
  if (!norm) return { bloqueio: null, itemIds: [] };
  const carrega = documentoCarregaTarefaFinanceira({
    idTipoMovimentacao: input.idTipoMovimentacao,
    existeOutraPreEntradaDaMesmaNf: input.existeOutraPreEntradaDaMesmaNf,
  });
  if (!carrega) return { bloqueio: null, itemIds: [] };
  const itens = await prisma.doubleCheckInTarefaItem.findMany({
    where: { status: 'pendente', numeroNfNorm: norm },
    select: { id: true, gerarContasPagar: true },
    orderBy: { id: 'asc' },
  });
  if (itens.length === 0) return { bloqueio: null, itemIds: [] };
  const orientacao = itens[0]!.gerarContasPagar;
  const flagConfere = flagConfereComOrientacao(orientacao, input.geraAgendamentoFinanceiro);
  return {
    bloqueio: flagConfere ? null : mensagemBloqueioTarefaFinanceira(orientacao),
    itemIds: flagConfere ? itens.map((i) => i.id) : [],
  };
}

export async function concluirItensTarefa(
  ids: number[],
  usuario: { id: number; login: string },
  idDocumentoEstoque: number
): Promise<void> {
  if (ids.length === 0) return;
  await prisma.doubleCheckInTarefaItem.updateMany({
    where: { id: { in: ids }, status: 'pendente' },
    data: {
      status: 'concluida',
      idDocumentoEstoque,
      concluidoEm: new Date(),
      concluidoPorId: usuario.id,
      concluidoPorLogin: usuario.login,
    },
  });
}
