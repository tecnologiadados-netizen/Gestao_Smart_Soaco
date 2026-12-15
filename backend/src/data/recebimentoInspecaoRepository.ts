import { prisma } from '../config/prisma.js';
import { carregarPlanosInspecao } from './recebimentoInspecaoNomus.js';
import {
  queryPedidosCompraDoDocumento,
  type RecebimentoPedidoCompraItem,
} from './recebimentoNomusRepository.js';
import {
  avaliarPrazoEntrega,
  avaliarResposta,
  avaliacaoFinalValida,
  ehPrazoDeEntrega,
  respostaInspecaoPreenchida,
  sugerirAvaliacaoFinal,
  type AvaliacaoFinalCodigo,
  type CriterioInspecaoPlano,
  type PrazoEntregaCalculado,
  type RespostaInspecaoSalva,
} from './recebimentoInspecaoPlano.js';

export type PrazoAutomaticoDto = {
  previsao: string | null;
  envio: string | null;
  dias: number | null;
  toleranciaDias: number | null;
  pedido: string | null;
  aviso: string | null;
};

export type CriterioInspecaoDto = {
  idCaracteristica: number;
  nome: string;
  ajuda: string;
  modo: CriterioInspecaoPlano['modo'];
  unidade: string | null;
  opcoes: string[];
  obrigatoria: boolean;
  valorEncontrado: string | null;
  conforme: boolean | null;
  prazo: PrazoAutomaticoDto | null;
};

export type AnexoInspecaoDto = {
  id: number;
  nome: string;
};

export type AvaliacaoFinalDto = {
  sugestao: AvaliacaoFinalCodigo | null;
  escolhida: AvaliacaoFinalCodigo | null;
  naoConformes: number;
  total: number;
  observacao: string | null;
  qtdeReprovada: number | null;
  anexoNome: string | null;
  anexos: AnexoInspecaoDto[];
  rncRegistroId: number | null;
  rncNumero: string | null;
  tratativa: string | null;
};

type ReprovacaoSalva = {
  qtdeReprovada: number | null;
  anexoNome: string | null;
  anexos: AnexoInspecaoDto[];
  rncRegistroId: number | null;
  rncNumero: string | null;
  tratativa: string | null;
};

export type InspecaoItemDto = {
  idItem: number;
  idProduto: number;
  criterios: CriterioInspecaoDto[];
  avaliacao: AvaliacaoFinalDto | null;
};

const REPROVACAO_VAZIA: ReprovacaoSalva = {
  qtdeReprovada: null,
  anexoNome: null,
  anexos: [],
  rncRegistroId: null,
  rncNumero: null,
  tratativa: null,
};

export function montarAvaliacaoFinal(
  criterios: CriterioInspecaoDto[],
  escolhida: string | null,
  observacao: string | null = null,
  reprovacao: ReprovacaoSalva = REPROVACAO_VAZIA
): AvaliacaoFinalDto | null {
  if (criterios.length === 0) return null;
  const completos = criterios.every((criterio) =>
    respostaInspecaoPreenchida(criterio, {
      valorEncontrado: criterio.valorEncontrado,
      conforme: criterio.conforme,
    })
  );
  const naoConformes = criterios.filter((criterio) => criterio.conforme === false).length;
  return {
    sugestao: completos ? sugerirAvaliacaoFinal(criterios.length, naoConformes) : null,
    escolhida: escolhida && avaliacaoFinalValida(escolhida) ? escolhida : null,
    naoConformes,
    total: criterios.length,
    observacao: observacao?.trim() || null,
    qtdeReprovada: reprovacao.qtdeReprovada,
    anexoNome: reprovacao.anexoNome,
    anexos: reprovacao.anexos,
    rncRegistroId: reprovacao.rncRegistroId,
    rncNumero: reprovacao.rncNumero,
    tratativa: reprovacao.tratativa,
  };
}

