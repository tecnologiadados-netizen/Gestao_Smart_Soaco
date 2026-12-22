/**
 * Recebimento — persistência local da conferência às cegas.
 */

import { prisma } from '../config/prisma.js';
import { PERMISSOES } from '../config/permissoes.js';
import { isGrupoMasterNome, isSuperLogin } from '../config/grupoMaster.js';
import {
  RECEBIMENTO_STATUS,
  type RecebimentoStatus,
} from './recebimentoNomusRepository.js';

function parsePermissoesJSON(json: string | null | undefined): string[] {
  if (!json) return [];
  try {
    const arr = JSON.parse(json) as unknown;
    if (!Array.isArray(arr)) return [];
    return arr.filter((p): p is string => typeof p === 'string');
  } catch {
    return [];
  }
}

export type RecebimentoConferenciaLocal = {
  id: number;
  idDocumentoEstoque: number;
  numeroDocumento: string | null;
  status: RecebimentoStatus;
  conferenteUsuarioId: number | null;
  conferenteLogin: string | null;
  conferenteNome: string | null;
  atribuidoEm: Date | null;
  atribuidoPorUsuarioId: number | null;
  atribuidoPorLogin: string | null;
  finalizadoEm: Date | null;
  mesaUltimaAcao: string | null;
  mesaAcaoEm: Date | null;
  mesaAcaoPorUsuarioId: number | null;
  mesaAcaoPorLogin: string | null;
  mesaAceiteJustificativa: string | null;
  cancelamentoMotivo: string | null;
  idDocumentoDevolucaoNomus: number | null;
  numeroDocumentoDevolucao: string | null;
  numeroNfeDevolucao: string | null;
  devolucaoVinculadaEm: Date | null;
  rncNomeArquivo: string | null;
  rncCaminhoArquivo: string | null;
  rncMimeType: string | null;
  rncAnexadoEm: Date | null;
  rncAnexadoPorLogin: string | null;
  rncRegistroId: number | null;
  rncNumero: string | null;
  rncVinculadoEm: Date | null;
  rncVinculadoPorLogin: string | null;
  qualidadeAvisadaEm: Date | null;
  qualidadeMotivo: string | null;
};

export type RecebimentoConferenteOpcao = {
  id: number;
  login: string;
  nome: string | null;
};

function asStatus(raw: string): RecebimentoStatus {
  const vals = Object.values(RECEBIMENTO_STATUS) as string[];
  if (vals.includes(raw)) return raw as RecebimentoStatus;
  return RECEBIMENTO_STATUS.AGUARDANDO_CONFERENTE;
}

function mapRow(row: {
  id: number;
  idDocumentoEstoque: number;
  numeroDocumento: string | null;
  status: string;
  conferenteUsuarioId: number | null;
  conferenteLogin: string | null;
  conferenteNome: string | null;
  atribuidoEm: Date | null;
  atribuidoPorUsuarioId: number | null;
  atribuidoPorLogin: string | null;
  finalizadoEm: Date | null;
  mesaUltimaAcao: string | null;
  mesaAcaoEm: Date | null;
  mesaAcaoPorUsuarioId: number | null;
  mesaAcaoPorLogin: string | null;
  mesaAceiteJustificativa: string | null;
  cancelamentoMotivo: string | null;
  idDocumentoDevolucaoNomus: number | null;
  numeroDocumentoDevolucao: string | null;
  numeroNfeDevolucao: string | null;
  devolucaoVinculadaEm: Date | null;
  rncNomeArquivo: string | null;
  rncCaminhoArquivo: string | null;
  rncMimeType: string | null;
  rncAnexadoEm: Date | null;
  rncAnexadoPorLogin: string | null;
  rncRegistroId: number | null;
  rncNumero: string | null;
  rncVinculadoEm: Date | null;
  rncVinculadoPorLogin: string | null;
  qualidadeAvisadaEm: Date | null;
  qualidadeMotivo: string | null;
}): RecebimentoConferenciaLocal {
  return {
    id: row.id,
    idDocumentoEstoque: row.idDocumentoEstoque,
    numeroDocumento: row.numeroDocumento,
    status: asStatus(row.status),
    conferenteUsuarioId: row.conferenteUsuarioId,
    conferenteLogin: row.conferenteLogin,
    conferenteNome: row.conferenteNome,
    atribuidoEm: row.atribuidoEm,
    atribuidoPorUsuarioId: row.atribuidoPorUsuarioId,
    atribuidoPorLogin: row.atribuidoPorLogin,
    finalizadoEm: row.finalizadoEm,
    mesaUltimaAcao: row.mesaUltimaAcao,
    mesaAcaoEm: row.mesaAcaoEm,
    mesaAcaoPorUsuarioId: row.mesaAcaoPorUsuarioId,
    mesaAcaoPorLogin: row.mesaAcaoPorLogin,
    mesaAceiteJustificativa: row.mesaAceiteJustificativa,
    cancelamentoMotivo: row.cancelamentoMotivo,
    idDocumentoDevolucaoNomus: row.idDocumentoDevolucaoNomus,
    numeroDocumentoDevolucao: row.numeroDocumentoDevolucao,
    numeroNfeDevolucao: row.numeroNfeDevolucao,
    devolucaoVinculadaEm: row.devolucaoVinculadaEm,
    rncNomeArquivo: row.rncNomeArquivo,
    rncCaminhoArquivo: row.rncCaminhoArquivo,
    rncMimeType: row.rncMimeType,
    rncAnexadoEm: row.rncAnexadoEm,
    rncAnexadoPorLogin: row.rncAnexadoPorLogin,
    rncRegistroId: row.rncRegistroId,
    rncNumero: row.rncNumero,
    rncVinculadoEm: row.rncVinculadoEm,
    rncVinculadoPorLogin: row.rncVinculadoPorLogin,
    qualidadeAvisadaEm: row.qualidadeAvisadaEm,
    qualidadeMotivo: row.qualidadeMotivo,
  };
}

