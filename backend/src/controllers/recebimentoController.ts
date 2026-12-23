/**
 * Recebimento — Gestão Mesa: fila de pré-entrada, detalhe e deliberação do conferente.
 */

import type { Request, Response } from 'express';
import { prisma } from '../config/prisma.js';
import { usuarioTemAcessoMaster } from '../config/grupoMaster.js';
import { PERMISSOES } from '../config/permissoes.js';
import { getPermissoesUsuario } from '../middleware/requirePermission.js';
import {
  queryCabecalhosDocumentosNomus,
  queryDevolucaoCompraPorNfeNomus,
  queryDocumentosNomusPorIds,
  queryDocumentosPreEntradaNomus,
  queryItensDocumentoPreEntradaNomus,
  queryPedidosCompraDoDocumento,
  movimentacaoDeixouPreEntrada,
  RECEBIMENTO_STATUS,
  RECEBIMENTO_STATUS_LABEL,
  type RecebimentoPedidoCompraItem,
  type RecebimentoStatus,
} from '../data/recebimentoNomusRepository.js';
import {
  RECEBIMENTO_CONFERENCIA_WA_CODE,
  ensureRecebimentoConferenciaWhatsappTipo,
  montarMensagemDocumentoEnviadoConferencia,
} from '../config/recebimentoConferenciaAlerta.js';
import { enviarNotificacaoPorTipo } from '../services/whatsappNotificacaoService.js';
import { listarIdsConferenciaDoubleCheckConcluida } from './doubleCheckInController.js';
import {
  cancelarConferencia,
  retirarConferenciaEmAndamento,
  concluirConferenciaPorMovimentacaoAlterada,
  deliberarConferente,
  concluirRncInspecaoConferencia,
  devolverConferenciaParaMesa,
  listarConferenciasAbertasMesa,
  listarConferenciasPorDocumentos,
  listarConferenciasPorStatus,
  listarConferentesRecebimento,
  listarItensContagem,
  listarPendenciasConferente,
  obterConferenciaPorDocumento,
  listarCiclosConferencia,
  listarConferenciasEnviadas,
  listarDeliberacoesMesa,
  qtdeFisicaConfere,
  qtdeFisicaInformadaValida,
  anexarRncConferencia,
  vincularRncRegistroConferencia,
  normalizarJustificativaAceite,
  normalizarMotivoCancelamento,
  registrarAcaoMesa,
  registrarTentativaContagem,
  RECEBIMENTO_TENTATIVAS_MAX,
  vincularDocumentoDevolucao,
  type RecebimentoConferenciaLocal,
  type RecebimentoContagemLinha,
} from '../data/recebimentoConferenciaRepository.js';
import {
  getRecebimentoTratativaConfig,
  setRecebimentoTratativaConfig,
} from '../data/recebimentoTratativaConfig.js';
import {
  enviarEmailDivergenciaQualidade,
  listarDestinatariosQualidadeConferencia,
  usuarioNaListaEmailQualidade,
  setDestinatariosQualidadeConferencia,
} from '../services/recebimentoQualidadeEmail.js';
import {
  apagarRecebimentoInspecaoAnexo,
  resolveRecebimentoInspecaoAnexoAbsPath,
  resolveRecebimentoRncAbsPath,
  saveRecebimentoInspecaoAnexo,
  saveRecebimentoRnc,
} from '../utils/recebimentoRncUpload.js';
import {
  anexarReprovacaoInspecao,
  excluirAnexoReprovacaoInspecao,
  montarInspecaoDoDocumento,
  salvarAvaliacaoFinal,
  salvarRespostaInspecao,
  textoInspecaoPendente,
  vincularRncReprovacaoInspecao,
} from '../data/recebimentoInspecaoRepository.js';
import { registrarAvaliacaoInspecaoReprovada } from '../services/recebimentoInspecaoAvaliacaoFornecedor.js';
import { avaliacaoFinalValida } from '../data/recebimentoInspecaoPlano.js';

function notificarDocumentoEnviadoConferencia(numeroDocumento: string | null, idDocumento: number): void {
  const documento = numeroDocumento?.trim() || String(idDocumento);
  const texto = montarMensagemDocumentoEnviadoConferencia(documento);
  void ensureRecebimentoConferenciaWhatsappTipo()
    .then(() => enviarNotificacaoPorTipo(RECEBIMENTO_CONFERENCIA_WA_CODE, texto))
    .catch((err) => {
      console.error('[recebimento] alerta WhatsApp da conferência:', err);
    });
}

function statusPadrao() {
  return {
    codigo: RECEBIMENTO_STATUS.AGUARDANDO_CONFERENTE,
    label: RECEBIMENTO_STATUS_LABEL[RECEBIMENTO_STATUS.AGUARDANDO_CONFERENTE],
  };
}

function statusAntesDoConferente(doubleCheckConcluido: boolean) {
  if (doubleCheckConcluido) return statusPadrao();
  return {
    codigo: RECEBIMENTO_STATUS.AGUARDANDO_DOUBLE_CHECK,
    label: RECEBIMENTO_STATUS_LABEL[RECEBIMENTO_STATUS.AGUARDANDO_DOUBLE_CHECK],
  };
}

async function idsMesaLiberadosPeloDoubleCheck(
  docs: Array<{ idDocumento: number; dataEntrada: string | null }>
): Promise<Set<number>> {
  if (docs.length === 0) return new Set();
  try {
    return await listarIdsConferenciaDoubleCheckConcluida(docs);
  } catch (err) {
    console.error('[recebimento] leitura da conferência Double Check:', err);
    return new Set();
  }
}

async function sincronizarDevolucaoSeDisponivel(
  local: RecebimentoConferenciaLocal | null,
  numeroNfe: string | null,
  idParceiro: number | null
): Promise<RecebimentoConferenciaLocal | null> {
  if (
    !local ||
    local.status !== RECEBIMENTO_STATUS.AGUARDANDO_DEVOLUCAO ||
    !numeroNfe ||
    !idParceiro
  ) {
    return local;
  }
  const { documento } = await queryDevolucaoCompraPorNfeNomus({ numeroNfe, idParceiro });
  if (!documento) return local;
  return vincularDocumentoDevolucao({
    conferenciaId: local.id,
    idDocumento: documento.idDocumento,
    numeroDocumentoFiscal: documento.numeroDocumentoFiscal,
    numeroNfe: documento.numeroNfe,
  });
}

type RecebimentoConcluidoMovimentacao = {
  idDocumento: number;
  numeroDocumento: string | null;
  tipoMovimentacao: string | null;
};

/**
 * Documentos conferidos sem divergência saem da fila quando o Nomus deixa de estar em pré-entrada.
 * A contagem já gravada permanece como histórico; o status local passa a concluído.
 */
async function concluirConferidosComMovimentacaoAlterada(
  idsTiposPreEntrada: ReadonlySet<number>
): Promise<RecebimentoConcluidoMovimentacao[]> {
  if (idsTiposPreEntrada.size === 0) return [];
  const aguardando = await listarConferenciasPorStatus(RECEBIMENTO_STATUS.CONFERIDO);
  if (aguardando.length === 0) return [];

  const { documentos, erro } = await queryCabecalhosDocumentosNomus(
    aguardando.map((item) => item.idDocumentoEstoque)
  );
  if (erro) return [];

  const porId = new Map(documentos.map((doc) => [doc.idDocumento, doc]));
  const concluidos: RecebimentoConcluidoMovimentacao[] = [];
  for (const local of aguardando) {
    const cabecalho = porId.get(local.idDocumentoEstoque);
    if (!cabecalho || !movimentacaoDeixouPreEntrada(cabecalho.idTipoMovimentacao, idsTiposPreEntrada)) {
      continue;
    }
    await concluirConferenciaPorMovimentacaoAlterada(local.id);
    concluidos.push({
      idDocumento: local.idDocumentoEstoque,
      numeroDocumento: cabecalho.numeroDocumentoFiscal ?? local.numeroDocumento,
      tipoMovimentacao: cabecalho.tipoMovimentacao,
    });
  }
  return concluidos;
}

type VisaoMesa = {
  master: boolean;
  podeVincularRnc: boolean;
  somenteQualidade: boolean;
};

/** Master vê a fila inteira. Quem recebe o e-mail da qualidade vincula a RNC e, se não for master, só vê esse status. */
async function visaoMesa(login: string): Promise<VisaoMesa | null> {
  const usuario = await prisma.usuario.findUnique({ where: { login }, select: { id: true } });
  if (!usuario) return null;
  const master = await usuarioTemAcessoMaster(login);
  const naLista = await usuarioNaListaEmailQualidade(usuario.id);
  if (!master && !naLista) {
    const permissoes = await getPermissoesUsuario(login);
    const temMesa =
      permissoes.includes(PERMISSOES.RECEBIMENTO_MESA) ||
      permissoes.includes(PERMISSOES.RECEBIMENTO_TOTAL);
    if (!temMesa) return null;
  }
  return {
    master,
    podeVincularRnc: naLista,
    somenteQualidade: naLista && !master,
  };
}

async function recusarVisaoSomenteQualidade(req: Request, res: Response): Promise<boolean> {
  const login = req.user?.login;
  if (!login) {
    res.status(401).json({ error: 'Não autorizado.' });
    return true;
  }
  const visao = await visaoMesa(login);
  if (!visao) {
    res.status(403).json({ error: 'Sem permissão para a Gestão Mesa.' });
    return true;
  }
  if (visao.somenteQualidade) {
    res.status(403).json({
      error: 'Esta visão só consulta os documentos em contato com a qualidade e vincula a RNC.',
    });
    return true;
  }
  return false;
}

/**
 * GET /api/recebimento/mesa/documentos
 */