function reprovacaoDaLinha(
  row: (ReprovacaoSalva & { anexos?: Array<{ id: number; nome: string }> }) | undefined
): ReprovacaoSalva {
  if (!row) return REPROVACAO_VAZIA;
  return {
    qtdeReprovada: row.qtdeReprovada,
    anexoNome: row.anexoNome,
    anexos: (row.anexos ?? []).map((anexo) => ({ id: anexo.id, nome: anexo.nome })),
    rncRegistroId: row.rncRegistroId,
    rncNumero: row.rncNumero,
    tratativa: row.tratativa,
  };
}

function paraDto(
  criterio: CriterioInspecaoPlano,
  resposta: RespostaInspecaoSalva | undefined,
  prazo: PrazoAutomaticoDto | null = null
): CriterioInspecaoDto {
  return {
    idCaracteristica: criterio.idCaracteristica,
    nome: criterio.nome,
    ajuda: criterio.ajuda,
    modo: criterio.modo,
    unidade: criterio.unidade,
    opcoes: criterio.opcoes,
    obrigatoria: criterio.obrigatoria,
    valorEncontrado: resposta?.valorEncontrado ?? null,
    conforme: resposta?.conforme ?? null,
    prazo,
  };
}

function dataBr(ymd: string): string {
  const [ano, mes, dia] = ymd.split('-');
  return `${dia}/${mes}/${ano}`;
}

function dataCalendarioBrasil(data: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(data);
}

function escolherPrevisao(linhas: RecebimentoPedidoCompraItem[]): RecebimentoPedidoCompraItem | null {
  const comData = linhas.filter((linha) => linha.dataEntrega);
  if (comData.length === 0) return null;
  return [...comData].sort((a, b) => String(a.dataEntrega).localeCompare(String(b.dataEntrega)))[0] ?? null;
}

async function gravarPrazo(
  conferenciaId: number,
  idItem: number,
  idProduto: number,
  criterio: CriterioInspecaoPlano,
  calculado: PrazoEntregaCalculado,
  atual: RespostaInspecaoSalva | undefined
): Promise<void> {
  if (atual?.valorEncontrado === calculado.valorEncontrado && atual.conforme === calculado.conforme) return;
  await prisma.recebimentoInspecaoResultado.upsert({
    where: {
      conferenciaId_idItemDocumento_idCaracteristicaNomus: {
        conferenciaId,
        idItemDocumento: idItem,
        idCaracteristicaNomus: criterio.idCaracteristica,
      },
    },
    create: {
      conferenciaId,
      idItemDocumento: idItem,
      idProduto,
      idCaracteristicaNomus: criterio.idCaracteristica,
      nomeCaracteristica: criterio.nome,
      valorEncontrado: calculado.valorEncontrado,
      conforme: calculado.conforme,
      respondidoPorLogin: 'sistema',
      respondidoEm: new Date(),
    },
    update: {
      nomeCaracteristica: criterio.nome,
      valorEncontrado: calculado.valorEncontrado,
      conforme: calculado.conforme,
      respondidoPorLogin: 'sistema',
      respondidoEm: new Date(),
    },
  });
}

async function limparPrazoManual(
  conferenciaId: number,
  idItem: number,
  idCaracteristica: number,
  atual: RespostaInspecaoSalva | undefined
): Promise<void> {
  if (!atual) return;
  await prisma.recebimentoInspecaoResultado.deleteMany({
    where: { conferenciaId, idItemDocumento: idItem, idCaracteristicaNomus: idCaracteristica },
  });
}

async function respostasDaConferencia(conferenciaId: number) {
  const rows = await prisma.recebimentoInspecaoResultado.findMany({
    where: { conferenciaId },
  });
  const mapa = new Map<string, RespostaInspecaoSalva>();
  for (const row of rows) {
    mapa.set(`${row.idItemDocumento}:${row.idCaracteristicaNomus}`, {
      valorEncontrado: row.valorEncontrado,
      conforme: row.conforme,
    });
  }
  return mapa;
}