export async function listarConferenciasPorStatus(
  status: RecebimentoStatus
): Promise<RecebimentoConferenciaLocal[]> {
  const rows = await prisma.recebimentoConferencia.findMany({
    where: { status },
    orderBy: { id: 'asc' },
  });
  return rows.map(mapRow);
}

/** Conferência ok: a Mesa trocou o tipo no Nomus. Fecha o documento e preserva a contagem no histórico. */
export async function concluirConferenciaPorMovimentacaoAlterada(
  conferenciaId: number
): Promise<RecebimentoConferenciaLocal> {
  const existente = await prisma.recebimentoConferencia.findUnique({
    where: { id: conferenciaId },
  });
  if (!existente) {
    throw new Error('Conferência não encontrada.');
  }
  const agora = new Date();
  const row = await prisma.recebimentoConferencia.update({
    where: { id: conferenciaId },
    data: {
      status: RECEBIMENTO_STATUS.FINALIZADO,
      finalizadoEm: existente.finalizadoEm ?? agora,
      mesaUltimaAcao: 'MOVIMENTACAO_ALTERADA',
      mesaAcaoEm: agora,
    },
  });
  return mapRow(row);
}

export async function listarConferenciasPorDocumentos(
  ids: number[]
): Promise<Map<number, RecebimentoConferenciaLocal>> {
  const map = new Map<number, RecebimentoConferenciaLocal>();
  if (ids.length === 0) return map;
  const rows = await prisma.recebimentoConferencia.findMany({
    where: { idDocumentoEstoque: { in: ids } },
  });
  for (const row of rows) {
    map.set(row.idDocumentoEstoque, mapRow(row));
  }
  return map;
}

export async function obterConferenciaPorDocumento(
  idDocumentoEstoque: number
): Promise<RecebimentoConferenciaLocal | null> {
  const row = await prisma.recebimentoConferencia.findUnique({
    where: { idDocumentoEstoque },
  });
  return row ? mapRow(row) : null;
}

function usuarioEhConferente(opts: {
  login: string;
  grupoNome: string | null;
  grupoAtivo: boolean | null;
  grupoPermissoes: string | null;
  usuarioPermissoes: string | null;
}): boolean {
  // Master recebe todas as permissões automaticamente; conferente é classificação explícita.
  if (isSuperLogin(opts.login) || isGrupoMasterNome(opts.grupoNome)) return false;
  if (opts.grupoAtivo === false) return false;
  const union = new Set([
    ...parsePermissoesJSON(opts.grupoPermissoes),
    ...parsePermissoesJSON(opts.usuarioPermissoes),
  ]);
  return (
    union.has(PERMISSOES.RECEBIMENTO_USUARIO_CONFERENTE) &&
    (union.has(PERMISSOES.RECEBIMENTO_CONFERENTE) || union.has(PERMISSOES.RECEBIMENTO_TOTAL))
  );
}

export async function listarConferentesRecebimento(): Promise<RecebimentoConferenteOpcao[]> {
  const usuarios = await prisma.usuario.findMany({
    where: { ativo: true },
    select: {
      id: true,
      login: true,
      nome: true,
      permissoes: true,
      grupo: { select: { nome: true, ativo: true, permissoes: true } },
    },
    orderBy: [{ nome: 'asc' }, { login: 'asc' }],
  });

  return usuarios
    .filter((u) =>
      usuarioEhConferente({
        login: u.login,
        grupoNome: u.grupo?.nome ?? null,
        grupoAtivo: u.grupo?.ativo ?? null,
        grupoPermissoes: u.grupo?.permissoes ?? null,
        usuarioPermissoes: u.permissoes,
      })
    )
    .map((u) => ({ id: u.id, login: u.login, nome: u.nome }));
}