export async function getRecebimentoMesaDocumentos(req: Request, res: Response): Promise<void> {
  const login = req.user?.login;
  if (!login) {
    res.status(401).json({ error: 'Não autorizado.' });
    return;
  }
  const visao = await visaoMesa(login);
  if (!visao) {
    res.status(403).json({ error: 'Sem permissão para a Gestão Mesa.' });
    return;
  }

  const { documentos: documentosPreEntrada, tipos, erro } = await queryDocumentosPreEntradaNomus();
  if (erro && documentosPreEntrada.length === 0) {
    res.status(503).json({ error: erro, documentos: [], tipos });
    return;
  }

  const concluidos = await concluirConferidosComMovimentacaoAlterada(
    new Set(tipos.map((tipo) => tipo.id).filter((id) => id > 0))
  );

  const documentos = [...documentosPreEntrada];
  const idsNaFila = new Set(documentos.map((d) => d.idDocumento));
  const abertas = await listarConferenciasAbertasMesa();
  const idsForaDaPreEntrada = abertas
    .map((item) => item.idDocumentoEstoque)
    .filter((id) => !idsNaFila.has(id));
  if (idsForaDaPreEntrada.length > 0) {
    const extra = await queryDocumentosNomusPorIds(idsForaDaPreEntrada);
    for (const doc of extra.documentos) {
      if (idsNaFila.has(doc.idDocumento)) continue;
      documentos.push(doc);
      idsNaFila.add(doc.idDocumento);
    }
    const aindaFaltando = idsForaDaPreEntrada.filter((id) => !idsNaFila.has(id));
    if (aindaFaltando.length > 0) {
      const cabecalhos = await queryCabecalhosDocumentosNomus(aindaFaltando);
      for (const cab of cabecalhos.documentos) {
        if (idsNaFila.has(cab.idDocumento)) continue;
        documentos.push({
          idDocumento: cab.idDocumento,
          numeroDocumentoFiscal: cab.numeroDocumentoFiscal,
          numeroNfe: cab.numeroNfe,
          dataEmissao: cab.dataEmissao,
          dataEntrada: cab.dataEntrada,
          idParceiro: cab.idParceiro,
          nomeParceiro: cab.nomeParceiro,
          idTipoMovimentacao: cab.idTipoMovimentacao,
          tipoMovimentacao: cab.tipoMovimentacao,
          qtdeItens: 0,
          qtdeTotal: 0,
          valorTotal: 0,
        });
        idsNaFila.add(cab.idDocumento);
      }
    }
  }

  const locais = await listarConferenciasPorDocumentos(documentos.map((d) => d.idDocumento));
  await Promise.all(
    documentos.map(async (d) => {
      const local = locais.get(d.idDocumento) ?? null;
      const sincronizado = await sincronizarDevolucaoSeDisponivel(local, d.numeroNfe, d.idParceiro);
      if (sincronizado) locais.set(d.idDocumento, sincronizado);
    })
  );
  const liberadosDoubleCheck = await idsMesaLiberadosPeloDoubleCheck(
    documentos.map((d) => ({ idDocumento: d.idDocumento, dataEntrada: d.dataEntrada }))
  );
  const lista = documentos
    .filter((d) => locais.get(d.idDocumento)?.status !== RECEBIMENTO_STATUS.CANCELADO)
    .filter((d) => {
      if (liberadosDoubleCheck.has(d.idDocumento)) return true;
      const status = locais.get(d.idDocumento)?.status;
      return status != null && status !== RECEBIMENTO_STATUS.AGUARDANDO_DOUBLE_CHECK;
    })
    .filter((d) => {
      if (!visao.somenteQualidade) return true;
      return locais.get(d.idDocumento)?.status === RECEBIMENTO_STATUS.AGUARDANDO_QUALIDADE;
    })
    .map((d) => {
    const local = locais.get(d.idDocumento);
    const codigo =
      local?.status ?? statusAntesDoConferente(liberadosDoubleCheck.has(d.idDocumento)).codigo;
    return {
      ...d,
      status: codigo,
      statusLabel: RECEBIMENTO_STATUS_LABEL[codigo] ?? codigo,
      conferenteUsuarioId: local?.conferenteUsuarioId ?? null,
      conferenteLogin: local?.conferenteLogin ?? null,
      conferenteNome: local?.conferenteNome ?? null,
      atribuidoEm: local?.atribuidoEm ?? null,
    };
  });

  res.json({
    documentos: lista,
    tipos,
    erro: erro || undefined,
    concluidos: visao.somenteQualidade ? [] : concluidos,
    podeVincularRnc: visao.podeVincularRnc,
    somenteQualidade: visao.somenteQualidade,
  });
}

type ItemNomusHistorico = {
  idItem: number;
  codigoProduto: string | null;
  descricaoProduto: string | null;
  unidadeMedida: string | null;
  qtde: number;
};

type HistoricoInspecaoDto = {
  idItem: number;
  criterios: Array<{ nome: string; valorEncontrado: string | null; conforme: boolean | null }>;
  avaliacao: string | null;
  observacao: string | null;
  qtdeReprovada?: number | null;
  tratativa?: string | null;
  anexoNome?: string | null;
  anexos?: Array<{ id: number; nome: string }>;
  rncNumero?: string | null;
};

type HistoricoVoltaDto = {
  status: RecebimentoStatus;
  statusLabel: string;
  retornadoEm: Date | null;
  atribuidoEm: Date | null;
  conferenteNome: string | null;
  conferenteLogin: string | null;
  itens: Array<{
    idItem: number | null;
    codigoProduto: string | null;
    descricaoProduto: string | null;
    unidadeMedida: string | null;
    qtdeDocumento: number | null;
    qtdeInformada: number;
    tentativas: number;
    conferido: boolean;
  }>;
  inspecoes: HistoricoInspecaoDto[];
  rncNumero: string | null;
  rncVinculadoPorLogin: string | null;
};

async function inspecoesVivasDaConferencia(conferenciaId: number): Promise<HistoricoInspecaoDto[]> {
  const [resultados, avaliacoes] = await Promise.all([
    prisma.recebimentoInspecaoResultado.findMany({
      where: { conferenciaId },
      orderBy: { id: 'asc' },
    }),
    prisma.recebimentoInspecaoAvaliacao.findMany({
      where: { conferenciaId },
      include: { anexos: { orderBy: { id: 'asc' } } },
    }),
  ]);
  const porItem = new Map<number, HistoricoInspecaoDto>();
  for (const resultado of resultados) {
    const item = porItem.get(resultado.idItemDocumento) ?? {
      idItem: resultado.idItemDocumento,
      criterios: [],
      avaliacao: null,
      observacao: null,
    };
    item.criterios.push({
      nome: resultado.nomeCaracteristica,
      valorEncontrado: resultado.valorEncontrado,
      conforme: resultado.conforme,
    });
    porItem.set(resultado.idItemDocumento, item);
  }
  for (const avaliacao of avaliacoes) {
    const item = porItem.get(avaliacao.idItemDocumento) ?? {
      idItem: avaliacao.idItemDocumento,
      criterios: [],
      avaliacao: null,
      observacao: null,
    };
    item.avaliacao = avaliacao.avaliacao;
    item.observacao = avaliacao.observacao;
    item.qtdeReprovada = avaliacao.qtdeReprovada;
    item.tratativa = avaliacao.tratativa;
    item.anexoNome =
      avaliacao.anexos.length > 0
        ? avaliacao.anexos.map((anexo) => anexo.nome).join(', ')
        : avaliacao.anexoNome;
    item.anexos = avaliacao.anexos.map((anexo) => ({ id: anexo.id, nome: anexo.nome }));
    item.rncNumero = avaliacao.rncNumero;
    porItem.set(avaliacao.idItemDocumento, item);
  }
  return [...porItem.values()];
}

function inspecaoHistoricoPublica(inspecao: {
  idItem: number;
  criterios: Array<{ nome: string; valorEncontrado: string | null; conforme: boolean | null }>;
  avaliacao: string | null;
  observacao: string | null;
  qtdeReprovada?: number | null;
  tratativa?: string | null;
  anexoNome?: string | null;
  anexos?: Array<{ id: number; nome: string }>;
  rncNumero?: string | null;
}): HistoricoInspecaoDto {
  return {
    idItem: inspecao.idItem,
    criterios: inspecao.criterios,
    avaliacao: inspecao.avaliacao,
    observacao: inspecao.observacao,
    qtdeReprovada: inspecao.qtdeReprovada ?? null,
    tratativa: inspecao.tratativa ?? null,
    anexoNome: inspecao.anexoNome ?? null,
    anexos: (inspecao.anexos ?? [])
      .filter((anexo) => Number.isFinite(anexo.id) && Boolean(anexo.nome))
      .map((anexo) => ({ id: anexo.id, nome: anexo.nome })),
    rncNumero: inspecao.rncNumero ?? null,
  };
}

async function montarHistoricosConferencia(
  local: RecebimentoConferenciaLocal,
  itens: ItemNomusHistorico[],
  incluirVoltaAberta = false,
): Promise<HistoricoVoltaDto[]> {
  const ciclosArquivados = await listarCiclosConferencia(local.id);
  const itensPorId = new Map(itens.map((item) => [item.idItem, item]));
  const montarItensHistorico = (linhas: RecebimentoContagemLinha[]) =>
    linhas.map((linha) => {
      const item = linha.idItemDocumento == null ? null : itensPorId.get(linha.idItemDocumento);
      return {
        idItem: linha.idItemDocumento,
        codigoProduto: item?.codigoProduto ?? linha.codigoInformado,
        descricaoProduto: item?.descricaoProduto ?? linha.descricaoProduto,
        unidadeMedida: item?.unidadeMedida ?? linha.unidadeMedida,
        qtdeDocumento: item?.qtde ?? null,
        qtdeInformada: linha.qtdeInformada,
        tentativas: linha.tentativas,
        conferido: linha.conferido,
      };
    });
  const statusPelosItens = (linhas: { conferido: boolean }[]): RecebimentoStatus =>
    linhas.some((linha) => !linha.conferido)
      ? RECEBIMENTO_STATUS.DIVERGENCIA
      : RECEBIMENTO_STATUS.CONFERIDO;
  const historicosConferencia: HistoricoVoltaDto[] = ciclosArquivados.map((ciclo) => {
    const statusCiclo = statusPelosItens(ciclo.itens);
    return {
      status: statusCiclo,
      statusLabel: RECEBIMENTO_STATUS_LABEL[statusCiclo] ?? statusCiclo,
      retornadoEm: ciclo.finalizadoEm,
      atribuidoEm: ciclo.atribuidoEm,
      conferenteNome: ciclo.conferenteNome,
      conferenteLogin: ciclo.conferenteLogin,
      itens: montarItensHistorico(ciclo.itens),
      inspecoes: ciclo.inspecoes.map(inspecaoHistoricoPublica),
      rncNumero: ciclo.rncNumero,
      rncVinculadoPorLogin: ciclo.rncVinculadoPorLogin,
    };
  });
  if (local.finalizadoEm != null) {
    const [linhasAtuais, inspecoes] = await Promise.all([
      listarItensContagem(local.id),
      inspecoesVivasDaConferencia(local.id),
    ]);
    const statusAtual =
      local.status === RECEBIMENTO_STATUS.CANCELADO ||
      local.status === RECEBIMENTO_STATUS.AGUARDANDO_QUALIDADE ||
      local.status === RECEBIMENTO_STATUS.AGUARDANDO_COMPRAS
        ? local.status
        : statusPelosItens(linhasAtuais);
    historicosConferencia.push({
      status: statusAtual,
      statusLabel: RECEBIMENTO_STATUS_LABEL[statusAtual] ?? statusAtual,
      retornadoEm: local.finalizadoEm,
      atribuidoEm: local.atribuidoEm,
      conferenteNome: local.conferenteNome,
      conferenteLogin: local.conferenteLogin,
      itens: montarItensHistorico(linhasAtuais),
      inspecoes,
      rncNumero: local.rncNumero,
      rncVinculadoPorLogin: local.rncVinculadoPorLogin,
    });
  } else if (incluirVoltaAberta && historicosConferencia.length === 0) {
    const linhasAtuais = await listarItensContagem(local.id);
    historicosConferencia.push({
      status: local.status,
      statusLabel: RECEBIMENTO_STATUS_LABEL[local.status] ?? local.status,
      retornadoEm: null,
      atribuidoEm: local.atribuidoEm,
      conferenteNome: local.conferenteNome,
      conferenteLogin: local.conferenteLogin,
      itens: montarItensHistorico(linhasAtuais),
      inspecoes: [],
      rncNumero: null,
      rncVinculadoPorLogin: null,
    });
  }
  return historicosConferencia;
}

/**
 * GET /api/recebimento/mesa/documentos/:id/itens
 */