async function montarCriteriosDoItem(params: {
  conferenciaId: number;
  idItem: number;
  idProduto: number;
  criterios: CriterioInspecaoPlano[];
  respostas: Map<string, RespostaInspecaoSalva>;
  pedidos: RecebimentoPedidoCompraItem[];
  dataEnvio: string | null;
}): Promise<CriterioInspecaoDto[]> {
  const saida: CriterioInspecaoDto[] = [];
  for (const criterio of params.criterios) {
    const chave = `${params.idItem}:${criterio.idCaracteristica}`;
    const atual = params.respostas.get(chave);
    if (!ehPrazoDeEntrega(criterio.nome)) {
      saida.push(paraDto(criterio, atual));
      continue;
    }

    const tolerancia = criterio.maximo == null ? null : Math.round(criterio.maximo);
    const linhas = params.pedidos;
    const previsao = escolherPrevisao(linhas);
    let aviso: string | null = null;
    let calculado: PrazoEntregaCalculado | null = null;
    if (!params.dataEnvio) aviso = 'A Mesa ainda não registrou a data de envio ao conferente.';
    else if (linhas.length === 0) aviso = 'Este item não está vinculado a um pedido de compra.';
    else if (!previsao?.dataEntrega) aviso = 'O pedido vinculado não tem previsão de entrega.';
    else if (tolerancia == null) aviso = 'O cadastro do prazo não informa quantos dias de tolerância.';
    else {
      const resultado = avaliarPrazoEntrega({
        dataPrevisao: previsao.dataEntrega,
        dataEnvio: params.dataEnvio,
        toleranciaDias: tolerancia,
      });
      if ('erro' in resultado) aviso = resultado.erro;
      else calculado = resultado;
    }

    if (calculado) {
      await gravarPrazo(params.conferenciaId, params.idItem, params.idProduto, criterio, calculado, atual);
    } else {
      await limparPrazoManual(params.conferenciaId, params.idItem, criterio.idCaracteristica, atual);
    }

    const datasDistintas = new Set(linhas.map((linha) => linha.dataEntrega).filter(Boolean));
    saida.push(
      paraDto(criterio, calculado ?? undefined, {
        previsao: previsao?.dataEntrega ? dataBr(previsao.dataEntrega) : null,
        envio: params.dataEnvio ? dataBr(params.dataEnvio) : null,
        dias: calculado?.dias ?? null,
        toleranciaDias: tolerancia,
        pedido: previsao?.nome ?? (linhas[0]?.nome ?? null),
        aviso:
          aviso ??
          (datasDistintas.size > 1
            ? 'Há mais de uma previsão. A comparação usa a mais antiga.'
            : null),
      })
    );
  }
  return saida;
}

export async function montarInspecaoDoDocumento(
  conferenciaId: number,
  itens: { idItem: number; idProduto: number }[]
): Promise<{ inspecoes: InspecaoItemDto[]; erro: string | null }> {
  try {
    const [planos, respostas, conferencia] = await Promise.all([
      carregarPlanosInspecao(itens.map((it) => it.idProduto)),
      respostasDaConferencia(conferenciaId),
      prisma.recebimentoConferencia.findUnique({
        where: { id: conferenciaId },
        select: { idDocumentoEstoque: true, atribuidoEm: true },
      }),
    ]);
    const [pedidos, escolhas] = await Promise.all([
      conferencia
        ? queryPedidosCompraDoDocumento(conferencia.idDocumentoEstoque)
        : Promise.resolve({ porItem: new Map<number, RecebimentoPedidoCompraItem[]>() }),
      prisma.recebimentoInspecaoAvaliacao.findMany({
        where: { conferenciaId },
        include: { anexos: { orderBy: { id: 'asc' } } },
      }),
    ]);
    const dataEnvio = conferencia?.atribuidoEm ? dataCalendarioBrasil(conferencia.atribuidoEm) : null;
    const escolhaPorItem = new Map(escolhas.map((row) => [row.idItemDocumento, row]));
    const inspecoes: InspecaoItemDto[] = [];
    for (const it of itens) {
      const criterios = await montarCriteriosDoItem({
        conferenciaId,
        idItem: it.idItem,
        idProduto: it.idProduto,
        criterios: planos.get(it.idProduto) ?? [],
        respostas,
        pedidos: pedidos.porItem.get(it.idItem) ?? [],
        dataEnvio,
      });
      inspecoes.push({
        idItem: it.idItem,
        idProduto: it.idProduto,
        criterios,
        avaliacao: montarAvaliacaoFinal(
          criterios,
          escolhaPorItem.get(it.idItem)?.avaliacao ?? null,
          escolhaPorItem.get(it.idItem)?.observacao ?? null,
          reprovacaoDaLinha(escolhaPorItem.get(it.idItem))
        ),
      });
    }
    return { inspecoes, erro: null };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('Falha ao ler o plano de inspeção no Nomus:', msg);
    return {
      inspecoes: itens.map((it) => ({
        idItem: it.idItem,
        idProduto: it.idProduto,
        criterios: [],
        avaliacao: null,
      })),
      erro: 'Não foi possível ler a inspeção do produto no Nomus.',
    };
  }
}