export async function deliberarConferente(params: {
  idDocumentoEstoque: number;
  numeroDocumento: string | null;
  conferente: RecebimentoConferenteOpcao;
  atribuidoPor: { id: number; login: string };
  mesaAcao?: string;
  /** Reenvio da Mesa: apaga só os itens com divergência e mantém os já conferidos. */
  preservarItensConferidos?: boolean;
}): Promise<RecebimentoConferenciaLocal> {
  const existente = await prisma.recebimentoConferencia.findUnique({
    where: { idDocumentoEstoque: params.idDocumentoEstoque },
  });
  if (existente && asStatus(existente.status) === RECEBIMENTO_STATUS.FINALIZADO) {
    throw new Error('Esta conferência já foi finalizada. Reabra antes de deliberar novamente.');
  }
  if (existente && asStatus(existente.status) === RECEBIMENTO_STATUS.CANCELADO) {
    throw new Error('Esta conferência foi cancelada.');
  }

  const agora = new Date();
  const row = await prisma.$transaction(async (tx) => {
    if (existente?.finalizadoEm) {
      const itens = await tx.recebimentoConferenciaItem.findMany({
        where: { conferenciaId: existente.id },
        orderBy: { id: 'asc' },
      });
      if (itens.length > 0) {
        const [resultados, avaliacoes] = await Promise.all([
          tx.recebimentoInspecaoResultado.findMany({
            where: { conferenciaId: existente.id },
            orderBy: { id: 'asc' },
          }),
          tx.recebimentoInspecaoAvaliacao.findMany({
            where: { conferenciaId: existente.id },
            include: { anexos: { orderBy: { id: 'asc' } } },
          }),
        ]);
        const inspecoes = new Map<number, InspecaoCicloArquivada>();
        for (const resultado of resultados) {
          const atual = inspecoes.get(resultado.idItemDocumento) ?? {
            idItem: resultado.idItemDocumento,
            criterios: [],
            avaliacao: null,
            observacao: null,
          };
          atual.criterios.push({
            nome: resultado.nomeCaracteristica,
            valorEncontrado: resultado.valorEncontrado,
            conforme: resultado.conforme,
          });
          inspecoes.set(resultado.idItemDocumento, atual);
        }
        for (const avaliacao of avaliacoes) {
          const atual = inspecoes.get(avaliacao.idItemDocumento) ?? {
            idItem: avaliacao.idItemDocumento,
            criterios: [],
            avaliacao: null,
            observacao: null,
          };
          atual.avaliacao = avaliacao.avaliacao;
          atual.observacao = avaliacao.observacao;
          atual.qtdeReprovada = avaliacao.qtdeReprovada;
          atual.tratativa = avaliacao.tratativa;
          atual.anexoNome =
            avaliacao.anexos.length > 0
              ? avaliacao.anexos.map((anexo) => anexo.nome).join(', ')
              : avaliacao.anexoNome;
          atual.anexos = avaliacao.anexos.map((anexo) => ({
            id: anexo.id,
            nome: anexo.nome,
            caminho: anexo.caminho,
            mime: anexo.mime,
          }));
          atual.rncNumero = avaliacao.rncNumero;
          inspecoes.set(avaliacao.idItemDocumento, atual);
        }
        await tx.recebimentoConferenciaCiclo.create({
          data: {
            conferenciaId: existente.id,
            statusRetorno: existente.status,
            conferenteUsuarioId: existente.conferenteUsuarioId,
            conferenteLogin: existente.conferenteLogin,
            conferenteNome: existente.conferenteNome,
            atribuidoEm: existente.atribuidoEm,
            finalizadoEm: existente.finalizadoEm,
            itensJson: JSON.stringify({ itens: itens.map(mapItem), inspecoes: [...inspecoes.values()] }),
            rncRegistroId: existente.rncRegistroId,
            rncNumero: existente.rncNumero,
            rncVinculadoEm: existente.rncVinculadoEm,
            rncVinculadoPorLogin: existente.rncVinculadoPorLogin,
          },
        });
        await tx.recebimentoInspecaoResultado.deleteMany({ where: { conferenciaId: existente.id } });
        await tx.recebimentoInspecaoAvaliacao.deleteMany({ where: { conferenciaId: existente.id } });
      }
    }

    const atualizado = await tx.recebimentoConferencia.upsert({
      where: { idDocumentoEstoque: params.idDocumentoEstoque },
      create: {
        idDocumentoEstoque: params.idDocumentoEstoque,
        numeroDocumento: params.numeroDocumento,
        status: RECEBIMENTO_STATUS.EM_CONFERENCIA,
        conferenteUsuarioId: params.conferente.id,
        conferenteLogin: params.conferente.login,
        conferenteNome: params.conferente.nome,
        atribuidoEm: agora,
        atribuidoPorUsuarioId: params.atribuidoPor.id,
        atribuidoPorLogin: params.atribuidoPor.login,
        mesaUltimaAcao: params.mesaAcao ?? null,
        mesaAcaoEm: params.mesaAcao ? agora : null,
        mesaAcaoPorUsuarioId: params.mesaAcao ? params.atribuidoPor.id : null,
        mesaAcaoPorLogin: params.mesaAcao ? params.atribuidoPor.login : null,
      },
      update: {
        numeroDocumento: params.numeroDocumento,
        status: RECEBIMENTO_STATUS.EM_CONFERENCIA,
        conferenteUsuarioId: params.conferente.id,
        conferenteLogin: params.conferente.login,
        conferenteNome: params.conferente.nome,
        atribuidoEm: agora,
        atribuidoPorUsuarioId: params.atribuidoPor.id,
        atribuidoPorLogin: params.atribuidoPor.login,
        iniciadoEm: null,
        finalizadoEm: null,
        mesaUltimaAcao: params.mesaAcao ?? null,
        mesaAcaoEm: params.mesaAcao ? agora : null,
        mesaAcaoPorUsuarioId: params.mesaAcao ? params.atribuidoPor.id : null,
        mesaAcaoPorLogin: params.mesaAcao ? params.atribuidoPor.login : null,
        mesaAceiteJustificativa: null,
        idDocumentoDevolucaoNomus: null,
        numeroDocumentoDevolucao: null,
        numeroNfeDevolucao: null,
        devolucaoVinculadaEm: null,
        rncRegistroId: null,
        rncNumero: null,
        rncVinculadoEm: null,
        rncVinculadoPorLogin: null,
        rncNomeArquivo: null,
        rncCaminhoArquivo: null,
        rncMimeType: null,
        rncAnexadoEm: null,
        rncAnexadoPorLogin: null,
        qualidadeAvisadaEm: null,
        qualidadeMotivo: null,
      },
    });
    if (existente) {
      await tx.recebimentoConferenciaItem.deleteMany({
        where: params.preservarItensConferidos
          ? { conferenciaId: atualizado.id, conferido: false }
          : { conferenciaId: atualizado.id },
      });
    }
    return atualizado;
  });
  return mapRow(row);
}

/** Conferências ainda na fila da Mesa, inclusive as que o Nomus já tirou da pré-entrada. */
export async function listarConferenciasAbertasMesa(): Promise<RecebimentoConferenciaLocal[]> {
  const rows = await prisma.recebimentoConferencia.findMany({
    where: {
      status: {
        notIn: [RECEBIMENTO_STATUS.FINALIZADO, RECEBIMENTO_STATUS.CANCELADO],
      },
    },
    orderBy: [{ atribuidoEm: 'desc' }, { id: 'desc' }],
  });
  return rows.map(mapRow);
}