export async function getRecebimentoMesaItens(req: Request, res: Response): Promise<void> {
  const idDocumento = Math.trunc(Number(req.params.id));
  if (!Number.isFinite(idDocumento) || idDocumento <= 0) {
    res.status(400).json({ error: 'idDocumento inválido.' });
    return;
  }

  const { itens, erro } = await queryItensDocumentoPreEntradaNomus(idDocumento);
  if (erro) {
    res.status(503).json({ error: erro, itens: [] });
    return;
  }

  const loginItens = req.user?.login;
  if (!loginItens) {
    res.status(401).json({ error: 'Não autorizado.' });
    return;
  }
  const visaoItens = await visaoMesa(loginItens);
  if (!visaoItens) {
    res.status(403).json({ error: 'Sem permissão para a Gestão Mesa.' });
    return;
  }

  let local = await obterConferenciaPorDocumento(idDocumento);
  if (
    visaoItens.somenteQualidade &&
    local?.status !== RECEBIMENTO_STATUS.AGUARDANDO_QUALIDADE
  ) {
    res.status(403).json({ error: 'Este documento não está em contato com a qualidade.' });
    return;
  }
  if (local?.status === RECEBIMENTO_STATUS.AGUARDANDO_DEVOLUCAO) {
    const { documentos } = await queryCabecalhosDocumentosNomus([idDocumento]);
    const cabecalho = documentos[0];
    local = await sincronizarDevolucaoSeDisponivel(
      local,
      cabecalho?.numeroNfe ?? null,
      cabecalho?.idParceiro ?? null
    );
  }
  const historicosConferencia = local ? await montarHistoricosConferencia(local, itens) : [];
  let codigo = local?.status ?? RECEBIMENTO_STATUS.AGUARDANDO_DOUBLE_CHECK;
  if (!local) {
    const { documentos } = await queryCabecalhosDocumentosNomus([idDocumento]);
    const liberados = await idsMesaLiberadosPeloDoubleCheck([
      { idDocumento, dataEntrada: documentos[0]?.dataEntrada ?? null },
    ]);
    codigo = statusAntesDoConferente(liberados.has(idDocumento)).codigo;
  }
  res.json({
    itens,
    status: codigo,
    statusLabel: RECEBIMENTO_STATUS_LABEL[codigo] ?? codigo,
    conferenteUsuarioId: local?.conferenteUsuarioId ?? null,
    conferenteLogin: local?.conferenteLogin ?? null,
    conferenteNome: local?.conferenteNome ?? null,
    atribuidoEm: local?.atribuidoEm ?? null,
    mesaUltimaAcao: local?.mesaUltimaAcao ?? null,
    mesaAcaoEm: local?.mesaAcaoEm ?? null,
    mesaAcaoPorLogin: local?.mesaAcaoPorLogin ?? null,
    mesaAceiteJustificativa: local?.mesaAceiteJustificativa ?? null,
    devolucao: local?.idDocumentoDevolucaoNomus
      ? {
          idDocumento: local.idDocumentoDevolucaoNomus,
          numeroDocumentoFiscal: local.numeroDocumentoDevolucao,
          numeroNfe: local.numeroNfeDevolucao,
          vinculadaEm: local.devolucaoVinculadaEm,
        }
      : null,
    historicosConferencia,
    rnc: local?.rncNomeArquivo
      ? {
          nomeArquivo: local.rncNomeArquivo,
          anexadoEm: local.rncAnexadoEm,
          anexadoPorLogin: local.rncAnexadoPorLogin,
        }
      : null,
    rncVinculo: local?.rncNumero
      ? {
          registroId: local.rncRegistroId,
          numero: local.rncNumero,
          vinculadoEm: local.rncVinculadoEm,
          vinculadoPorLogin: local.rncVinculadoPorLogin,
        }
      : null,
    qualidadeMotivo: local?.qualidadeMotivo ?? null,
    reprovacoes: local
      ? (
          await prisma.recebimentoInspecaoAvaliacao.findMany({
            where: { conferenciaId: local.id, avaliacao: 'reprovado' },
            orderBy: { id: 'asc' },
          })
        ).map((row) => ({
          idItem: row.idItemDocumento,
          qtdeReprovada: row.qtdeReprovada,
          observacao: row.observacao,
          anexoNome: row.anexoNome,
          rncNumero: row.rncNumero,
          tratativa: row.tratativa,
        }))
      : [],
  });
}

/**
 * GET /api/recebimento/mesa/conferentes
 */
export async function getRecebimentoMesaConferentes(_req: Request, res: Response): Promise<void> {
  const conferentes = await listarConferentesRecebimento();
  res.json({ conferentes });
}

/**
 * POST /api/recebimento/mesa/documentos/:id/deliberar
 * body: { conferenteUsuarioId: number, numeroDocumento?: string }
 */