export async function textoInspecaoPendente(
  conferenciaId: number,
  itens: { idItem: number; idProduto: number; conferido: boolean }[]
): Promise<string | null> {
  const conferidos = itens.filter((it) => it.conferido);
  if (conferidos.length === 0) return null;
  let painel: { inspecoes: InspecaoItemDto[]; erro: string | null };
  try {
    painel = await montarInspecaoDoDocumento(conferenciaId, conferidos);
  } catch {
    return null;
  }
  if (painel.erro) return null;
  const falta = painel.inspecoes.some((item) =>
    item.criterios.some(
      (criterio) =>
        !respostaInspecaoPreenchida(criterio, {
          valorEncontrado: criterio.valorEncontrado,
          conforme: criterio.conforme,
        })
    )
  );
  if (falta) return 'Conclua a inspeção dos itens conferidos antes de devolver à Mesa.';
  const semAvaliacao = painel.inspecoes.some(
    (item) => item.avaliacao != null && item.avaliacao.sugestao != null && item.avaliacao.escolhida == null
  );
  if (semAvaliacao) return 'Escolha a avaliação final antes de devolver à Mesa.';
  const reprovadoIncompleto = painel.inspecoes.some((item) => {
    if (item.avaliacao?.escolhida !== 'reprovado') return false;
    return !item.avaliacao.observacao || !(item.avaliacao.qtdeReprovada != null && item.avaliacao.qtdeReprovada > 0);
  });
  if (reprovadoIncompleto) {
    return 'Na reprovação, informe a quantidade guardada e a observação antes de concluir a inspeção.';
  }
  return null;
}