export async function listarPendenciasConferente(
  conferenteUsuarioId: number
): Promise<RecebimentoConferenciaLocal[]> {
  const rows = await prisma.recebimentoConferencia.findMany({
    where: {
      conferenteUsuarioId,
      status: {
        in: [
          RECEBIMENTO_STATUS.EM_CONFERENCIA,
          RECEBIMENTO_STATUS.AGUARDANDO_QUALIDADE,
          RECEBIMENTO_STATUS.AGUARDANDO_COMPRAS,
        ],
      },
    },
    orderBy: [{ atribuidoEm: 'desc' }, { id: 'desc' }],
  });
  return rows.map(mapRow);
}

export type RecebimentoConferenciaEnviadaResumo = RecebimentoConferenciaLocal & {
  qtdeVoltas: number;
  enviadoEm: Date | null;
  conferenteEnvioNome: string | null;
  conferenteEnvioLogin: string | null;
  emNovaConferencia: boolean;
};

/** Deliberações da Mesa: o conferente já foi escolhido, esteja a contagem em andamento ou encerrada. */
export async function listarDeliberacoesMesa(): Promise<RecebimentoConferenciaLocal[]> {
  const rows = await prisma.recebimentoConferencia.findMany({
    where: { atribuidoEm: { not: null } },
    orderBy: [{ atribuidoEm: 'desc' }, { id: 'desc' }],
  });
  return rows.map(mapRow);
}

/** Conferências que já voltaram à Mesa pelo menos uma vez, inclusive as reabertas depois. */
export async function listarConferenciasEnviadas(): Promise<RecebimentoConferenciaEnviadaResumo[]> {
  const rows = await prisma.recebimentoConferencia.findMany({
    where: {
      OR: [{ finalizadoEm: { not: null } }, { ciclos: { some: {} } }],
    },
    include: {
      ciclos: {
        select: {
          finalizadoEm: true,
          conferenteNome: true,
          conferenteLogin: true,
        },
        orderBy: [{ finalizadoEm: 'asc' }, { id: 'asc' }],
      },
    },
  });

  return rows
    .map((row) => {
      const ultimoCiclo = row.ciclos.length > 0 ? row.ciclos[row.ciclos.length - 1] : null;
      const enviadaAtual = row.finalizadoEm != null;
      return {
        ...mapRow(row),
        qtdeVoltas: row.ciclos.length + (enviadaAtual ? 1 : 0),
        enviadoEm: enviadaAtual ? row.finalizadoEm : (ultimoCiclo?.finalizadoEm ?? null),
        conferenteEnvioNome: enviadaAtual
          ? row.conferenteNome
          : (ultimoCiclo?.conferenteNome ?? row.conferenteNome),
        conferenteEnvioLogin: enviadaAtual
          ? row.conferenteLogin
          : (ultimoCiclo?.conferenteLogin ?? row.conferenteLogin),
        emNovaConferencia: asStatus(row.status) === RECEBIMENTO_STATUS.EM_CONFERENCIA,
      };
    })
    .sort((a, b) => (b.enviadoEm?.getTime() ?? 0) - (a.enviadoEm?.getTime() ?? 0));
}

export const RECEBIMENTO_TENTATIVAS_MAX = 3;

/** Zero é quantidade válida: o item constava na nota e não veio no físico. */
export function qtdeFisicaInformadaValida(qtde: number): boolean {
  return Number.isFinite(qtde) && qtde >= 0;
}

export function qtdeFisicaConfere(informada: number, esperada: number): boolean {
  if (!qtdeFisicaInformadaValida(informada) || !Number.isFinite(esperada)) return false;
  return Math.abs(Number(informada.toFixed(4)) - Number(esperada.toFixed(4))) < 0.00005;
}

export type RecebimentoContagemLinha = {
  id: number;
  codigoInformado: string;
  qtdeInformada: number;
  idItemDocumento: number | null;
  idProduto: number | null;
  descricaoProduto: string | null;
  unidadeMedida: string | null;
  tentativas: number;
  conferido: boolean;
};

function mapItem(row: {
  id: number;
  codigoInformado: string;
  qtdeInformada: number;
  idItemDocumento: number | null;
  idProduto: number | null;
  descricaoProduto: string | null;
  unidadeMedida: string | null;
  tentativas: number;
  conferido: boolean;
}): RecebimentoContagemLinha {
  return {
    id: row.id,
    codigoInformado: row.codigoInformado,
    qtdeInformada: row.qtdeInformada,
    idItemDocumento: row.idItemDocumento,
    idProduto: row.idProduto,
    descricaoProduto: row.descricaoProduto,
    unidadeMedida: row.unidadeMedida,
    tentativas: row.tentativas,
    conferido: row.conferido,
  };
}

export async function listarItensContagem(conferenciaId: number): Promise<RecebimentoContagemLinha[]> {
  const rows = await prisma.recebimentoConferenciaItem.findMany({
    where: { conferenciaId },
    orderBy: { id: 'asc' },
  });
  return rows.map(mapItem);
}

export type InspecaoCicloArquivada = {
  idItem: number;
  criterios: Array<{ nome: string; valorEncontrado: string | null; conforme: boolean | null }>;
  avaliacao: string | null;
  observacao: string | null;
  qtdeReprovada?: number | null;
  tratativa?: string | null;
  anexoNome?: string | null;
  anexos?: Array<{ id: number; nome: string; caminho?: string; mime?: string }>;
  rncNumero?: string | null;
};

export type RecebimentoCicloArquivado = {
  status: RecebimentoStatus;
  conferenteUsuarioId: number | null;
  conferenteLogin: string | null;
  conferenteNome: string | null;
  atribuidoEm: Date | null;
  finalizadoEm: Date | null;
  itens: RecebimentoContagemLinha[];
  inspecoes: InspecaoCicloArquivada[];
  rncRegistroId: number | null;
  rncNumero: string | null;
  rncVinculadoEm: Date | null;
  rncVinculadoPorLogin: string | null;
};