export async function postRecebimentoMesaDeliberar(req: Request, res: Response): Promise<void> {
  if (await recusarVisaoSomenteQualidade(req, res)) return;
  const idDocumento = Math.trunc(Number(req.params.id));
  const conferenteUsuarioId = Math.trunc(Number(req.body?.conferenteUsuarioId));
  const numeroDocumento =
    typeof req.body?.numeroDocumento === 'string' ? req.body.numeroDocumento.trim() : null;

  if (!Number.isFinite(idDocumento) || idDocumento <= 0) {
    res.status(400).json({ error: 'idDocumento inválido.' });
    return;
  }
  if (!Number.isFinite(conferenteUsuarioId) || conferenteUsuarioId <= 0) {
    res.status(400).json({ error: 'Selecione um conferente.' });
    return;
  }
  const login = req.user?.login;
  if (!login) {
    res.status(401).json({ error: 'Não autorizado.' });
    return;
  }

  const [mesa, conferente] = await Promise.all([
    prisma.usuario.findUnique({ where: { login }, select: { id: true, login: true } }),
    prisma.usuario.findUnique({
      where: { id: conferenteUsuarioId },
      select: { id: true, login: true, nome: true, ativo: true },
    }),
  ]);
  if (!mesa) {
    res.status(401).json({ error: 'Usuário não encontrado.' });
    return;
  }
  if (!conferente || conferente.ativo === false) {
    res.status(400).json({ error: 'Conferente inválido ou inativo.' });
    return;
  }

  const permitidos = await listarConferentesRecebimento();
  if (!permitidos.some((c) => c.id === conferente.id)) {
    res.status(400).json({
      error:
        'Este usuário não está classificado como conferente. Marque "Usuário conferente" no grupo dele.',
    });
    return;
  }

  const { documentos: cabecalhosGate, erro: erroGate } = await queryCabecalhosDocumentosNomus([
    idDocumento,
  ]);
  if (erroGate) {
    res.status(503).json({ error: erroGate });
    return;
  }
  const liberadosGate = await idsMesaLiberadosPeloDoubleCheck([
    { idDocumento, dataEntrada: cabecalhosGate[0]?.dataEntrada ?? null },
  ]);
  if (!liberadosGate.has(idDocumento)) {
    res.status(409).json({
      error: 'Conclua a conferência no Double Check antes de deliberar o conferente.',
    });
    return;
  }

  const conferenciaAtual = await obterConferenciaPorDocumento(idDocumento);
  if (conferenciaAtual?.status === RECEBIMENTO_STATUS.CONFERIDO) {
    res.status(409).json({
      error:
        'A conferência já está ok. Altere o tipo de movimentação no Nomus para concluir o documento.',
    });
    return;
  }
  if (conferenciaAtual?.status === RECEBIMENTO_STATUS.FINALIZADO) {
    res.status(409).json({ error: 'Este documento já foi concluído.' });
    return;
  }
  try {
    const local = await deliberarConferente({
      idDocumentoEstoque: idDocumento,
      numeroDocumento: numeroDocumento || null,
      conferente: { id: conferente.id, login: conferente.login, nome: conferente.nome },
      atribuidoPor: mesa,
      preservarItensConferidos: conferenciaAtual?.status === RECEBIMENTO_STATUS.EM_CONFERENCIA,
    });
    notificarDocumentoEnviadoConferencia(local.numeroDocumento ?? numeroDocumento, idDocumento);
    res.json({
      ok: true,
      status: local.status,
      statusLabel: RECEBIMENTO_STATUS_LABEL[local.status],
      conferenteUsuarioId: local.conferenteUsuarioId,
      conferenteLogin: local.conferenteLogin,
      conferenteNome: local.conferenteNome,
      atribuidoEm: local.atribuidoEm,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(400).json({ error: msg });
  }
}

async function usuarioLogado(req: Request): Promise<{ id: number; login: string } | null> {
  const login = req.user?.login;
  if (!login) return null;
  const u = await prisma.usuario.findUnique({ where: { login }, select: { id: true, login: true } });
  return u;
}

/**
 * POST /api/recebimento/mesa/documentos/:id/acao
 * body: { acao: TRATAMENTO_COMPRAS | REENVIAR_CONFERENCIA | DEVOLVER_MATERIAL | ACEITAR_COMO_ESTA,
 *         conferenteUsuarioId?: number, justificativa?: string }
 */
export async function postRecebimentoMesaAcao(req: Request, res: Response): Promise<void> {
  if (await recusarVisaoSomenteQualidade(req, res)) return;
  const usuario = await usuarioLogado(req);
  if (!usuario) {
    res.status(401).json({ error: 'Não autorizado.' });
    return;
  }
  const idDocumento = Math.trunc(Number(req.params.id));
  const acao = typeof req.body?.acao === 'string' ? req.body.acao.trim().toUpperCase() : '';
  if (!Number.isFinite(idDocumento) || idDocumento <= 0) {
    res.status(400).json({ error: 'idDocumento inválido.' });
    return;
  }
  if (
    !['TRATAMENTO_COMPRAS', 'REENVIAR_CONFERENCIA', 'DEVOLVER_MATERIAL', 'ACEITAR_COMO_ESTA'].includes(
      acao
    )
  ) {
    res.status(400).json({ error: 'Selecione uma ação válida.' });
    return;
  }

  const local = await obterConferenciaPorDocumento(idDocumento);
  const statusesAlteraveis: RecebimentoStatus[] = [
    RECEBIMENTO_STATUS.DIVERGENCIA,
    RECEBIMENTO_STATUS.TRATAMENTO_COMPRAS,
    RECEBIMENTO_STATUS.AGUARDANDO_DEVOLUCAO,
    RECEBIMENTO_STATUS.DEVOLUCAO_VINCULADA,
  ];
  if (!local || !statusesAlteraveis.includes(local.status)) {
    res.status(409).json({
      error: 'A ação pode ser alterada enquanto o documento está na Mesa após a divergência.',
    });
    return;
  }

  let atualizado: RecebimentoConferenciaLocal;
  if (acao === 'TRATAMENTO_COMPRAS') {
    atualizado = await registrarAcaoMesa({
      conferenciaId: local.id,
      acao,
      status: RECEBIMENTO_STATUS.TRATAMENTO_COMPRAS,
      usuario,
    });
  } else if (acao === 'REENVIAR_CONFERENCIA') {
    const conferenteUsuarioId = Math.trunc(
      Number(req.body?.conferenteUsuarioId ?? local.conferenteUsuarioId)
    );
    const conferente = await prisma.usuario.findUnique({
      where: { id: conferenteUsuarioId },
      select: { id: true, login: true, nome: true, ativo: true },
    });
    const permitidos = await listarConferentesRecebimento();
    if (
      !conferente ||
      conferente.ativo === false ||
      !permitidos.some((item) => item.id === conferente.id)
    ) {
      res.status(400).json({ error: 'Selecione um conferente válido.' });
      return;
    }
    atualizado = await deliberarConferente({
      idDocumentoEstoque: idDocumento,
      numeroDocumento: local.numeroDocumento,
      conferente: { id: conferente.id, login: conferente.login, nome: conferente.nome },
      atribuidoPor: usuario,
      mesaAcao: acao,
      preservarItensConferidos: true,
    });
    notificarDocumentoEnviadoConferencia(atualizado.numeroDocumento ?? local.numeroDocumento, idDocumento);
  } else if (acao === 'ACEITAR_COMO_ESTA') {
    const justificativa = normalizarJustificativaAceite(req.body?.justificativa);
    if (!justificativa.ok) {
      res.status(400).json({ error: justificativa.erro });
      return;
    }
    atualizado = await registrarAcaoMesa({
      conferenciaId: local.id,
      acao,
      status: RECEBIMENTO_STATUS.CONFERIDO,
      usuario,
      justificativa: justificativa.texto,
    });
  } else {
    const { documentos, erro } = await queryCabecalhosDocumentosNomus([idDocumento]);
    if (erro) {
      res.status(503).json({ error: erro });
      return;
    }
    const cabecalho = documentos[0];
    if (!cabecalho?.numeroNfe || !cabecalho.idParceiro) {
      res.status(400).json({
        error: 'O documento não possui NF-e e fornecedor válidos para localizar a devolução.',
      });
      return;
    }
    const busca = await queryDevolucaoCompraPorNfeNomus({
      numeroNfe: cabecalho.numeroNfe,
      idParceiro: cabecalho.idParceiro,
    });
    if (busca.erro) {
      res.status(503).json({ error: busca.erro });
      return;
    }
    atualizado = await registrarAcaoMesa({
      conferenciaId: local.id,
      acao,
      status: busca.documento
        ? RECEBIMENTO_STATUS.DEVOLUCAO_VINCULADA
        : RECEBIMENTO_STATUS.AGUARDANDO_DEVOLUCAO,
      usuario,
      devolucao: busca.documento,
    });
  }

  res.json({
    ok: true,
    status: atualizado.status,
    statusLabel: RECEBIMENTO_STATUS_LABEL[atualizado.status] ?? atualizado.status,
    mesaUltimaAcao: atualizado.mesaUltimaAcao,
    mesaAcaoEm: atualizado.mesaAcaoEm,
    mesaAcaoPorLogin: atualizado.mesaAcaoPorLogin,
    mesaAceiteJustificativa: atualizado.mesaAceiteJustificativa,
    conferenteUsuarioId: atualizado.conferenteUsuarioId,
    conferenteLogin: atualizado.conferenteLogin,
    conferenteNome: atualizado.conferenteNome,
    atribuidoEm: atualizado.atribuidoEm,
    devolucao: atualizado.idDocumentoDevolucaoNomus
      ? {
          idDocumento: atualizado.idDocumentoDevolucaoNomus,
          numeroDocumentoFiscal: atualizado.numeroDocumentoDevolucao,
          numeroNfe: atualizado.numeroNfeDevolucao,
          vinculadaEm: atualizado.devolucaoVinculadaEm,
        }
      : null,
  });
}

function conferenciaDoConferente(
  local: RecebimentoConferenciaLocal | null,
  usuarioId: number
): local is RecebimentoConferenciaLocal {
  if (!local) return false;
  if (local.conferenteUsuarioId !== usuarioId) return false;
  return local.status === RECEBIMENTO_STATUS.EM_CONFERENCIA;
}

function conferenciaVisivelAoConferente(
  local: RecebimentoConferenciaLocal | null,
  usuarioId: number
): local is RecebimentoConferenciaLocal {
  if (!local || local.conferenteUsuarioId !== usuarioId) return false;
  return (
    local.status === RECEBIMENTO_STATUS.EM_CONFERENCIA ||
    local.status === RECEBIMENTO_STATUS.AGUARDANDO_QUALIDADE ||
    local.status === RECEBIMENTO_STATUS.AGUARDANDO_COMPRAS
  );
}

function conferenciaVisivelNaDigitacao(
  local: RecebimentoConferenciaLocal | null,
  usuarioId: number,
  qualidade: boolean
): local is RecebimentoConferenciaLocal {
  if (!local) return false;
  const doConferente =
    local.conferenteUsuarioId === usuarioId &&
    (local.status === RECEBIMENTO_STATUS.EM_CONFERENCIA ||
      local.status === RECEBIMENTO_STATUS.AGUARDANDO_QUALIDADE ||
      local.status === RECEBIMENTO_STATUS.AGUARDANDO_COMPRAS);
  if (doConferente) return true;
  return qualidade && local.status === RECEBIMENTO_STATUS.AGUARDANDO_QUALIDADE;
}

type ProdutoConferenteDto = {
  idItem: number;
  idProduto: number;
  codigoProduto: string | null;
  codigoFornecedor: string | null;
  descricaoProduto: string | null;
  unidadeMedida: string | null;
  tentativasUsadas: number;
  tentativasMax: number;
  conferido: boolean;
  esgotado: boolean;
  qtdeInformada: number | null;
  /** Pedido e quantidade pedida. Só depois da contagem, para não antecipar a quantidade da nota. */
  pedidosCompra: RecebimentoPedidoCompraItem[];
};

function produtoParaConferente(
  item: {
    idItem: number;
    idProduto: number;
    codigoProduto: string | null;
    codigoFornecedor: string | null;
    descricaoProduto: string | null;
    unidadeMedida: string | null;
  },
  local: RecebimentoContagemLinha | undefined,
  pedidosCompra: RecebimentoPedidoCompraItem[] = []
): ProdutoConferenteDto {
  const conferido = local?.conferido === true;
  const tentativasUsadas = local?.tentativas ?? 0;
  const esgotado = !conferido && tentativasUsadas >= RECEBIMENTO_TENTATIVAS_MAX;
  return {
    idItem: item.idItem,
    idProduto: item.idProduto,
    codigoProduto: item.codigoProduto,
    codigoFornecedor: item.codigoFornecedor,
    descricaoProduto: item.descricaoProduto,
    unidadeMedida: item.unidadeMedida,
    tentativasUsadas,
    tentativasMax: RECEBIMENTO_TENTATIVAS_MAX,
    conferido,
    esgotado,
    qtdeInformada: local && (conferido || esgotado) ? local.qtdeInformada : null,
    pedidosCompra: conferido ? pedidosCompra : [],
  };
}

function situacaoItensConferencia(
  itensNomus: { idItem: number }[],
  linhas: RecebimentoContagemLinha[]
): { todosEncerrados: boolean; temDivergencia: boolean } {
  const porItem = new Map(
    linhas.filter((l) => l.idItemDocumento != null).map((l) => [l.idItemDocumento as number, l])
  );
  const todosEncerrados =
    itensNomus.length > 0 &&
    itensNomus.every((it) => {
      const linha = porItem.get(it.idItem);
      return linha?.conferido === true || (linha?.tentativas ?? 0) >= RECEBIMENTO_TENTATIVAS_MAX;
    });
  const temDivergencia = itensNomus.some((it) => porItem.get(it.idItem)?.conferido !== true);
  return { todosEncerrados, temDivergencia };
}

function statusAoDevolverConferencia(
  itensNomus: { idItem: number; qtde: number }[],
  linhas: RecebimentoContagemLinha[]
): RecebimentoStatus {
  const { temDivergencia } = situacaoItensConferencia(itensNomus, linhas);
  if (!temDivergencia) return RECEBIMENTO_STATUS.CONFERIDO;
  return RECEBIMENTO_STATUS.AGUARDANDO_QUALIDADE;
}

async function avisarQualidadeDaDivergencia(
  idDocumento: number,
  numeroDocumento: string | null
): Promise<{ aviso: string | null; enviado: boolean }> {
  const { documentos } = await queryCabecalhosDocumentosNomus([idDocumento]);
  const cab = documentos[0];
  return enviarEmailDivergenciaQualidade({
    numeroDocumento: cab?.numeroDocumentoFiscal?.trim() || numeroDocumento?.trim() || String(idDocumento),
    fornecedorNome: cab?.nomeParceiro?.trim() || 'Fornecedor não identificado',
    idDocumento,
  });
}

/** Um e-mail por volta. Nova contagem zera a marca ao enviar de novo ao conferente. */
async function avisarQualidadeUmaVez(
  local: { id: number; numeroDocumento: string | null; qualidadeAvisadaEm: Date | null },
  idDocumento: number
): Promise<string | null> {
  if (local.qualidadeAvisadaEm) return null;
  const email = await avisarQualidadeDaDivergencia(idDocumento, local.numeroDocumento);
  if (email.enviado) {
    await prisma.recebimentoConferencia.update({
      where: { id: local.id },
      data: { qualidadeAvisadaEm: new Date() },
    });
  }
  return email.aviso;
}

/**
 * GET /api/recebimento/digitacao/pendencias
 */
export async function getRecebimentoDigitacaoPendencias(req: Request, res: Response): Promise<void> {
  const usuario = await usuarioLogado(req);
  if (!usuario) {
    res.status(401).json({ error: 'Não autorizado.' });
    return;
  }

  const qualidade = await usuarioNaListaEmailQualidade(usuario.id);
  const proprias = await listarPendenciasConferente(usuario.id);
  const daQualidade = qualidade
    ? await listarConferenciasPorStatus(RECEBIMENTO_STATUS.AGUARDANDO_QUALIDADE)
    : [];
  const vistos = new Set<number>();
  const locais = [...proprias, ...daQualidade].filter((item) => {
    if (vistos.has(item.idDocumentoEstoque)) return false;
    vistos.add(item.idDocumentoEstoque);
    return true;
  });
  const ids = locais.map((l) => l.idDocumentoEstoque);
  const { documentos: cabecalhos, erro } = await queryCabecalhosDocumentosNomus(ids);
  const porId = new Map(cabecalhos.map((d) => [d.idDocumento, d]));

  const pendencias = locais.map((l) => {
    const cab = porId.get(l.idDocumentoEstoque);
    return {
      idDocumento: l.idDocumentoEstoque,
      numeroDocumentoFiscal: cab?.numeroDocumentoFiscal ?? l.numeroDocumento,
      numeroNfe: cab?.numeroNfe ?? null,
      dataEmissao: cab?.dataEmissao ?? null,
      dataEntrada: cab?.dataEntrada ?? null,
      nomeParceiro: cab?.nomeParceiro ?? null,
      tipoMovimentacao: cab?.tipoMovimentacao ?? null,
      status: l.status,
      statusLabel: RECEBIMENTO_STATUS_LABEL[l.status] ?? l.status,
      atribuidoEm: l.atribuidoEm,
    };
  });

  res.json({
    pendencias,
    erro: erro || undefined,
  });
}

/**
 * GET /api/recebimento/digitacao/documentos/:id
 */
export async function getRecebimentoDigitacaoDocumento(req: Request, res: Response): Promise<void> {
  const usuario = await usuarioLogado(req);
  if (!usuario) {
    res.status(401).json({ error: 'Não autorizado.' });
    return;
  }
  const idDocumento = Math.trunc(Number(req.params.id));
  if (!Number.isFinite(idDocumento) || idDocumento <= 0) {
    res.status(400).json({ error: 'idDocumento inválido.' });
    return;
  }

  const local = await obterConferenciaPorDocumento(idDocumento);
  const qualidade = await usuarioNaListaEmailQualidade(usuario.id);
  if (!conferenciaVisivelNaDigitacao(local, usuario.id, qualidade)) {
    res.status(403).json({ error: 'Esta conferência não está atribuída a você.' });
    return;
  }

  const [{ documentos: cabecalhos, erro: erroCab }, { itens, erro: erroItens }, linhas, pedidos] =
    await Promise.all([
      queryCabecalhosDocumentosNomus([idDocumento]),
      queryItensDocumentoPreEntradaNomus(idDocumento),
      listarItensContagem(local.id),
      queryPedidosCompraDoDocumento(idDocumento),
    ]);
  const cab = cabecalhos[0] ?? null;
  const erro = erroCab || erroItens;
  const porItem = new Map(
    linhas.filter((l) => l.idItemDocumento != null).map((l) => [l.idItemDocumento as number, l])
  );
  const inspecao = await montarInspecaoDoDocumento(
    local.id,
    itens.map((it) => ({ idItem: it.idItem, idProduto: it.idProduto }))
  );

  res.json({
    idDocumento,
    numeroDocumentoFiscal: cab?.numeroDocumentoFiscal ?? local.numeroDocumento,
    numeroNfe: cab?.numeroNfe ?? null,
    dataEmissao: cab?.dataEmissao ?? null,
    dataEntrada: cab?.dataEntrada ?? null,
    nomeParceiro: cab?.nomeParceiro ?? null,
    tipoMovimentacao: cab?.tipoMovimentacao ?? null,
    status: local.status,
    statusLabel: RECEBIMENTO_STATUS_LABEL[local.status] ?? local.status,
    atribuidoEm: local.atribuidoEm,
    produtos: itens.map((it) =>
      produtoParaConferente(it, porItem.get(it.idItem), pedidos.porItem.get(it.idItem) ?? [])
    ),
    inspecoes: inspecao.inspecoes,
    inspecaoErro: inspecao.erro,
    podeVincularRnc: await usuarioNaListaEmailQualidade(usuario.id),
    erro: erro || undefined,
  });
}

/**
 * POST /api/recebimento/digitacao/documentos/:id/itens
 * body: { idItem: number, qtde: number }
 */
export async function postRecebimentoDigitacaoItem(req: Request, res: Response): Promise<void> {
  const usuario = await usuarioLogado(req);
  if (!usuario) {
    res.status(401).json({ error: 'Não autorizado.' });
    return;
  }
  const idDocumento = Math.trunc(Number(req.params.id));
  const idItem = Math.trunc(Number(req.body?.idItem));
  const qtde = Number(req.body?.qtde);

  if (!Number.isFinite(idDocumento) || idDocumento <= 0) {
    res.status(400).json({ error: 'idDocumento inválido.' });
    return;
  }
  if (!Number.isFinite(idItem) || idItem <= 0) {
    res.status(400).json({ error: 'Selecione o produto do documento.' });
    return;
  }
  if (req.body?.qtde == null || req.body?.qtde === '' || !qtdeFisicaInformadaValida(qtde)) {
    res.status(400).json({ error: 'Informe a quantidade física. Use 0 quando o item não veio.' });
    return;
  }

  const local = await obterConferenciaPorDocumento(idDocumento);
  if (!conferenciaDoConferente(local, usuario.id)) {
    res.status(403).json({ error: 'Esta conferência não está atribuída a você.' });
    return;
  }

  const { itens, erro } = await queryItensDocumentoPreEntradaNomus(idDocumento);
  if (erro) {
    res.status(503).json({ error: erro });
    return;
  }
  const itemNomus = itens.find((it) => it.idItem === idItem);
  if (!itemNomus) {
    res.status(400).json({ error: 'Este produto não pertence ao documento.' });
    return;
  }

  const acertou = qtdeFisicaConfere(qtde, itemNomus.qtde);
  let tentativa: { tentativas: number; conferido: boolean; esgotado: boolean };
  try {
    tentativa = await registrarTentativaContagem({
      conferenciaId: local.id,
      idItemDocumento: itemNomus.idItem,
      codigoInformado: itemNomus.codigoProduto ?? String(itemNomus.idProduto),
      qtdeInformada: qtde,
      idProduto: itemNomus.idProduto,
      descricaoProduto: itemNomus.descricaoProduto,
      unidadeMedida: itemNomus.unidadeMedida,
      acertou,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(400).json({ error: msg });
    return;
  }

  const status = local.status;
  const retornouMesa = false;
  const emailAviso = tentativa.esgotado ? await avisarQualidadeUmaVez(local, idDocumento) : null;
  const contatarQualidade = tentativa.esgotado;

  const pedidos = tentativa.conferido ? await queryPedidosCompraDoDocumento(idDocumento) : null;
  const produto = produtoParaConferente(
    itemNomus,
    {
      id: 0,
      codigoInformado: itemNomus.codigoProduto ?? String(itemNomus.idProduto),
      qtdeInformada: qtde,
      idItemDocumento: itemNomus.idItem,
      idProduto: itemNomus.idProduto,
      descricaoProduto: itemNomus.descricaoProduto,
      unidadeMedida: itemNomus.unidadeMedida,
      tentativas: tentativa.tentativas,
      conferido: tentativa.conferido,
    },
    pedidos?.porItem.get(itemNomus.idItem) ?? []
  );

  res.json({
    ok: true,
    acertou,
    tentativasUsadas: tentativa.tentativas,
    tentativasRestantes: Math.max(0, RECEBIMENTO_TENTATIVAS_MAX - tentativa.tentativas),
    conferido: tentativa.conferido,
    esgotado: tentativa.esgotado,
    retornouMesa,
    status,
    statusLabel: RECEBIMENTO_STATUS_LABEL[status] ?? status,
    contatarQualidade,
    emailAviso,
    produto,
  });
}

/**
 * POST /api/recebimento/digitacao/documentos/:id/devolver
 */
export async function postRecebimentoDigitacaoDevolver(req: Request, res: Response): Promise<void> {
  const usuario = await usuarioLogado(req);
  if (!usuario) {
    res.status(401).json({ error: 'Não autorizado.' });
    return;
  }
  const idDocumento = Math.trunc(Number(req.params.id));
  if (!Number.isFinite(idDocumento) || idDocumento <= 0) {
    res.status(400).json({ error: 'idDocumento inválido.' });
    return;
  }

  const local = await obterConferenciaPorDocumento(idDocumento);
  if (!conferenciaDoConferente(local, usuario.id)) {
    res.status(403).json({ error: 'Esta conferência não está atribuída a você.' });
    return;
  }

  const [{ itens, erro }, linhas] = await Promise.all([
    queryItensDocumentoPreEntradaNomus(idDocumento),
    listarItensContagem(local.id),
  ]);
  if (erro) {
    res.status(503).json({ error: erro });
    return;
  }
  if (itens.length === 0) {
    res.status(400).json({ error: 'Não há itens neste documento para devolver.' });
    return;
  }
  const { todosEncerrados } = situacaoItensConferencia(itens, linhas);
  if (!todosEncerrados) {
    res.status(400).json({ error: 'Confera todos os itens antes de devolver à Mesa.' });
    return;
  }
  const inspecaoPendente = await textoInspecaoPendente(
    local.id,
    itens.map((it) => ({
      idItem: it.idItem,
      idProduto: it.idProduto,
      conferido: linhas.some((l) => l.idItemDocumento === it.idItem && l.conferido),
    }))
  );
  if (inspecaoPendente) {
    res.status(400).json({ error: inspecaoPendente });
    return;
  }

  const reprovacoes = await prisma.recebimentoInspecaoAvaliacao.findMany({
    where: { conferenciaId: local.id, avaliacao: 'reprovado' },
  });
  const semRnc = reprovacoes.some((row) => row.rncRegistroId == null);
  let status = statusAoDevolverConferencia(itens, linhas);
  let qualidadeMotivo: string | null = null;
  if (status === RECEBIMENTO_STATUS.AGUARDANDO_QUALIDADE) qualidadeMotivo = 'quantidade';
  else if (reprovacoes.length > 0 && semRnc) {
    status = RECEBIMENTO_STATUS.AGUARDANDO_QUALIDADE;
    qualidadeMotivo = 'inspecao';
  } else if (reprovacoes.length > 0) {
    status = RECEBIMENTO_STATUS.AGUARDANDO_COMPRAS;
    qualidadeMotivo = 'inspecao';
  }
  const rncItem = reprovacoes.find((row) => row.rncRegistroId != null && row.rncNumero);
  const atualizado = await devolverConferenciaParaMesa({
    conferenciaId: local.id,
    status,
    qualidadeMotivo,
    rnc:
      qualidadeMotivo !== 'quantidade' && rncItem?.rncRegistroId != null && rncItem.rncNumero
        ? {
            registroId: rncItem.rncRegistroId,
            numero: rncItem.rncNumero,
            login: rncItem.rncVinculadoPorLogin,
          }
        : null,
  });
  const emailQualidade =
    atualizado.status === RECEBIMENTO_STATUS.AGUARDANDO_QUALIDADE && qualidadeMotivo === 'quantidade'
      ? await avisarQualidadeUmaVez(local, idDocumento)
      : null;
  let emailAvaliacao: string | null = null;
  if (reprovacoes.length > 0) {
    const porItem = new Map(itens.map((it) => [it.idItem, it.descricaoProduto]));
    const avaliacao = await registrarAvaliacaoInspecaoReprovada({
      idDocumento,
      usuarioLogin: usuario.login,
      itens: reprovacoes.map((row) => ({
        descricao: porItem.get(row.idItemDocumento)?.trim() || `Item ${row.idItemDocumento}`,
        qtdeReprovada: row.qtdeReprovada ?? 0,
      })),
    });
    emailAvaliacao = avaliacao.aviso;
  }
  const emailAviso = [emailQualidade, emailAvaliacao].filter((texto) => texto).join(' ') || null;
  res.json({
    ok: true,
    status: atualizado.status,
    statusLabel: RECEBIMENTO_STATUS_LABEL[atualizado.status],
    contatarQualidade: atualizado.status === RECEBIMENTO_STATUS.AGUARDANDO_QUALIDADE,
    qualidadeMotivo,
    emailAviso,
  });
}

/**
 * POST /api/recebimento/digitacao/documentos/:id/inspecao
 * body: { idItem, idCaracteristica, valorEncontrado?, conforme? }
 */
export async function postRecebimentoDigitacaoInspecao(req: Request, res: Response): Promise<void> {
  const usuario = await usuarioLogado(req);
  if (!usuario) {
    res.status(401).json({ error: 'Não autorizado.' });
    return;
  }
  const idDocumento = Math.trunc(Number(req.params.id));
  const idItem = Math.trunc(Number(req.body?.idItem));
  const idCaracteristica = Math.trunc(Number(req.body?.idCaracteristica));
  if (!Number.isFinite(idDocumento) || idDocumento <= 0) {
    res.status(400).json({ error: 'idDocumento inválido.' });
    return;
  }
  if (!Number.isFinite(idItem) || idItem <= 0 || !Number.isFinite(idCaracteristica) || idCaracteristica <= 0) {
    res.status(400).json({ error: 'Selecione o ponto da inspeção.' });
    return;
  }

  const local = await obterConferenciaPorDocumento(idDocumento);
  if (!conferenciaDoConferente(local, usuario.id)) {
    res.status(403).json({ error: 'Esta conferência não está atribuída a você.' });
    return;
  }

  const linhas = await listarItensContagem(local.id);
  const linha = linhas.find((item) => item.idItemDocumento === idItem);
  if (!linha?.conferido || linha.idProduto == null) {
    res.status(400).json({ error: 'A inspeção abre depois que a quantidade deste item confere.' });
    return;
  }

  const valor =
    req.body?.valorEncontrado == null ? null : String(req.body.valorEncontrado);
  const conforme = req.body?.conforme === true ? true : req.body?.conforme === false ? false : null;

  try {
    const criterio = await salvarRespostaInspecao({
      conferenciaId: local.id,
      idItem,
      idProduto: linha.idProduto,
      idCaracteristica,
      valor,
      conforme,
      login: usuario.login,
    });
    res.json({ ok: true, idItem, criterio });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const indisponivel = /NOMUS|conectar ao Nomus|ECONN|ETIMEDOUT/i.test(msg);
    res.status(indisponivel ? 503 : 400).json({ error: indisponivel ? 'Não foi possível ler a inspeção do produto no Nomus.' : msg });
  }
}

/**
 * POST /api/recebimento/digitacao/documentos/:id/inspecao/avaliacao
 * body: { idItem, avaliacao: 'aprovado' | 'ressalva' | 'reprovado', observacao?: string }
 */
export async function postRecebimentoDigitacaoAvaliacao(req: Request, res: Response): Promise<void> {
  const usuario = await usuarioLogado(req);
  if (!usuario) {
    res.status(401).json({ error: 'Não autorizado.' });
    return;
  }
  const idDocumento = Math.trunc(Number(req.params.id));
  const idItem = Math.trunc(Number(req.body?.idItem));
  const avaliacao = typeof req.body?.avaliacao === 'string' ? req.body.avaliacao : '';
  const observacaoBruta = typeof req.body?.observacao === 'string' ? req.body.observacao.trim() : '';
  if (observacaoBruta.length > 1000) {
    res.status(400).json({ error: 'A observação pode ter no máximo 1000 caracteres.' });
    return;
  }
  const observacao = observacaoBruta || null;
  if (!Number.isFinite(idDocumento) || idDocumento <= 0) {
    res.status(400).json({ error: 'idDocumento inválido.' });
    return;
  }
  if (!Number.isFinite(idItem) || idItem <= 0 || !avaliacaoFinalValida(avaliacao)) {
    res.status(400).json({ error: 'Escolha a avaliação final.' });
    return;
  }

  const local = await obterConferenciaPorDocumento(idDocumento);
  if (!conferenciaDoConferente(local, usuario.id)) {
    res.status(403).json({ error: 'Esta conferência não está atribuída a você.' });
    return;
  }
  if (local.status !== 'EM_CONFERENCIA') {
    res.status(400).json({ error: 'A avaliação final só vale enquanto a conferência está com o conferente.' });
    return;
  }

  const linhas = await listarItensContagem(local.id);
  const linha = linhas.find((item) => item.idItemDocumento === idItem);
  if (!linha?.conferido || linha.idProduto == null) {
    res.status(400).json({ error: 'A inspeção abre depois que a quantidade deste item confere.' });
    return;
  }

  let qtdeReprovada: number | null = null;
  if (avaliacao === 'reprovado') {
    if (!observacao) {
      res.status(400).json({ error: 'A observação é obrigatória na reprovação.' });
      return;
    }
    const qtde = Number(req.body?.qtdeReprovada);
    if (!Number.isFinite(qtde) || qtde <= 0) {
      res.status(400).json({ error: 'Informe a quantidade reprovada. Ela fica guardada.' });
      return;
    }
    if (qtde > linha.qtdeInformada + 0.0001) {
      res.status(400).json({ error: 'A quantidade reprovada não pode passar da quantidade conferida.' });
      return;
    }
    qtdeReprovada = qtde;
  }
  try {
    const resultado = await salvarAvaliacaoFinal({
      conferenciaId: local.id,
      idItem,
      idProduto: linha.idProduto,
      avaliacao,
      observacao,
      qtdeReprovada,
      qtdeConferida: linha.qtdeInformada,
      login: usuario.login,
    });
    res.json({ ok: true, idItem, avaliacao: resultado });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const indisponivel = /NOMUS|conectar ao Nomus|ECONN|ETIMEDOUT/i.test(msg);
    res.status(indisponivel ? 503 : 400).json({
      error: indisponivel ? 'Não foi possível ler a inspeção do produto no Nomus.' : msg,
    });
  }
}

/**
 * POST /api/recebimento/digitacao/documentos/:id/inspecao/anexo
 * body: { idItem, arquivo: { fileName, contentBase64 } }
 */
export async function postRecebimentoDigitacaoInspecaoAnexo(req: Request, res: Response): Promise<void> {
  const usuario = await usuarioLogado(req);
  if (!usuario) {
    res.status(401).json({ error: 'Não autorizado.' });
    return;
  }
  const idDocumento = Math.trunc(Number(req.params.id));
  const idItem = Math.trunc(Number(req.body?.idItem));
  const local = await obterConferenciaPorDocumento(idDocumento);
  if (!conferenciaDoConferente(local, usuario.id)) {
    res.status(403).json({ error: 'Esta conferência não está atribuída a você.' });
    return;
  }
  const arquivo = req.body?.arquivo as { fileName?: string; contentBase64?: string } | undefined;
  if (!arquivo?.fileName || !arquivo.contentBase64 || !Number.isFinite(idItem) || idItem <= 0) {
    res.status(400).json({ error: 'Anexe o arquivo da reprovação.' });
    return;
  }
  try {
    const salvo = saveRecebimentoInspecaoAnexo({
      fileName: arquivo.fileName,
      contentBase64: arquivo.contentBase64,
    });
    const anexo = await anexarReprovacaoInspecao({
      conferenciaId: local.id,
      idItem,
      nomeArquivo: salvo.originalName,
      caminhoArquivo: salvo.storagePath,
      mimeType: salvo.mimeType,
    });
    res.json({ ok: true, anexo });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(400).json({ error: msg });
  }
}

/**
 * POST /api/recebimento/digitacao/documentos/:id/inspecao/anexo/excluir
 * body: { idItem, anexoId }
 */
export async function postRecebimentoDigitacaoInspecaoAnexoExcluir(
  req: Request,
  res: Response
): Promise<void> {
  const usuario = await usuarioLogado(req);
  if (!usuario) {
    res.status(401).json({ error: 'Não autorizado.' });
    return;
  }
  const idDocumento = Math.trunc(Number(req.params.id));
  const idItem = Math.trunc(Number(req.body?.idItem));
  const anexoId = Math.trunc(Number(req.body?.anexoId));
  const local = await obterConferenciaPorDocumento(idDocumento);
  if (!conferenciaDoConferente(local, usuario.id)) {
    res.status(403).json({ error: 'Esta conferência não está atribuída a você.' });
    return;
  }
  if (!Number.isFinite(idItem) || idItem <= 0 || !Number.isFinite(anexoId) || anexoId <= 0) {
    res.status(400).json({ error: 'Informe o anexo que será excluído.' });
    return;
  }
  try {
    const excluido = await excluirAnexoReprovacaoInspecao({
      conferenciaId: local.id,
      idItem,
      anexoId,
    });
    try {
      apagarRecebimentoInspecaoAnexo(excluido.caminho);
    } catch {
      /* A lista já não mostra o arquivo. */
    }
    res.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(400).json({ error: msg });
  }
}

/**
 * POST /api/recebimento/digitacao/documentos/:id/inspecao/rnc
 * body: { idItem, registroId }
 */
export async function postRecebimentoDigitacaoInspecaoRnc(req: Request, res: Response): Promise<void> {
  const usuario = await usuarioLogado(req);
  if (!usuario) {
    res.status(401).json({ error: 'Não autorizado.' });
    return;
  }
  if (!(await usuarioNaListaEmailQualidade(usuario.id))) {
    res.status(403).json({ error: 'Só quem recebe o e-mail da qualidade vincula a RNC.' });
    return;
  }
  const idDocumento = Math.trunc(Number(req.params.id));
  const idItem = Math.trunc(Number(req.body?.idItem));
  const registroId = Math.trunc(Number(req.body?.registroId));
  const local = await obterConferenciaPorDocumento(idDocumento);
  if (!conferenciaDoConferente(local, usuario.id)) {
    res.status(403).json({ error: 'Esta conferência não está atribuída a você.' });
    return;
  }
  const registro = await prisma.sgqRegistro.findUnique({
    where: { id: registroId },
    select: { id: true, tipo: true, numero: true, status: true },
  });
  if (!registro || registro.tipo !== 'rnc' || registro.status !== 'em_tratamento') {
    res.status(400).json({ error: 'Vincule apenas uma RNC em andamento.' });
    return;
  }
  try {
    const vinculo = await vincularRncReprovacaoInspecao({
      conferenciaId: local.id,
      idItem,
      registroId: registro.id,
      numero: registro.numero,
      login: usuario.login,
    });
    res.json({ ok: true, ...vinculo });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(400).json({ error: msg });
  }
}

/**
 * POST /api/recebimento/historico/documentos/:id/cancelar-conferencia
 * Tira a tarefa do conferente e devolve o documento à Mesa, como estava antes do envio.
 */
export async function postRecebimentoHistoricoCancelarConferencia(
  req: Request,
  res: Response
): Promise<void> {
  const login = req.user?.login;
  if (!login) {
    res.status(401).json({ error: 'Não autorizado.' });
    return;
  }
  const master = await usuarioTemAcessoMaster(login);
  const permissoes = master ? [] : await getPermissoesUsuario(login);
  const podeCancelar =
    master ||
    permissoes.includes(PERMISSOES.RECEBIMENTO_MESA) ||
    permissoes.includes(PERMISSOES.RECEBIMENTO_TOTAL) ||
    permissoes.includes(PERMISSOES.RECEBIMENTO_HISTORICO);
  if (!podeCancelar) {
    res.status(403).json({ error: 'Sem permissão para cancelar a conferência.' });
    return;
  }
  const visao = await visaoMesa(login);
  if (visao?.somenteQualidade) {
    res.status(403).json({
      error: 'Esta visão só consulta os documentos em contato com a qualidade e vincula a RNC.',
    });
    return;
  }
  const idDocumento = Math.trunc(Number(req.params.id));
  if (!Number.isFinite(idDocumento) || idDocumento <= 0) {
    res.status(400).json({ error: 'idDocumento inválido.' });
    return;
  }
  try {
    const atualizado = await retirarConferenciaEmAndamento(idDocumento);
    res.json({
      ok: true,
      status: atualizado.status,
      statusLabel: RECEBIMENTO_STATUS_LABEL[atualizado.status],
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(400).json({ error: msg });
  }
}

/**
 * POST /api/recebimento/mesa/documentos/:id/cancelar
 * body: { motivo: string, numeroDocumento?: string }
 */
export async function postRecebimentoMesaCancelar(req: Request, res: Response): Promise<void> {
  if (await recusarVisaoSomenteQualidade(req, res)) return;
  const usuario = await usuarioLogado(req);
  if (!usuario) {
    res.status(401).json({ error: 'Não autorizado.' });
    return;
  }
  const idDocumento = Math.trunc(Number(req.params.id));
  if (!Number.isFinite(idDocumento) || idDocumento <= 0) {
    res.status(400).json({ error: 'idDocumento inválido.' });
    return;
  }
  const motivo = normalizarMotivoCancelamento(req.body?.motivo);
  if (!motivo.ok) {
    res.status(400).json({ error: motivo.erro });
    return;
  }
  const numeroDocumento =
    typeof req.body?.numeroDocumento === 'string' ? req.body.numeroDocumento.trim() : null;

  try {
    const atualizado = await cancelarConferencia({
      idDocumentoEstoque: idDocumento,
      numeroDocumento: numeroDocumento || null,
      motivo: motivo.texto,
      usuario,
    });
    res.json({
      ok: true,
      status: atualizado.status,
      statusLabel: RECEBIMENTO_STATUS_LABEL[atualizado.status],
      cancelamentoMotivo: atualizado.cancelamentoMotivo,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(400).json({ error: msg });
  }
}

function resumoEnvioDto(
  envio: Awaited<ReturnType<typeof listarConferenciasEnviadas>>[number],
  cab: {
    numeroDocumentoFiscal: string | null;
    numeroNfe: string | null;
    dataEmissao: string | null;
    dataEntrada: string | null;
    nomeParceiro: string | null;
    tipoMovimentacao: string | null;
  } | null
) {
  return {
    idDocumento: envio.idDocumentoEstoque,
    numeroDocumentoFiscal: cab?.numeroDocumentoFiscal ?? envio.numeroDocumento,
    numeroNfe: cab?.numeroNfe ?? null,
    dataEmissao: cab?.dataEmissao ?? null,
    dataEntrada: cab?.dataEntrada ?? null,
    nomeParceiro: cab?.nomeParceiro ?? null,
    tipoMovimentacao: cab?.tipoMovimentacao ?? null,
    status: envio.status,
    statusLabel: RECEBIMENTO_STATUS_LABEL[envio.status] ?? envio.status,
    conferenteNome: envio.conferenteEnvioNome,
    conferenteLogin: envio.conferenteEnvioLogin,
    enviadoEm: envio.enviadoEm,
    qtdeVoltas: envio.qtdeVoltas,
    emNovaConferencia: envio.emNovaConferencia,
  };
}

/**
 * GET /api/recebimento/mesa/historico
 * Deliberações já feitas: conferente escolhido, com a contagem ainda aberta ou já encerrada.
 */
export async function getRecebimentoMesaHistorico(req: Request, res: Response): Promise<void> {
  const login = req.user?.login;
  if (!login) {
    res.status(401).json({ error: 'Não autorizado.' });
    return;
  }
  const visao = await visaoMesa(login);
  if (!visao) {
    res.status(403).json({ error: 'Sem permissão para a Gestão Mesa.' });
    return;
  }
  const deliberacoes = (await listarDeliberacoesMesa()).filter(
    (item) => !visao.somenteQualidade || item.status === RECEBIMENTO_STATUS.AGUARDANDO_QUALIDADE
  );
  const ids = deliberacoes.map((item) => item.idDocumentoEstoque);
  const { documentos: cabecalhos, erro } = await queryCabecalhosDocumentosNomus(ids);
  const porId = new Map(cabecalhos.map((d) => [d.idDocumento, d]));
  res.json({
    deliberacoes: deliberacoes.map((item) => {
      const cab = porId.get(item.idDocumentoEstoque) ?? null;
      return {
        idDocumento: item.idDocumentoEstoque,
        numeroDocumentoFiscal: cab?.numeroDocumentoFiscal ?? item.numeroDocumento,
        numeroNfe: cab?.numeroNfe ?? null,
        dataEmissao: cab?.dataEmissao ?? null,
        dataEntrada: cab?.dataEntrada ?? null,
        nomeParceiro: cab?.nomeParceiro ?? null,
        tipoMovimentacao: cab?.tipoMovimentacao ?? null,
        status: item.status,
        statusLabel: RECEBIMENTO_STATUS_LABEL[item.status] ?? item.status,
        conferenteNome: item.conferenteNome,
        conferenteLogin: item.conferenteLogin,
        deliberadoEm: item.atribuidoEm,
        deliberadoPor: item.atribuidoPorLogin,
      };
    }),
    erro: erro || undefined,
  });
}

/**
 * GET /api/recebimento/mesa/historico/:id
 * Inclui a volta ainda aberta, quando a deliberação foi feita e a contagem não voltou.
 */
export async function getRecebimentoMesaHistoricoDocumento(
  req: Request,
  res: Response
): Promise<void> {
  const login = req.user?.login;
  const visao = login ? await visaoMesa(login) : null;
  const idDocumento = Math.trunc(Number(req.params.id));
  if (!Number.isFinite(idDocumento) || idDocumento <= 0) {
    res.status(400).json({ error: 'idDocumento inválido.' });
    return;
  }
  if (visao?.somenteQualidade) {
    const local = await obterConferenciaPorDocumento(idDocumento);
    if (local?.status !== RECEBIMENTO_STATUS.AGUARDANDO_QUALIDADE) {
      res.status(403).json({ error: 'Este documento não está em contato com a qualidade.' });
      return;
    }
  }
  await responderResumoHistoricoConferencia(res, idDocumento, { incluirVoltaAberta: true });
}

/**
 * GET /api/recebimento/digitacao/historico
 * Conferências já devolvidas à Mesa. Exige recebimento.historico (master tem todas).
 */
export async function getRecebimentoDigitacaoHistorico(_req: Request, res: Response): Promise<void> {
  const enviados = await listarConferenciasEnviadas();
  const ids = enviados.map((l) => l.idDocumentoEstoque);
  const { documentos: cabecalhos, erro } = await queryCabecalhosDocumentosNomus(ids);
  const porId = new Map(cabecalhos.map((d) => [d.idDocumento, d]));
  res.json({
    conferencias: enviados.map((envio) => resumoEnvioDto(envio, porId.get(envio.idDocumentoEstoque) ?? null)),
    erro: erro || undefined,
  });
}

/**
 * GET /api/recebimento/digitacao/historico/:id
 */
export async function getRecebimentoDigitacaoHistoricoDocumento(
  req: Request,
  res: Response
): Promise<void> {
  const idDocumento = Math.trunc(Number(req.params.id));
  if (!Number.isFinite(idDocumento) || idDocumento <= 0) {
    res.status(400).json({ error: 'idDocumento inválido.' });
    return;
  }
  await responderResumoHistoricoConferencia(res, idDocumento);
}

/** Mesmo resumo do histórico de conferência. `incluirVoltaAberta` cobre documento ainda com o conferente. */
export async function responderResumoHistoricoConferencia(
  res: Response,
  idDocumento: number,
  opcoes?: { incluirVoltaAberta?: boolean },
): Promise<void> {
  let local = await obterConferenciaPorDocumento(idDocumento);
  if (!local) {
    res.status(404).json({ error: 'Conferência não encontrada.' });
    return;
  }

  const [{ documentos: cabecalhos, erro: erroCab }, { itens, erro: erroItens }] = await Promise.all([
    queryCabecalhosDocumentosNomus([idDocumento]),
    queryItensDocumentoPreEntradaNomus(idDocumento),
  ]);
  const cab = cabecalhos[0] ?? null;
  if (local.status === RECEBIMENTO_STATUS.AGUARDANDO_DEVOLUCAO) {
    const sincronizado = await sincronizarDevolucaoSeDisponivel(
      local,
      cab?.numeroNfe ?? null,
      cab?.idParceiro ?? null
    );
    if (sincronizado) local = sincronizado;
  }

  const historicosSemAberta = await montarHistoricosConferencia(local, itens);
  const historicosConferencia =
    historicosSemAberta.length === 0 && opcoes?.incluirVoltaAberta
      ? await montarHistoricosConferencia(local, itens, true)
      : historicosSemAberta;
  const somenteVoltaAberta = historicosSemAberta.length === 0 && historicosConferencia.length > 0;
  if (historicosConferencia.length === 0) {
    res.status(404).json({ error: 'Esta conferência ainda não foi enviada.' });
    return;
  }

  const ultimaVolta = historicosConferencia[historicosConferencia.length - 1];
  const enviadaAtual = local.finalizadoEm != null;
  const erro = erroCab || erroItens;
  res.json({
    ...resumoEnvioDto(
      {
        ...local,
        qtdeVoltas: historicosConferencia.length,
        enviadoEm: enviadaAtual ? local.finalizadoEm : (ultimaVolta?.retornadoEm ?? null),
        conferenteEnvioNome: enviadaAtual
          ? local.conferenteNome
          : (ultimaVolta?.conferenteNome ?? local.conferenteNome),
        conferenteEnvioLogin: enviadaAtual
          ? local.conferenteLogin
          : (ultimaVolta?.conferenteLogin ?? local.conferenteLogin),
        emNovaConferencia: somenteVoltaAberta
          ? false
          : local.status === RECEBIMENTO_STATUS.EM_CONFERENCIA,
      },
      cab
    ),
    conferenteUsuarioId: local.conferenteUsuarioId,
    conferenteAtualNome: local.conferenteNome,
    conferenteAtualLogin: local.conferenteLogin,
    atribuidoEm: local.atribuidoEm,
    atribuidoPorLogin: local.atribuidoPorLogin,
    finalizadoEm: local.finalizadoEm,
    mesaUltimaAcao: local.mesaUltimaAcao,
    mesaAcaoEm: local.mesaAcaoEm,
    mesaAcaoPorLogin: local.mesaAcaoPorLogin,
    mesaAceiteJustificativa: local.mesaAceiteJustificativa,
    cancelamentoMotivo: local.cancelamentoMotivo,
    devolucao: local.idDocumentoDevolucaoNomus
      ? {
          idDocumento: local.idDocumentoDevolucaoNomus,
          numeroDocumentoFiscal: local.numeroDocumentoDevolucao,
          numeroNfe: local.numeroNfeDevolucao,
          vinculadaEm: local.devolucaoVinculadaEm,
        }
      : null,
    historicosConferencia,
    erro: erro || undefined,
  });
}

export async function getRecebimentoTratativa(_req: Request, res: Response): Promise<void> {
  const cfg = await getRecebimentoTratativaConfig();
  res.json(cfg);
}

export async function putRecebimentoTratativa(req: Request, res: Response): Promise<void> {
  if (await recusarVisaoSomenteQualidade(req, res)) return;
  const usuario = await usuarioLogado(req);
  if (!usuario) {
    res.status(401).json({ error: 'Não autorizado.' });
    return;
  }
  const permissoes = await getPermissoesUsuario(usuario.login);
  if (!permissoes.includes(PERMISSOES.RECEBIMENTO_TOTAL) && !permissoes.includes(PERMISSOES.RECEBIMENTO_MESA)) {
    res.status(403).json({ error: 'Sem permissão para configurar a tratativa.' });
    return;
  }
  try {
    const salvo = await setRecebimentoTratativaConfig({
      percentualFalta: Number(req.body?.percentualFalta),
      qualidadeIds: Array.isArray(req.body?.qualidadeIds) ? req.body.qualidadeIds : [],
      comprasIds: Array.isArray(req.body?.comprasIds) ? req.body.comprasIds : [],
    });
    res.json({ ok: true, ...salvo });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(400).json({ error: msg });
  }
}

export async function getRecebimentoQualidadeEmail(_req: Request, res: Response): Promise<void> {
  const cfg = await listarDestinatariosQualidadeConferencia();
  res.json(cfg);
}

export async function putRecebimentoQualidadeEmail(req: Request, res: Response): Promise<void> {
  const usuario = await usuarioLogado(req);
  if (!usuario) {
    res.status(401).json({ error: 'Não autorizado.' });
    return;
  }
  try {
    const ids = await setDestinatariosQualidadeConferencia(
      Array.isArray(req.body?.usuarioIds) ? req.body.usuarioIds : []
    );
    res.json({ ok: true, ids });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(400).json({ error: msg });
  }
}

export async function getRecebimentoRncsDisponiveis(_req: Request, res: Response): Promise<void> {
  const rows = await prisma.sgqRegistro.findMany({
    where: { tipo: 'rnc', status: 'em_tratamento' },
    select: { id: true, numero: true, status: true },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });
  res.json({
    rncs: rows.map((row) => ({
      id: row.id,
      numero: row.numero,
      status: row.status,
      statusLabel: 'Em andamento',
    })),
  });
}

/**
 * POST /api/recebimento/mesa/documentos/:id/vincular-rnc
 * body: { registroId: number }
 */
export async function postRecebimentoMesaVincularRnc(req: Request, res: Response): Promise<void> {
  const usuario = await usuarioLogado(req);
  if (!usuario) {
    res.status(401).json({ error: 'Não autorizado.' });
    return;
  }
  const visao = await visaoMesa(usuario.login);
  if (!visao?.podeVincularRnc) {
    res.status(403).json({ error: 'Só quem recebe o e-mail da qualidade vincula a RNC.' });
    return;
  }
  const idDocumento = Math.trunc(Number(req.params.id));
  const registroId = Math.trunc(Number(req.body?.registroId));
  if (!Number.isFinite(idDocumento) || idDocumento <= 0) {
    res.status(400).json({ error: 'idDocumento inválido.' });
    return;
  }
  if (!Number.isFinite(registroId) || registroId <= 0) {
    res.status(400).json({ error: 'Selecione a RNC.' });
    return;
  }
  const local = await obterConferenciaPorDocumento(idDocumento);
  if (!local || local.status !== RECEBIMENTO_STATUS.AGUARDANDO_QUALIDADE) {
    res.status(409).json({ error: 'Este documento não está aguardando a RNC da Qualidade.' });
    return;
  }
  const registro = await prisma.sgqRegistro.findUnique({
    where: { id: registroId },
    select: { id: true, tipo: true, numero: true, status: true },
  });
  if (!registro || registro.tipo !== 'rnc' || registro.status !== 'em_tratamento') {
    res.status(400).json({ error: 'Vincule apenas uma RNC em andamento.' });
    return;
  }
  if (local.qualidadeMotivo === 'inspecao') {
    const atualizado = await concluirRncInspecaoConferencia({
      conferenciaId: local.id,
      registroId: registro.id,
      numero: registro.numero,
      login: usuario.login,
    });
    res.json({
      ok: true,
      status: atualizado.status,
      statusLabel: RECEBIMENTO_STATUS_LABEL[atualizado.status],
      rncVinculo: {
        registroId: atualizado.rncRegistroId,
        numero: atualizado.rncNumero,
        vinculadoEm: atualizado.rncVinculadoEm,
        vinculadoPorLogin: atualizado.rncVinculadoPorLogin,
      },
    });
    return;
  }
  await prisma.recebimentoInspecaoAvaliacao.updateMany({
    where: { conferenciaId: local.id, avaliacao: 'reprovado', rncRegistroId: null },
    data: {
      rncRegistroId: registro.id,
      rncNumero: registro.numero,
      rncVinculadoPorLogin: usuario.login,
    },
  });
  const atualizado = await vincularRncRegistroConferencia({
    conferenciaId: local.id,
    registroId: registro.id,
    numero: registro.numero,
    login: usuario.login,
  });
  res.json({
    ok: true,
    status: atualizado.status,
    statusLabel: RECEBIMENTO_STATUS_LABEL[atualizado.status],
    rncVinculo: {
      registroId: atualizado.rncRegistroId,
      numero: atualizado.rncNumero,
      vinculadoEm: atualizado.rncVinculadoEm,
      vinculadoPorLogin: atualizado.rncVinculadoPorLogin,
    },
  });
}

/**
 * POST /api/recebimento/mesa/documentos/:id/rnc
 * body: { arquivo: { fileName, contentBase64 } }
 */
export async function postRecebimentoMesaRnc(req: Request, res: Response): Promise<void> {
  const usuario = await usuarioLogado(req);
  if (!usuario) {
    res.status(401).json({ error: 'Não autorizado.' });
    return;
  }
  const visao = await visaoMesa(usuario.login);
  if (!visao?.podeVincularRnc) {
    res.status(403).json({ error: 'Só quem recebe o e-mail da qualidade vincula a RNC.' });
    return;
  }
  const idDocumento = Math.trunc(Number(req.params.id));
  if (!Number.isFinite(idDocumento) || idDocumento <= 0) {
    res.status(400).json({ error: 'idDocumento inválido.' });
    return;
  }
  const local = await obterConferenciaPorDocumento(idDocumento);
  if (!local || local.status !== RECEBIMENTO_STATUS.AGUARDANDO_QUALIDADE) {
    res.status(409).json({ error: 'Este documento não está aguardando a RNC da Qualidade.' });
    return;
  }
  const arquivo = req.body?.arquivo as { fileName?: string; contentBase64?: string } | undefined;
  if (!arquivo?.fileName || !arquivo.contentBase64) {
    res.status(400).json({ error: 'Anexe a RNC para direcionar o caso ao Compras.' });
    return;
  }
  try {
    const salvo = saveRecebimentoRnc({
      fileName: arquivo.fileName,
      contentBase64: arquivo.contentBase64,
    });
    const atualizado = await anexarRncConferencia({
      conferenciaId: local.id,
      nomeArquivo: salvo.originalName,
      caminhoArquivo: salvo.storagePath,
      mimeType: salvo.mimeType,
      login: usuario.login,
    });
    res.json({
      ok: true,
      status: atualizado.status,
      statusLabel: RECEBIMENTO_STATUS_LABEL[atualizado.status],
      rnc: {
        nomeArquivo: atualizado.rncNomeArquivo,
        anexadoEm: atualizado.rncAnexadoEm,
        anexadoPorLogin: atualizado.rncAnexadoPorLogin,
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(400).json({ error: msg });
  }
}

export async function getRecebimentoInspecaoAnexo(req: Request, res: Response): Promise<void> {
  const idDocumento = Math.trunc(Number(req.params.id));
  const anexoId = Math.trunc(Number(req.params.anexoId));
  if (!Number.isFinite(idDocumento) || idDocumento <= 0 || !Number.isFinite(anexoId) || anexoId <= 0) {
    res.status(400).json({ error: 'Anexo inválido.' });
    return;
  }
  const local = await obterConferenciaPorDocumento(idDocumento);
  if (!local) {
    res.status(404).json({ error: 'Documento não encontrado.' });
    return;
  }
  const vivo = await prisma.recebimentoInspecaoAnexo.findFirst({
    where: { id: anexoId, avaliacao: { conferenciaId: local.id } },
  });
  let nome = vivo?.nome ?? null;
  let caminho = vivo?.caminho ?? null;
  let mime = vivo?.mime ?? null;
  if (!vivo) {
    const ciclos = await listarCiclosConferencia(local.id);
    for (const ciclo of ciclos) {
      for (const inspecao of ciclo.inspecoes) {
        const achado = inspecao.anexos?.find((anexo) => anexo.id === anexoId && anexo.caminho);
        if (!achado?.caminho) continue;
        nome = achado.nome;
        caminho = achado.caminho;
        mime = achado.mime ?? null;
      }
    }
  }
  const abs = resolveRecebimentoInspecaoAnexoAbsPath(caminho);
  if (!nome || !abs) {
    res.status(404).json({ error: 'Anexo não encontrado neste documento.' });
    return;
  }
  const seguro = nome.replace(/[\r\n"]/g, '') || 'anexo';
  res.setHeader('Content-Type', mime || 'application/octet-stream');
  res.setHeader(
    'Content-Disposition',
    `inline; filename="${seguro}"; filename*=UTF-8''${encodeURIComponent(nome)}`
  );
  res.sendFile(abs);
}

export async function getRecebimentoMesaRncArquivo(req: Request, res: Response): Promise<void> {
  const idDocumento = Math.trunc(Number(req.params.id));
  const local = await obterConferenciaPorDocumento(idDocumento);
  const abs = resolveRecebimentoRncAbsPath(local?.rncCaminhoArquivo);
  if (!local?.rncNomeArquivo || !abs) {
    res.status(404).json({ error: 'RNC não encontrada neste documento.' });
    return;
  }
  const nome = local.rncNomeArquivo.replace(/[\r\n"]/g, '') || 'rnc';
  res.setHeader('Content-Type', local.rncMimeType || 'application/octet-stream');
  res.setHeader('Content-Disposition', `inline; filename="${nome}"; filename*=UTF-8''${encodeURIComponent(local.rncNomeArquivo)}`);
  res.sendFile(abs);
}

/**
 * POST /api/recebimento/mesa/documentos/:id/devolver-conferente
 * body: { conferenteUsuarioId: number }
 * A Mesa escolhe quem recebe a nova conferência. Só os itens divergentes reabrem.
 */
export async function postRecebimentoMesaDevolverConferente(req: Request, res: Response): Promise<void> {
  if (await recusarVisaoSomenteQualidade(req, res)) return;
  const usuario = await usuarioLogado(req);
  if (!usuario) {
    res.status(401).json({ error: 'Não autorizado.' });
    return;
  }
  const idDocumento = Math.trunc(Number(req.params.id));
  const conferenteUsuarioId = Math.trunc(Number(req.body?.conferenteUsuarioId));
  if (!Number.isFinite(conferenteUsuarioId) || conferenteUsuarioId <= 0) {
    res.status(400).json({ error: 'Selecione o conferente da nova conferência.' });
    return;
  }
  const local = await obterConferenciaPorDocumento(idDocumento);
  if (!local || local.status !== RECEBIMENTO_STATUS.AGUARDANDO_COMPRAS) {
    res.status(409).json({ error: 'Este documento ainda não está com o setor de compras.' });
    return;
  }
  const conferente = await prisma.usuario.findUnique({
    where: { id: conferenteUsuarioId },
    select: { id: true, login: true, nome: true, ativo: true },
  });
  if (!conferente || conferente.ativo === false) {
    res.status(400).json({ error: 'Conferente inválido ou inativo.' });
    return;
  }
  const permitidos = await listarConferentesRecebimento();
  if (!permitidos.some((c) => c.id === conferente.id)) {
    res.status(400).json({
      error: 'Este usuário não está classificado como conferente. Marque "Usuário conferente" no grupo dele.',
    });
    return;
  }
  const atualizado = await deliberarConferente({
    idDocumentoEstoque: idDocumento,
    numeroDocumento: local.numeroDocumento,
    conferente: { id: conferente.id, login: conferente.login, nome: conferente.nome },
    atribuidoPor: usuario,
    mesaAcao: 'DEVOLVER_CONFERENTE',
    preservarItensConferidos: true,
  });
  notificarDocumentoEnviadoConferencia(atualizado.numeroDocumento ?? local.numeroDocumento, idDocumento);
  res.json({
    ok: true,
    status: atualizado.status,
    statusLabel: RECEBIMENTO_STATUS_LABEL[atualizado.status],
    conferenteUsuarioId: atualizado.conferenteUsuarioId,
    conferenteLogin: atualizado.conferenteLogin,
    conferenteNome: atualizado.conferenteNome,
    atribuidoEm: atualizado.atribuidoEm,
  });
}