export async function salvarAvaliacaoFinal(params: {
  conferenciaId: number;
  idItem: number;
  idProduto: number;
  avaliacao: AvaliacaoFinalCodigo;
  observacao: string | null;
  qtdeReprovada: number | null;
  qtdeConferida: number;
  login: string | null;
}): Promise<AvaliacaoFinalDto> {
  const painel = await montarInspecaoDoDocumento(params.conferenciaId, [
    { idItem: params.idItem, idProduto: params.idProduto },
  ]);
  if (painel.erro) throw new Error(painel.erro);
  const item = painel.inspecoes[0];
  if (!item?.avaliacao) throw new Error('Este material não tem inspeção para avaliar.');
  if (item.avaliacao.sugestao == null) {
    throw new Error('Responda todos os pontos antes da avaliação final.');
  }
  if (params.avaliacao === 'reprovado') {
    if (!params.observacao) throw new Error('A observação é obrigatória na reprovação.');
    if (params.qtdeReprovada == null || !(params.qtdeReprovada > 0)) {
      throw new Error('Informe a quantidade reprovada. Ela fica guardada.');
    }
    if (params.qtdeReprovada > params.qtdeConferida + 0.0001) {
      throw new Error('A quantidade reprovada não pode passar da quantidade conferida.');
    }
  }
  const anterior = await prisma.recebimentoInspecaoAvaliacao.findUnique({
    where: {
      conferenciaId_idItemDocumento: {
        conferenciaId: params.conferenciaId,
        idItemDocumento: params.idItem,
      },
    },
  });
  const reprovado = params.avaliacao === 'reprovado';
  const dadosReprovacao = reprovado
    ? {
        qtdeReprovada: params.qtdeReprovada,
        tratativa: 'material_guardado',
        anexoNome: anterior?.anexoNome ?? null,
        anexoCaminho: anterior?.anexoCaminho ?? null,
        anexoMime: anterior?.anexoMime ?? null,
        rncRegistroId: anterior?.rncRegistroId ?? null,
        rncNumero: anterior?.rncNumero ?? null,
        rncVinculadoPorLogin: anterior?.rncVinculadoPorLogin ?? null,
      }
    : {
        qtdeReprovada: null,
        tratativa: null,
        anexoNome: null,
        anexoCaminho: null,
        anexoMime: null,
        rncRegistroId: null,
        rncNumero: null,
        rncVinculadoPorLogin: null,
      };
  const gravada = await prisma.recebimentoInspecaoAvaliacao.upsert({
    where: {
      conferenciaId_idItemDocumento: {
        conferenciaId: params.conferenciaId,
        idItemDocumento: params.idItem,
      },
    },
    create: {
      conferenciaId: params.conferenciaId,
      idItemDocumento: params.idItem,
      idProduto: params.idProduto,
      avaliacao: params.avaliacao,
      observacao: params.observacao,
      escolhidaPorLogin: params.login,
      escolhidaEm: new Date(),
      ...dadosReprovacao,
    },
    update: {
      idProduto: params.idProduto,
      avaliacao: params.avaliacao,
      observacao: params.observacao,
      escolhidaPorLogin: params.login,
      escolhidaEm: new Date(),
      ...dadosReprovacao,
    },
  });
  if (!reprovado) {
    await prisma.recebimentoInspecaoAnexo.deleteMany({ where: { avaliacaoId: gravada.id } });
  }
  const anexos = reprovado
    ? (
        await prisma.recebimentoInspecaoAnexo.findMany({
          where: { avaliacaoId: gravada.id },
          orderBy: { id: 'asc' },
        })
      ).map((anexo) => ({ id: anexo.id, nome: anexo.nome }))
    : [];
  return {
    ...item.avaliacao,
    escolhida: params.avaliacao,
    observacao: params.observacao,
    qtdeReprovada: dadosReprovacao.qtdeReprovada,
    anexoNome: anexos.map((anexo) => anexo.nome).join(', ') || null,
    anexos,
    rncRegistroId: dadosReprovacao.rncRegistroId,
    rncNumero: dadosReprovacao.rncNumero,
    tratativa: dadosReprovacao.tratativa,
  };
}

export async function anexarReprovacaoInspecao(params: {
  conferenciaId: number;
  idItem: number;
  nomeArquivo: string;
  caminhoArquivo: string;
  mimeType: string;
}): Promise<AnexoInspecaoDto> {
  const row = await prisma.recebimentoInspecaoAvaliacao.findUnique({
    where: {
      conferenciaId_idItemDocumento: {
        conferenciaId: params.conferenciaId,
        idItemDocumento: params.idItem,
      },
    },
  });
  if (!row || row.avaliacao !== 'reprovado') {
    throw new Error('Anexe o arquivo depois de reprovar o material.');
  }
  const criado = await prisma.recebimentoInspecaoAnexo.create({
    data: {
      avaliacaoId: row.id,
      nome: params.nomeArquivo,
      caminho: params.caminhoArquivo,
      mime: params.mimeType,
    },
  });
  const todos = await prisma.recebimentoInspecaoAnexo.findMany({
    where: { avaliacaoId: row.id },
    orderBy: { id: 'asc' },
  });
  await prisma.recebimentoInspecaoAvaliacao.update({
    where: { id: row.id },
    data: { anexoNome: todos.map((anexo) => anexo.nome).join(', ') },
  });
  return { id: criado.id, nome: criado.nome };
}