function lerSnapshotCiclo(itensJson: string): {
  itens: RecebimentoContagemLinha[];
  inspecoes: InspecaoCicloArquivada[];
} {
  try {
    const parsed = JSON.parse(itensJson) as unknown;
    if (Array.isArray(parsed)) return { itens: parsed as RecebimentoContagemLinha[], inspecoes: [] };
    if (parsed && typeof parsed === 'object' && Array.isArray((parsed as { itens?: unknown }).itens)) {
      const objeto = parsed as { itens: RecebimentoContagemLinha[]; inspecoes?: unknown };
      return {
        itens: objeto.itens,
        inspecoes: Array.isArray(objeto.inspecoes) ? (objeto.inspecoes as InspecaoCicloArquivada[]) : [],
      };
    }
  } catch {
    /* snapshot antigo ou inválido */
  }
  return { itens: [], inspecoes: [] };
}

function mapCicloArquivado(ciclo: {
  statusRetorno: string;
  conferenteUsuarioId: number | null;
  conferenteLogin: string | null;
  conferenteNome: string | null;
  atribuidoEm: Date | null;
  finalizadoEm: Date | null;
  itensJson: string;
  rncRegistroId: number | null;
  rncNumero: string | null;
  rncVinculadoEm: Date | null;
  rncVinculadoPorLogin: string | null;
}): RecebimentoCicloArquivado {
  const snapshot = lerSnapshotCiclo(ciclo.itensJson);
  return {
    status: asStatus(ciclo.statusRetorno),
    conferenteUsuarioId: ciclo.conferenteUsuarioId,
    conferenteLogin: ciclo.conferenteLogin,
    conferenteNome: ciclo.conferenteNome,
    atribuidoEm: ciclo.atribuidoEm,
    finalizadoEm: ciclo.finalizadoEm,
    itens: snapshot.itens,
    inspecoes: snapshot.inspecoes,
    rncRegistroId: ciclo.rncRegistroId,
    rncNumero: ciclo.rncNumero,
    rncVinculadoEm: ciclo.rncVinculadoEm,
    rncVinculadoPorLogin: ciclo.rncVinculadoPorLogin,
  };
}

export async function listarCiclosConferencia(
  conferenciaId: number
): Promise<RecebimentoCicloArquivado[]> {
  const ciclos = await prisma.recebimentoConferenciaCiclo.findMany({
    where: { conferenciaId },
    orderBy: [{ finalizadoEm: 'asc' }, { id: 'asc' }],
  });
  return ciclos.map(mapCicloArquivado);
}

export async function obterUltimoCicloConferencia(
  conferenciaId: number
): Promise<RecebimentoCicloArquivado | null> {
  const ciclos = await listarCiclosConferencia(conferenciaId);
  return ciclos.length > 0 ? ciclos[ciclos.length - 1] : null;
}

const ACEITE_JUSTIFICATIVA_MAX = 1000;

/** Motivo obrigatório da ação "Aceitar como está". */
const CANCELAMENTO_MOTIVO_MAX = 1000;

/** Motivo obrigatório para cancelar a conferência na Mesa. */
export function normalizarMotivoCancelamento(
  valor: unknown
): { ok: true; texto: string } | { ok: false; erro: string } {
  const texto = typeof valor === 'string' ? valor.trim() : '';
  if (!texto) {
    return { ok: false, erro: 'Informe o motivo do cancelamento.' };
  }
  if (texto.length > CANCELAMENTO_MOTIVO_MAX) {
    return { ok: false, erro: 'O motivo pode ter no máximo 1000 caracteres.' };
  }
  return { ok: true, texto };
}

function mesaAcaoDoStatusRestaurado(status: RecebimentoStatus): string | null {
  if (status === RECEBIMENTO_STATUS.TRATAMENTO_COMPRAS) return 'TRATAMENTO_COMPRAS';
  if (
    status === RECEBIMENTO_STATUS.AGUARDANDO_DEVOLUCAO ||
    status === RECEBIMENTO_STATUS.DEVOLUCAO_VINCULADA
  ) {
    return 'DEVOLVER_MATERIAL';
  }
  if (status === RECEBIMENTO_STATUS.AGUARDANDO_COMPRAS) return 'RNC_INSPECAO';
  return null;
}

function qualidadeMotivoRestaurado(
  status: RecebimentoStatus,
  inspecoes: InspecaoCicloArquivada[]
): string | null {
  if (status === RECEBIMENTO_STATUS.AGUARDANDO_COMPRAS) return 'inspecao';
  if (status !== RECEBIMENTO_STATUS.AGUARDANDO_QUALIDADE) return null;
  const reprovadaSemRnc = inspecoes.some(
    (inspecao) => inspecao.avaliacao === 'reprovado' && !inspecao.rncNumero
  );
  return reprovadaSemRnc ? 'inspecao' : 'quantidade';
}

async function idsCaracteristicaPorProduto(
  itens: RecebimentoContagemLinha[]
): Promise<Map<number, Map<string, number>>> {
  const idsProduto = [
    ...new Set(
      itens
        .map((item) => item.idProduto)
        .filter((id): id is number => id != null && Number.isInteger(id) && id > 0)
    ),
  ];
  const porProduto = new Map<number, Map<string, number>>();
  if (idsProduto.length === 0) return porProduto;
  try {
    const { carregarPlanosInspecao } = await import('./recebimentoInspecaoNomus.js');
    const planos = await carregarPlanosInspecao(idsProduto);
    for (const [idProduto, criterios] of planos) {
      const porNome = new Map<string, number>();
      for (const criterio of criterios) {
        porNome.set(criterio.nome.trim().toLocaleLowerCase('pt-BR'), criterio.idCaracteristica);
      }
      porProduto.set(idProduto, porNome);
    }
  } catch {
    /* o histórico da volta restaurada usa o nome do critério */
  }
  return porProduto;
}

/**
 * Desfaz o envio ao conferente enquanto a contagem está em andamento.
 * No primeiro envio o documento volta a aguardar a Mesa. No reenvio, restaura a volta anterior.
 */
export async function retirarConferenciaEmAndamento(
  idDocumentoEstoque: number
): Promise<RecebimentoConferenciaLocal> {
  const existente = await prisma.recebimentoConferencia.findUnique({
    where: { idDocumentoEstoque },
  });
  if (!existente || asStatus(existente.status) !== RECEBIMENTO_STATUS.EM_CONFERENCIA) {
    throw new Error('Só é possível cancelar a conferência enquanto ela está em andamento.');
  }

  const ultimoCiclo = await prisma.recebimentoConferenciaCiclo.findFirst({
    where: { conferenciaId: existente.id },
    orderBy: [{ finalizadoEm: 'desc' }, { id: 'desc' }],
  });
  const snapshot = ultimoCiclo ? mapCicloArquivado(ultimoCiclo) : null;
  const idsPorProduto = snapshot
    ? await idsCaracteristicaPorProduto(snapshot.itens)
    : new Map<number, Map<string, number>>();

  const row = await prisma.$transaction(async (tx) => {
    const atual = await tx.recebimentoConferencia.findUnique({ where: { id: existente.id } });
    if (!atual || asStatus(atual.status) !== RECEBIMENTO_STATUS.EM_CONFERENCIA) {
      throw new Error('Só é possível cancelar a conferência enquanto ela está em andamento.');
    }

    await tx.recebimentoInspecaoResultado.deleteMany({ where: { conferenciaId: atual.id } });
    await tx.recebimentoInspecaoAvaliacao.deleteMany({ where: { conferenciaId: atual.id } });
    await tx.recebimentoConferenciaItem.deleteMany({ where: { conferenciaId: atual.id } });

    if (!ultimoCiclo || !snapshot) {
      return tx.recebimentoConferencia.update({
        where: { id: atual.id },
        data: {
          status: RECEBIMENTO_STATUS.AGUARDANDO_CONFERENTE,
          conferenteUsuarioId: null,
          conferenteLogin: null,
          conferenteNome: null,
          atribuidoEm: null,
          atribuidoPorUsuarioId: null,
          atribuidoPorLogin: null,
          iniciadoEm: null,
          finalizadoEm: null,
          mesaUltimaAcao: null,
          mesaAcaoEm: null,
          mesaAcaoPorUsuarioId: null,
          mesaAcaoPorLogin: null,
          mesaAceiteJustificativa: null,
          cancelamentoMotivo: null,
          idDocumentoDevolucaoNomus: null,
          numeroDocumentoDevolucao: null,
          numeroNfeDevolucao: null,
          devolucaoVinculadaEm: null,
          rncNomeArquivo: null,
          rncCaminhoArquivo: null,
          rncMimeType: null,
          rncAnexadoEm: null,
          rncAnexadoPorLogin: null,
          rncRegistroId: null,
          rncNumero: null,
          rncVinculadoEm: null,
          rncVinculadoPorLogin: null,
          qualidadeAvisadaEm: null,
          qualidadeMotivo: null,
        },
      });
    }

    const produtoPorItem = new Map<number, number>();
    for (const item of snapshot.itens) {
      if (item.idItemDocumento == null) continue;
      await tx.recebimentoConferenciaItem.create({
        data: {
          conferenciaId: atual.id,
          codigoInformado: item.codigoInformado,
          qtdeInformada: item.qtdeInformada,
          idItemDocumento: item.idItemDocumento,
          idProduto: item.idProduto,
          descricaoProduto: item.descricaoProduto,
          unidadeMedida: item.unidadeMedida,
          tentativas: item.tentativas,
          conferido: item.conferido,
        },
      });
      if (item.idProduto != null) produtoPorItem.set(item.idItemDocumento, item.idProduto);
    }

    for (const inspecao of snapshot.inspecoes) {
      const idProduto = produtoPorItem.get(inspecao.idItem) ?? 0;
      const idsDoProduto = idsPorProduto.get(idProduto);
      const usados = new Set<number>();
      for (const [indice, criterio] of inspecao.criterios.entries()) {
        const nomeChave = criterio.nome.trim().toLocaleLowerCase('pt-BR');
        let idCaracteristica = idsDoProduto?.get(nomeChave) ?? -(indice + 1);
        while (usados.has(idCaracteristica)) idCaracteristica -= 1;
        usados.add(idCaracteristica);
        await tx.recebimentoInspecaoResultado.create({
          data: {
            conferenciaId: atual.id,
            idItemDocumento: inspecao.idItem,
            idProduto,
            idCaracteristicaNomus: idCaracteristica,
            nomeCaracteristica: criterio.nome,
            valorEncontrado: criterio.valorEncontrado,
            conforme: criterio.conforme,
          },
        });
      }
      if (!inspecao.avaliacao) continue;
      const avaliacao = await tx.recebimentoInspecaoAvaliacao.create({
        data: {
          conferenciaId: atual.id,
          idItemDocumento: inspecao.idItem,
          idProduto,
          avaliacao: inspecao.avaliacao,
          observacao: inspecao.observacao,
          qtdeReprovada: inspecao.qtdeReprovada ?? null,
          tratativa: inspecao.tratativa ?? null,
          anexoNome: inspecao.anexoNome ?? null,
          rncNumero: inspecao.rncNumero ?? null,
        },
      });
      for (const anexo of inspecao.anexos ?? []) {
        if (!anexo.caminho || !anexo.nome) continue;
        await tx.recebimentoInspecaoAnexo.create({
          data: {
            avaliacaoId: avaliacao.id,
            nome: anexo.nome,
            caminho: anexo.caminho,
            mime: anexo.mime || 'application/octet-stream',
          },
        });
      }
    }

    await tx.recebimentoConferenciaCiclo.delete({ where: { id: ultimoCiclo.id } });
    const statusRestaurado = snapshot.status;
    return tx.recebimentoConferencia.update({
      where: { id: atual.id },
      data: {
        status: statusRestaurado,
        conferenteUsuarioId: snapshot.conferenteUsuarioId,
        conferenteLogin: snapshot.conferenteLogin,
        conferenteNome: snapshot.conferenteNome,
        atribuidoEm: snapshot.atribuidoEm,
        iniciadoEm: null,
        finalizadoEm: snapshot.finalizadoEm,
        mesaUltimaAcao: mesaAcaoDoStatusRestaurado(statusRestaurado),
        mesaAcaoEm: snapshot.finalizadoEm,
        mesaAcaoPorUsuarioId: null,
        mesaAcaoPorLogin: null,
        mesaAceiteJustificativa: null,
        cancelamentoMotivo: null,
        rncRegistroId: snapshot.rncRegistroId,
        rncNumero: snapshot.rncNumero,
        rncVinculadoEm: snapshot.rncVinculadoEm,
        rncVinculadoPorLogin: snapshot.rncVinculadoPorLogin,
        qualidadeAvisadaEm: null,
        qualidadeMotivo: qualidadeMotivoRestaurado(statusRestaurado, snapshot.inspecoes),
      },
    });
  });

  return mapRow(row);
}