export async function excluirAnexoReprovacaoInspecao(params: {
  conferenciaId: number;
  idItem: number;
  anexoId: number;
}): Promise<{ caminho: string }> {
  const row = await prisma.recebimentoInspecaoAvaliacao.findUnique({
    where: {
      conferenciaId_idItemDocumento: {
        conferenciaId: params.conferenciaId,
        idItemDocumento: params.idItem,
      },
    },
  });
  if (!row || row.avaliacao !== 'reprovado') {
    throw new Error('Exclua o arquivo na reprovação do material.');
  }
  const anexo = await prisma.recebimentoInspecaoAnexo.findFirst({
    where: { id: params.anexoId, avaliacaoId: row.id },
  });
  if (!anexo) throw new Error('Este anexo não está nesta reprovação.');
  await prisma.recebimentoInspecaoAnexo.delete({ where: { id: anexo.id } });
  const restantes = await prisma.recebimentoInspecaoAnexo.findMany({
    where: { avaliacaoId: row.id },
    orderBy: { id: 'asc' },
  });
  await prisma.recebimentoInspecaoAvaliacao.update({
    where: { id: row.id },
    data: {
      anexoNome: restantes.length > 0 ? restantes.map((item) => item.nome).join(', ') : null,
      ...(row.anexoCaminho === anexo.caminho
        ? { anexoCaminho: null, anexoMime: null }
        : {}),
    },
  });
  return { caminho: anexo.caminho };
}

export async function vincularRncReprovacaoInspecao(params: {
  conferenciaId: number;
  idItem: number;
  registroId: number;
  numero: string;
  login: string;
}): Promise<{ rncRegistroId: number; rncNumero: string }> {
  const row = await prisma.recebimentoInspecaoAvaliacao.findUnique({
    where: {
      conferenciaId_idItemDocumento: {
        conferenciaId: params.conferenciaId,
        idItemDocumento: params.idItem,
      },
    },
  });
  if (!row || row.avaliacao !== 'reprovado') {
    throw new Error('Vincule a RNC depois de reprovar o material.');
  }
  await prisma.recebimentoInspecaoAvaliacao.update({
    where: { id: row.id },
    data: {
      rncRegistroId: params.registroId,
      rncNumero: params.numero,
      rncVinculadoPorLogin: params.login,
    },
  });
  return { rncRegistroId: params.registroId, rncNumero: params.numero };
}

export async function salvarRespostaInspecao(params: {
  conferenciaId: number;
  idItem: number;
  idProduto: number;
  idCaracteristica: number;
  valor: string | null;
  conforme: boolean | null;
  login: string | null;
}): Promise<CriterioInspecaoDto> {
  const planos = await carregarPlanosInspecao([params.idProduto]);
  const criterio = (planos.get(params.idProduto) ?? []).find(
    (item) => item.idCaracteristica === params.idCaracteristica
  );
  if (!criterio) {
    throw new Error('Esta característica não faz parte da inspeção deste produto.');
  }
  if (ehPrazoDeEntrega(criterio.nome)) {
    throw new Error('O prazo de entrega é calculado pela previsão do pedido e pela data de envio ao conferente.');
  }
  const avaliado = avaliarResposta(criterio, { valor: params.valor, conforme: params.conforme });
  if ('erro' in avaliado) throw new Error(avaliado.erro);

  await prisma.recebimentoInspecaoResultado.upsert({
    where: {
      conferenciaId_idItemDocumento_idCaracteristicaNomus: {
        conferenciaId: params.conferenciaId,
        idItemDocumento: params.idItem,
        idCaracteristicaNomus: params.idCaracteristica,
      },
    },
    create: {
      conferenciaId: params.conferenciaId,
      idItemDocumento: params.idItem,
      idProduto: params.idProduto,
      idCaracteristicaNomus: params.idCaracteristica,
      nomeCaracteristica: criterio.nome,
      valorEncontrado: avaliado.valorEncontrado,
      conforme: avaliado.conforme,
      respondidoPorLogin: params.login,
      respondidoEm: new Date(),
    },
    update: {
      nomeCaracteristica: criterio.nome,
      valorEncontrado: avaliado.valorEncontrado,
      conforme: avaliado.conforme,
      respondidoPorLogin: params.login,
      respondidoEm: new Date(),
    },
  });

  return paraDto(criterio, avaliado);
}