/** Tira o documento da fila da Mesa e registra o cancelamento no histórico. */
export async function cancelarConferencia(params: {
  idDocumentoEstoque: number;
  numeroDocumento: string | null;
  motivo: string;
  usuario: { id: number; login: string };
}): Promise<RecebimentoConferenciaLocal> {
  const existente = await prisma.recebimentoConferencia.findUnique({
    where: { idDocumentoEstoque: params.idDocumentoEstoque },
  });
  const statusAtual = existente ? asStatus(existente.status) : null;
  if (!existente?.conferenteUsuarioId || statusAtual === RECEBIMENTO_STATUS.AGUARDANDO_CONFERENTE) {
    throw new Error('Cancele somente depois de deliberar um conferente.');
  }
  if (statusAtual === RECEBIMENTO_STATUS.FINALIZADO || statusAtual === RECEBIMENTO_STATUS.CANCELADO) {
    throw new Error('Esta conferência não pode ser cancelada.');
  }

  const agora = new Date();
  const data = {
    numeroDocumento: params.numeroDocumento ?? existente?.numeroDocumento ?? null,
    status: RECEBIMENTO_STATUS.CANCELADO,
    finalizadoEm: agora,
    mesaUltimaAcao: 'CANCELAR_CONFERENCIA',
    mesaAcaoEm: agora,
    mesaAcaoPorUsuarioId: params.usuario.id,
    mesaAcaoPorLogin: params.usuario.login,
    cancelamentoMotivo: params.motivo,
  };
  const row = existente
    ? await prisma.recebimentoConferencia.update({ where: { id: existente.id }, data })
    : await prisma.recebimentoConferencia.create({
        data: { idDocumentoEstoque: params.idDocumentoEstoque, ...data },
      });
  return mapRow(row);
}

export function normalizarJustificativaAceite(
  valor: unknown
): { ok: true; texto: string } | { ok: false; erro: string } {
  const texto = typeof valor === 'string' ? valor.trim() : '';
  if (!texto) {
    return { ok: false, erro: 'Informe a justificativa para aceitar a quantidade como está.' };
  }
  if (texto.length > ACEITE_JUSTIFICATIVA_MAX) {
    return { ok: false, erro: 'A justificativa pode ter no máximo 1000 caracteres.' };
  }
  return { ok: true, texto };
}

export async function registrarAcaoMesa(params: {
  conferenciaId: number;
  acao: string;
  status: RecebimentoStatus;
  usuario: { id: number; login: string };
  justificativa?: string | null;
  devolucao?: {
    idDocumento: number;
    numeroDocumentoFiscal: string | null;
    numeroNfe: string | null;
  } | null;
}): Promise<RecebimentoConferenciaLocal> {
  const agora = new Date();
  const row = await prisma.recebimentoConferencia.update({
    where: { id: params.conferenciaId },
    data: {
      status: params.status,
      mesaUltimaAcao: params.acao,
      mesaAcaoEm: agora,
      mesaAcaoPorUsuarioId: params.usuario.id,
      mesaAcaoPorLogin: params.usuario.login,
      mesaAceiteJustificativa: params.justificativa ?? null,
      idDocumentoDevolucaoNomus: params.devolucao?.idDocumento ?? null,
      numeroDocumentoDevolucao: params.devolucao?.numeroDocumentoFiscal ?? null,
      numeroNfeDevolucao: params.devolucao?.numeroNfe ?? null,
      devolucaoVinculadaEm: params.devolucao ? agora : null,
    },
  });
  return mapRow(row);
}

export async function vincularDocumentoDevolucao(params: {
  conferenciaId: number;
  idDocumento: number;
  numeroDocumentoFiscal: string | null;
  numeroNfe: string | null;
}): Promise<RecebimentoConferenciaLocal> {
  const agora = new Date();
  const row = await prisma.recebimentoConferencia.update({
    where: { id: params.conferenciaId },
    data: {
      status: RECEBIMENTO_STATUS.DEVOLUCAO_VINCULADA,
      idDocumentoDevolucaoNomus: params.idDocumento,
      numeroDocumentoDevolucao: params.numeroDocumentoFiscal,
      numeroNfeDevolucao: params.numeroNfe,
      devolucaoVinculadaEm: agora,
    },
  });
  return mapRow(row);
}

export async function registrarTentativaContagem(params: {
  conferenciaId: number;
  idItemDocumento: number;
  codigoInformado: string;
  qtdeInformada: number;
  idProduto: number | null;
  descricaoProduto: string | null;
  unidadeMedida: string | null;
  acertou: boolean;
}): Promise<{ tentativas: number; conferido: boolean; esgotado: boolean }> {
  const existente = await prisma.recebimentoConferenciaItem.findFirst({
    where: { conferenciaId: params.conferenciaId, idItemDocumento: params.idItemDocumento },
  });
  if (existente?.conferido) {
    throw new Error('Este item já foi conferido.');
  }
  if ((existente?.tentativas ?? 0) >= RECEBIMENTO_TENTATIVAS_MAX) {
    throw new Error('As 3 tentativas deste item já foram usadas.');
  }

  const tentativas = (existente?.tentativas ?? 0) + 1;
  const conferido = params.acertou;
  const data = {
    codigoInformado: params.codigoInformado,
    qtdeInformada: params.qtdeInformada,
    idProduto: params.idProduto,
    descricaoProduto: params.descricaoProduto,
    unidadeMedida: params.unidadeMedida,
    tentativas,
    conferido,
  };

  if (existente) {
    await prisma.recebimentoConferenciaItem.update({ where: { id: existente.id }, data });
  } else {
    await prisma.recebimentoConferenciaItem.create({
      data: {
        conferenciaId: params.conferenciaId,
        idItemDocumento: params.idItemDocumento,
        ...data,
      },
    });
  }

  await prisma.recebimentoConferencia.updateMany({
    where: { id: params.conferenciaId, iniciadoEm: null },
    data: { iniciadoEm: new Date() },
  });

  return {
    tentativas,
    conferido,
    esgotado: !conferido && tentativas >= RECEBIMENTO_TENTATIVAS_MAX,
  };
}

export async function anexarRncConferencia(params: {
  conferenciaId: number;
  nomeArquivo: string;
  caminhoArquivo: string;
  mimeType: string;
  login: string;
}): Promise<RecebimentoConferenciaLocal> {
  const agora = new Date();
  const row = await prisma.recebimentoConferencia.update({
    where: { id: params.conferenciaId },
    data: {
      status: RECEBIMENTO_STATUS.AGUARDANDO_COMPRAS,
      rncNomeArquivo: params.nomeArquivo,
      rncCaminhoArquivo: params.caminhoArquivo,
      rncMimeType: params.mimeType,
      rncAnexadoEm: agora,
      rncAnexadoPorLogin: params.login,
      mesaUltimaAcao: 'RNC_ENVIADA_COMPRAS',
      mesaAcaoEm: agora,
      mesaAcaoPorLogin: params.login,
    },
  });
  return mapRow(row);
}

export async function vincularRncRegistroConferencia(params: {
  conferenciaId: number;
  registroId: number;
  numero: string;
  login: string;
}): Promise<RecebimentoConferenciaLocal> {
  const agora = new Date();
  const row = await prisma.recebimentoConferencia.update({
    where: { id: params.conferenciaId },
    data: {
      status: RECEBIMENTO_STATUS.AGUARDANDO_COMPRAS,
      rncRegistroId: params.registroId,
      rncNumero: params.numero,
      rncVinculadoEm: agora,
      rncVinculadoPorLogin: params.login,
      mesaUltimaAcao: 'RNC_VINCULADA',
      mesaAcaoEm: agora,
      mesaAcaoPorLogin: params.login,
    },
  });
  return mapRow(row);
}

export async function devolverConferenciaParaMesa(params: {
  conferenciaId: number;
  status?: RecebimentoStatus;
  qualidadeMotivo?: string | null;
  rnc?: { registroId: number; numero: string; login: string | null } | null;
}): Promise<RecebimentoConferenciaLocal> {
  const agora = new Date();
  const row = await prisma.recebimentoConferencia.update({
    where: { id: params.conferenciaId },
    data: {
      status: params.status ?? RECEBIMENTO_STATUS.CONFERIDO,
      finalizadoEm: agora,
      qualidadeMotivo: params.qualidadeMotivo ?? null,
      ...(params.rnc
        ? {
            rncRegistroId: params.rnc.registroId,
            rncNumero: params.rnc.numero,
            rncVinculadoEm: agora,
            rncVinculadoPorLogin: params.rnc.login,
          }
        : {}),
    },
  });
  return mapRow(row);
}

/** RNC da inspeção reprovada. O documento segue para o tratamento do setor de compras. */
export async function concluirRncInspecaoConferencia(params: {
  conferenciaId: number;
  registroId: number;
  numero: string;
  login: string;
}): Promise<RecebimentoConferenciaLocal> {
  const agora = new Date();
  await prisma.recebimentoInspecaoAvaliacao.updateMany({
    where: { conferenciaId: params.conferenciaId, avaliacao: 'reprovado', rncRegistroId: null },
    data: {
      rncRegistroId: params.registroId,
      rncNumero: params.numero,
      rncVinculadoPorLogin: params.login,
    },
  });
  const row = await prisma.recebimentoConferencia.update({
    where: { id: params.conferenciaId },
    data: {
      status: RECEBIMENTO_STATUS.AGUARDANDO_COMPRAS,
      qualidadeMotivo: 'inspecao',
      rncRegistroId: params.registroId,
      rncNumero: params.numero,
      rncVinculadoEm: agora,
      rncVinculadoPorLogin: params.login,
      mesaUltimaAcao: 'RNC_INSPECAO',
      mesaAcaoEm: agora,
      mesaAcaoPorLogin: params.login,
    },
  });
  return mapRow(row);
}
