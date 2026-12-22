import { prisma } from '../config/prisma.js';
import { nomusRest } from './nomusRest.js';
import { listarFormas, precosDaTabela } from './pdvCatalogo.js';
import { PdvErro } from './pdvErro.js';
import { lerTributacaoPedido, saldoDisponivel } from './pdvEstoque.js';
import {
  condicaoDocumentoEmpresa5,
  criarDocumentoSaidaNomus,
  criarPedidoNomus,
  criarPropostaNomus,
  destinoPermitido,
  emissaoFiscalPermitida,
  garantirVendedorPedidoEmpresa5,
  itensPropostaNomus,
  lerEmitenteNomusSql,
  lerVendedorPedidoNomus,
  normalizarDestino,
  normalizarModoOperacao,
  normalizarTipoEmissaoFiscal,
  vendedorNomusAtivo,
  type ConfigNomusPdv,
  type DadosPropostaPdv,
  type DestinoVendaPdv,
} from './pdvNomusVenda.js';
import { abrirPfx, type CertificadoAberto } from './fiscal/certificado.js';
import { emitirNota, type EmitenteNota } from './fiscal/emitir.js';
import { decifrar, decifrarTexto } from './secrets.js';

export { PdvErro } from './pdvErro.js';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function configNomusDe(config: {
  idEmpresa: number;
  idTabelaPreco: number | null;
  idTipoMovimentacao: number | null;
  idTipoPedido: number | null;
  idSetorSaida: number | null;
  idCondicaoPagamento: number | null;
  idFormaPagamento: number | null;
  idContaBancaria: number | null;
  idPessoaVendedor: number | null;
}): ConfigNomusPdv {
  if (!config.idTabelaPreco || !config.idSetorSaida || !config.idTipoMovimentacao) {
    throw new PdvErro('A empresa do PDV ainda não tem tabela, setor e tipo de movimentação.', 409);
  }
  return {
    idEmpresa: config.idEmpresa,
    idTabelaPreco: config.idTabelaPreco,
    idTipoMovimentacao: config.idTipoMovimentacao,
    idTipoPedido: config.idTipoPedido,
    idSetorSaida: config.idSetorSaida,
    idCondicaoPagamento: config.idCondicaoPagamento,
    idFormaPagamento: config.idFormaPagamento,
    idContaBancaria: config.idContaBancaria,
    idPessoaVendedor: config.idPessoaVendedor,
  };
}

export async function caixaAberto(usuarioId: number, idEmpresa: number) {
  return prisma.pdvCaixa.findFirst({
    where: { usuarioId, idEmpresa, status: 'aberto' },
    include: { movimentos: { orderBy: { createdAt: 'asc' } } },
  });
}

export async function abrirCaixa(usuarioId: number, idEmpresa: number, fundoTroco: number) {
  const existente = await caixaAberto(usuarioId, idEmpresa);
  if (existente) throw new PdvErro('Já existe um caixa aberto para esta empresa.');
  const caixa = await prisma.pdvCaixa.create({
    data: {
      usuarioId,
      idEmpresa,
      fundoTroco: round2(fundoTroco),
      movimentos: { create: { tipo: 'abertura', valor: round2(fundoTroco), observacao: 'Abertura' } },
    },
    include: { movimentos: true },
  });
  return caixa;
}

export async function movimentarCaixa(
  usuarioId: number,
  idEmpresa: number,
  tipo: 'suprimento' | 'sangria',
  valor: number,
  observacao: string,
) {
  const caixa = await caixaAberto(usuarioId, idEmpresa);
  if (!caixa) throw new PdvErro('Abra o caixa antes de lançar movimento.', 409);
  if (valor <= 0) throw new PdvErro('Informe um valor maior que zero.');
  return prisma.pdvCaixaMovimento.create({
    data: { caixaId: caixa.id, tipo, valor: round2(valor), observacao },
  });
}

export async function retomarEspera(idEmpresa: number, vendaId: number) {
  const venda = await prisma.pdvVenda.findFirst({
    where: { id: vendaId, idEmpresa, status: 'espera' },
    include: { itens: true, pagamentos: true },
  });
  if (!venda) throw new PdvErro('Venda pendente não encontrada.', 404);
  await prisma.pdvVenda.update({ where: { id: venda.id }, data: { status: 'cancelada' } });
  return venda;
}

export async function fecharCaixa(usuarioId: number, idEmpresa: number) {
  const caixa = await caixaAberto(usuarioId, idEmpresa);
  if (!caixa) throw new PdvErro('Não há caixa aberto.', 409);
  return prisma.pdvCaixa.update({
    where: { id: caixa.id },
    data: { status: 'fechado', fechadoEm: new Date() },
    include: { movimentos: true, vendas: true },
  });
}

type ItemEntrada = {
  idProduto: number;
  codigo: string;
  descricao: string;
  quantidade: number;
  valorUnitario: number;
  descontoPercentual: number;
  ncm: string;
  origem: string;
  idUnidadeMedida: number | null;
  aliquotaIpi?: number;
  atributosItem?: Array<{ nomeAtributo: string; valorAtributo: string }>;
};

type PagamentoEntrada = { idFormaPagamento: number; valor: number };

export async function confirmarVenda(input: {
  usuarioId: number;
  idEmpresa: number;
  itens: ItemEntrada[];
  pagamentos: PagamentoEntrada[];
  idPessoaCliente: number | null;
  clienteNome: string;
  clienteDocumento: string;
  clienteContribuinte: boolean;
  clienteIe: string;
  clienteUf: string;
  observacao: string;
  fiscal: 'nenhuma' | 'nfce' | 'nfe';
  espera: boolean;
  destino?: DestinoVendaPdv | string;
  idFormaPagamento?: number | null;
  idCondicaoPagamento?: number | null;
  idTipoMovimentacao?: number | null;
  idContato?: number | null;
  idPessoaVendedor?: number | null;
  dataValidade?: string;
  atributosProposta?: Array<{ nomeAtributo: string; valorAtributo: string }>;
  atributosItemProposta?: Array<{ nomeAtributo: string; valorAtributo: string }>;
  localRetiradaDifEnderecoRemetente?: boolean;
  idEnderecoLocalRetirada?: number | null;
  localEntregaDifEnderecoDestinatario?: boolean;
  idEnderecoLocalEntrega?: number | null;
}) {
  const config = await prisma.pdvEmpresaConfig.findUnique({ where: { idEmpresa: input.idEmpresa } });
  if (!config?.idTabelaPreco || !config.idSetorSaida || !config.idTipoMovimentacao) {
    throw new PdvErro('A empresa do PDV ainda não tem tabela, setor e tipo de movimentação.', 409);
  }
  const modo = normalizarModoOperacao(config.modoOperacao);
  const destino = normalizarDestino(input.destino ?? (modo === 'orcamento' ? 'orcamento' : 'pedido'));
  if (!destinoPermitido(modo, destino)) {
    throw new PdvErro(
      modo === 'orcamento'
        ? 'Esta empresa está configurada só para orçamento.'
        : 'Esta empresa está configurada só para pedido direto.',
      409,
    );
  }
  if (!input.itens.length) throw new PdvErro('Inclua ao menos um produto.');
  if (destino === 'pedido' && !config.idTipoPedido) {
    throw new PdvErro('Configure o tipo de pedido desta empresa para emitir pedido.', 409);
  }
  if (!input.espera && destino === 'pedido' && (input.fiscal === 'nfce' || input.fiscal === 'nfe')) {
    await garantirCertificado(input.idEmpresa, input.fiscal);
  }
  const exigeCaixa = config.exigeAberturaCaixa !== false;
  const caixa = await caixaAberto(input.usuarioId, input.idEmpresa);
  if (exigeCaixa && !caixa && !input.espera && destino === 'pedido') {
    throw new PdvErro('Abra o caixa para concluir a venda.', 409);
  }

  const { descontoMaximo } = await precosDaTabela(config.idTabelaPreco);
  const descontoMax = descontoMaximo > 0 ? descontoMaximo : 0;
  const idCliente = input.idPessoaCliente || config.idPessoaConsumidor;
  if (!input.espera && !idCliente) {
    throw new PdvErro('Cadastre o cliente consumidor padrão desta empresa.', 409);
  }
  const itensOk = [];
  for (const item of input.itens) {
    item.quantidade = Number(item.quantidade);
    item.valorUnitario = Number(item.valorUnitario);
    item.descontoPercentual = Number(item.descontoPercentual) || 0;
    if (!Number.isFinite(item.quantidade) || item.quantidade <= 0) throw new PdvErro('Quantidade inválida.');
    if (item.descontoPercentual < 0 || item.descontoPercentual > descontoMax) {
      throw new PdvErro('Desconto acima do permitido pela tabela.');
    }
    const estoque = await saldoDisponivel(item.idProduto, input.idEmpresa, config.idSetorSaida);
    if (!config.ignorarEstoque) {
      if (!estoque.vinculado || estoque.disponivel <= 0) {
        throw new PdvErro(`${item.codigo || item.descricao} está sem estoque nesta empresa.`, 409);
      }
      if (item.quantidade > estoque.disponivel + 0.0001) {
        throw new PdvErro(
          `${item.codigo || item.descricao}: só há ${estoque.disponivel} em estoque nesta empresa.`,
          409,
        );
      }
    }
    itensOk.push({ ...item, saldo: estoque.disponivel });
  }

  const total = round2(
    itensOk.reduce((s, item) => {
      const bruto = item.quantidade * item.valorUnitario;
      return s + bruto * (1 - item.descontoPercentual / 100);
    }, 0),
  );
  const pago = round2(input.pagamentos.reduce((s, p) => s + p.valor, 0));
  if (!input.espera && destino === 'pedido' && pago + 0.009 < total) {
    throw new PdvErro('O pagamento não cobre o total da venda.');
  }
  const troco = destino === 'pedido' ? round2(Math.max(0, pago - total)) : 0;

  const idVendedor = input.idPessoaVendedor || config.idPessoaVendedor || null;
  if (input.idEmpresa === 5) {
    if (!idVendedor) throw new PdvErro('Selecione o vendedor da venda.', 409);
    if (!(await vendedorNomusAtivo(idVendedor))) {
      throw new PdvErro('O vendedor selecionado no PDV não está ativo no Nomus.', 409);
    }
  }

  const formas = await listarFormas().catch(() => []);
  const venda = await prisma.pdvVenda.create({
    data: {
      caixaId: caixa?.id ?? null,
      usuarioId: input.usuarioId,
      idEmpresa: input.idEmpresa,
      status: input.espera ? 'espera' : 'aberta',
      idPessoaCliente: input.idPessoaCliente,
      idPessoaVendedor: input.idEmpresa === 5 ? idVendedor : input.idPessoaVendedor || config.idPessoaVendedor,
      idCondicaoPagamento: input.idCondicaoPagamento || config.idCondicaoPagamento,
      idTipoMovimentacao: input.idTipoMovimentacao || config.idTipoMovimentacao,
      clienteNome: input.clienteNome,
      observacao: input.observacao,
      fiscalTipo: destino === 'orcamento' ? 'nenhuma' : input.fiscal,
      destinoNomus: destino,
      total,
      troco,
      itens: {
        create: itensOk.map((item) => ({
          idProduto: item.idProduto,
          codigo: item.codigo,
          descricao: item.descricao,
          quantidade: item.quantidade,
          valorUnitario: item.valorUnitario,
          descontoPercentual: item.descontoPercentual,
          idTabelaPreco: config.idTabelaPreco,
          ncm: item.ncm,
          origem: item.origem,
          idUnidadeMedida: item.idUnidadeMedida,
          saldo: item.saldo,
        })),
      },
      pagamentos: {
        create: input.pagamentos.map((p) => ({
          idFormaPagamento: p.idFormaPagamento,
          nomeForma: formas.find((f) => f.id === p.idFormaPagamento)?.nome ?? '',
          valor: round2(p.valor),
        })),
      },
    },
    include: { itens: true, pagamentos: true },
  });

  if (!config.ignorarEstoque) {
    for (const item of venda.itens) {
      const estoque = await saldoDisponivel(item.idProduto, input.idEmpresa, config.idSetorSaida, venda.id);
      if (!estoque.vinculado || item.quantidade > estoque.disponivel + 0.0001) {
        await prisma.pdvVenda.update({
          where: { id: venda.id },
          data: { status: 'erro', motivoFiscal: 'Estoque insuficiente na confirmação.' },
        });
        throw new PdvErro(
          `${item.codigo || item.descricao}: só há ${estoque.disponivel} em estoque nesta empresa.`,
          409,
        );
      }
    }
  }

  if (input.espera) return venda;

  const nomusCfg = configNomusDe({
    ...config,
    idEmpresa: input.idEmpresa,
    idPessoaVendedor: idVendedor,
  });
  const idForma =
    input.idFormaPagamento || input.pagamentos[0]?.idFormaPagamento || config.idFormaPagamento;
  const idTipoMov = input.idTipoMovimentacao || config.idTipoMovimentacao;
  const idCondicao = input.idCondicaoPagamento || config.idCondicaoPagamento;
  const dadosProposta: DadosPropostaPdv = {
    idContato: input.idContato,
    idTipoMovimentacao: idTipoMov,
    idCondicaoPagamento: idCondicao,
    idFormaPagamento: idForma,
    dataValidade: input.dataValidade,
    observacao: input.observacao,
    atributos: input.atributosProposta,
    atributosItem: input.atributosItemProposta,
    localRetiradaDifEnderecoRemetente: Boolean(input.localRetiradaDifEnderecoRemetente),
    idEnderecoLocalRetirada: input.idEnderecoLocalRetirada,
    localEntregaDifEnderecoDestinatario: Boolean(input.localEntregaDifEnderecoDestinatario),
    idEnderecoLocalEntrega: input.idEnderecoLocalEntrega,
  };
  // Usa itensOk (mesma ordem/atributos do request), não venda.itens do Prisma.
  const itensNomus = itensOk.map((item) => {
    const attrsItem =
      Array.isArray(item.atributosItem) && item.atributosItem.length
        ? item.atributosItem
            .map((a) => ({
              nomeAtributo: String(a?.nomeAtributo ?? '').trim(),
              valorAtributo: String(a?.valorAtributo ?? '').trim(),
            }))
            .filter((a) => a.nomeAtributo && a.valorAtributo)
        : input.atributosItemProposta;
    return {
      idProduto: item.idProduto,
      quantidade: item.quantidade,
      valorUnitario: item.valorUnitario,
      descontoPercentual: item.descontoPercentual,
      idUnidadeMedida: item.idUnidadeMedida,
      atributosItem: attrsItem,
    };
  });

  if (destino === 'orcamento') {
    let idProposta: number | null = null;
    try {
      idProposta = await criarPropostaNomus({
        config: nomusCfg,
        idCliente: idCliente!,
        clienteNome: input.clienteNome,
        observacao: input.observacao,
        itens: itensNomus,
        idFormaPagamento: idForma,
        proposta: dadosProposta,
      });
    } catch (err) {
      await prisma.pdvVenda.update({
        where: { id: venda.id },
        data: { status: 'erro', motivoFiscal: err instanceof Error ? err.message : 'Falha ao criar proposta.' },
      });
      throw err instanceof PdvErro ? err : new PdvErro('Falha ao criar a proposta no Nomus.', 502);
    }
    return prisma.pdvVenda.update({
      where: { id: venda.id },
      data: {
        status: 'orcamento',
        concluidaEm: new Date(),
        idPropostaNomus: idProposta,
        destinoNomus: 'orcamento',
      },
      include: { itens: true, pagamentos: true },
    });
  }

  const adiarPedidoNomus = input.idEmpresa === 5;
  let idPedido: number | null = null;
  if (!adiarPedidoNomus) {
    try {
      idPedido = await criarPedidoNomus({
        config: nomusCfg,
        idCliente: idCliente!,
        observacao: input.observacao,
        total,
        itens: itensNomus,
        idFormaPagamento: idForma,
        idTipoMovimentacao: idTipoMov,
        idCondicaoPagamento: idCondicao,
      });
    } catch (err) {
      await prisma.pdvVenda.update({
        where: { id: venda.id },
        data: { status: 'erro', motivoFiscal: err instanceof Error ? err.message : 'Falha ao criar pedido.' },
      });
      throw err instanceof PdvErro ? err : new PdvErro('Falha ao criar o pedido no Nomus.', 502);
    }
  }

  let aliquotaMedia = 0;
  if (idPedido) {
    try {
      const mapa = await lerTributacaoPedido(idPedido);
      let soma = 0;
      for (const item of venda.itens) {
        const aliq = mapa.get(item.idProduto) ?? 0;
        soma += aliq;
        await prisma.pdvVendaItem.update({ where: { id: item.id }, data: { aliquotaIpi: aliq } });
      }
      aliquotaMedia = venda.itens.length ? soma / venda.itens.length : 0;
    } catch {
      aliquotaMedia = 0;
    }
  }

  // Documento de saída no Nomus (baixa de estoque) é criado somente quando emitir NFC-e/NF-e.
  const idDocumento: number | null = null;

  let fiscal: {
    statusFiscal: string;
    motivoFiscal: string;
    chave: string;
    protocolo: string;
    xmlNota: string;
    qrCode: string;
  } = { statusFiscal: '', motivoFiscal: '', chave: '', protocolo: '', xmlNota: '', qrCode: '' };

  if (input.fiscal === 'nfce' || input.fiscal === 'nfe') {
    try {
      const itensComIpi = await prisma.pdvVendaItem.findMany({ where: { vendaId: venda.id } });
      const rFiscal = await emitirFiscal({
        idEmpresa: input.idEmpresa,
        modelo: input.fiscal === 'nfce' ? '65' : '55',
        clienteNome: input.clienteNome,
        clienteDocumento: input.clienteDocumento,
        clienteContribuinte: input.clienteContribuinte,
        clienteIe: input.clienteIe,
        clienteUf: input.clienteUf,
        itens: itensComIpi.map((item) => ({
          idProduto: item.idProduto,
          codigo: item.codigo,
          descricao: item.descricao,
          quantidade: item.quantidade,
          valorUnitario: item.valorUnitario,
          descontoPercentual: item.descontoPercentual,
          ncm: item.ncm,
          origem: item.origem,
          idUnidadeMedida: item.idUnidadeMedida,
          aliquotaIpi: item.aliquotaIpi,
        })),
        pagamentos: input.pagamentos,
        formas,
      });
      fiscal = {
        statusFiscal: rFiscal.statusFiscal,
        motivoFiscal: rFiscal.motivoFiscal,
        chave: rFiscal.chave,
        protocolo: rFiscal.protocolo,
        xmlNota: rFiscal.xmlNota,
        qrCode: rFiscal.qrCode,
      };
    } catch (err) {
      const motivo = err instanceof Error ? err.message : 'Falha na emissão.';
      await prisma.pdvVenda.update({
        where: { id: venda.id },
        data: {
          status: 'concluida',
          concluidaEm: new Date(),
          idPedidoNomus: idPedido,
          idDocumentoNomus: idDocumento,
          aliquotaIpiMedia: aliquotaMedia,
          statusFiscal: 'rejeitada',
          motivoFiscal: motivo,
        },
      });
      throw new PdvErro(
        `${motivo} Pedido e documento de saída já foram gravados no Nomus${idPedido ? ` (pedido ${idPedido})` : ''}.`,
        err instanceof PdvErro ? err.status : 502,
      );
    }
  }

  if (caixa) {
    await prisma.pdvCaixaMovimento.create({
      data: { caixaId: caixa.id, tipo: 'venda', valor: total, observacao: `Venda ${venda.id}` },
    });
  }

  return prisma.pdvVenda.update({
    where: { id: venda.id },
    data: {
      status: 'concluida',
      concluidaEm: new Date(),
      destinoNomus: 'pedido',
      idPedidoNomus: idPedido,
      idDocumentoNomus: idDocumento,
      aliquotaIpiMedia: aliquotaMedia,
      ...fiscal,
    },
    include: { itens: true, pagamentos: true },
  });
}

export async function transformarOrcamento(input: {
  usuarioId: number;
  idEmpresa: number;
  vendaId: number;
  pagamentos?: PagamentoEntrada[];
  fiscal?: 'nenhuma' | 'nfce' | 'nfe';
  clienteDocumento?: string;
  clienteContribuinte?: boolean;
  clienteIe?: string;
  clienteUf?: string;
}) {
  const config = await prisma.pdvEmpresaConfig.findUnique({ where: { idEmpresa: input.idEmpresa } });
  if (!config) throw new PdvErro('Empresa do PDV sem configuração.', 409);
  const modo = normalizarModoOperacao(config.modoOperacao);
  if (modo !== 'ambos') {
    throw new PdvErro('Só empresas no modo "Orçamento e pedido" transformam orçamento em pedido no PDV.', 409);
  }
  const venda = await prisma.pdvVenda.findFirst({
    where: { id: input.vendaId, idEmpresa: input.idEmpresa, status: 'orcamento' },
    include: { itens: true, pagamentos: true },
  });
  if (!venda?.idPropostaNomus) throw new PdvErro('Orçamento não encontrado ou sem proposta no Nomus.', 404);

  const exigeCaixa = config.exigeAberturaCaixa !== false;
  const caixa = await caixaAberto(input.usuarioId, input.idEmpresa);
  if (exigeCaixa && !caixa) {
    throw new PdvErro('Abra o caixa para transformar o orçamento em pedido.', 409);
  }

  const idCliente = venda.idPessoaCliente || config.idPessoaConsumidor;
  if (!idCliente) throw new PdvErro('Cadastre o cliente consumidor padrão desta empresa.', 409);

  const idVendedorTransform = input.idEmpresa === 5 ? venda.idPessoaVendedor || config.idPessoaVendedor : config.idPessoaVendedor;
  if (input.idEmpresa === 5) {
    if (!idVendedorTransform) throw new PdvErro('Selecione o vendedor da venda.', 409);
    if (!(await vendedorNomusAtivo(idVendedorTransform))) {
      throw new PdvErro('O vendedor selecionado no PDV não está ativo no Nomus.', 409);
    }
  }
  const nomusCfg = configNomusDe({ ...config, idEmpresa: input.idEmpresa, idPessoaVendedor: idVendedorTransform });
  if (!nomusCfg.idTipoPedido) {
    throw new PdvErro('Configure o tipo de pedido desta empresa para transformar o orçamento.', 409);
  }

  const pagamentos =
    input.pagamentos && input.pagamentos.length > 0
      ? input.pagamentos
      : venda.pagamentos.map((p) => ({ idFormaPagamento: p.idFormaPagamento, valor: p.valor }));
  const pago = round2(pagamentos.reduce((s, p) => s + Number(p.valor), 0));
  if (pago + 0.009 < venda.total) throw new PdvErro('O pagamento não cobre o total do orçamento.');
  const troco = round2(Math.max(0, pago - venda.total));
  const fiscal = input.fiscal === 'nfce' || input.fiscal === 'nfe' ? input.fiscal : 'nenhuma';
  if (fiscal !== 'nenhuma') await garantirCertificado(input.idEmpresa, fiscal);

  let itensNomus = await itensPropostaNomus(venda.idPropostaNomus);
  if (!itensNomus.length) {
    itensNomus = venda.itens.map((item) => ({
      idProduto: item.idProduto,
      quantidade: item.quantidade,
      valorUnitario: item.valorUnitario,
      descontoPercentual: item.descontoPercentual,
      idUnidadeMedida: item.idUnidadeMedida,
    }));
  }

  const idForma = pagamentos[0]?.idFormaPagamento || config.idFormaPagamento;
  const adiarPedidoNomus = input.idEmpresa === 5;
  let idPedido: number | null = null;
  if (!adiarPedidoNomus) {
    try {
      idPedido = await criarPedidoNomus({
        config: nomusCfg,
        idCliente,
        observacao: venda.observacao,
        total: venda.total,
        itens: itensNomus,
        idFormaPagamento: idForma,
      });
    } catch (err) {
      throw err instanceof PdvErro ? err : new PdvErro('Falha ao criar o pedido a partir da proposta.', 502);
    }
  }

  let aliquotaMedia = 0;
  if (idPedido) {
    try {
      const mapa = await lerTributacaoPedido(idPedido);
      let soma = 0;
      for (const item of venda.itens) {
        const aliq = mapa.get(item.idProduto) ?? 0;
        soma += aliq;
        await prisma.pdvVendaItem.update({ where: { id: item.id }, data: { aliquotaIpi: aliq } });
      }
      aliquotaMedia = venda.itens.length ? soma / venda.itens.length : 0;
    } catch {
      aliquotaMedia = 0;
    }
  }

  // Documento de saída no Nomus (baixa de estoque) é criado somente quando emitir NFC-e/NF-e.
  const idDocumento: number | null = null;

  const formas = await listarFormas().catch(() => []);
  let fiscalResult = {
    statusFiscal: '',
    motivoFiscal: '',
    chave: '',
    protocolo: '',
    xmlNota: '',
    qrCode: '',
  };
  if (fiscal === 'nfce' || fiscal === 'nfe') {
    try {
      const itensComIpi = await prisma.pdvVendaItem.findMany({ where: { vendaId: venda.id } });
      const rFiscal = await emitirFiscal({
        idEmpresa: input.idEmpresa,
        modelo: fiscal === 'nfce' ? '65' : '55',
        clienteNome: venda.clienteNome,
        clienteDocumento: input.clienteDocumento ?? '',
        clienteContribuinte: Boolean(input.clienteContribuinte),
        clienteIe: input.clienteIe ?? '',
        clienteUf: input.clienteUf ?? '',
        itens: itensComIpi.map((item) => ({
          idProduto: item.idProduto,
          codigo: item.codigo,
          descricao: item.descricao,
          quantidade: item.quantidade,
          valorUnitario: item.valorUnitario,
          descontoPercentual: item.descontoPercentual,
          ncm: item.ncm,
          origem: item.origem,
          idUnidadeMedida: item.idUnidadeMedida,
          aliquotaIpi: item.aliquotaIpi,
        })),
        pagamentos,
        formas,
      });
      fiscalResult = {
        statusFiscal: rFiscal.statusFiscal,
        motivoFiscal: rFiscal.motivoFiscal,
        chave: rFiscal.chave,
        protocolo: rFiscal.protocolo,
        xmlNota: rFiscal.xmlNota,
        qrCode: rFiscal.qrCode,
      };
    } catch (err) {
      const motivo = err instanceof Error ? err.message : 'Falha na emissão.';
      await prisma.pdvVenda.update({
        where: { id: venda.id },
        data: {
          status: 'concluida',
          concluidaEm: new Date(),
          caixaId: caixa?.id ?? null,
          destinoNomus: 'pedido',
          idPedidoNomus: idPedido,
          idDocumentoNomus: idDocumento,
          aliquotaIpiMedia: aliquotaMedia,
          troco,
          fiscalTipo: fiscal,
          statusFiscal: 'rejeitada',
          motivoFiscal: motivo,
        },
      });
      throw new PdvErro(
        `${motivo} Pedido e documento de saída já foram gravados no Nomus (pedido ${idPedido}).`,
        err instanceof PdvErro ? err.status : 502,
      );
    }
  }

  if (pagamentos.length) {
    await prisma.pdvVendaPagamento.deleteMany({ where: { vendaId: venda.id } });
    await prisma.pdvVendaPagamento.createMany({
      data: pagamentos.map((p) => ({
        vendaId: venda.id,
        idFormaPagamento: p.idFormaPagamento,
        nomeForma: formas.find((f) => f.id === p.idFormaPagamento)?.nome ?? '',
        valor: round2(p.valor),
      })),
    });
  }

  if (caixa) {
    await prisma.pdvCaixaMovimento.create({
      data: {
        caixaId: caixa.id,
        tipo: 'venda',
        valor: venda.total,
        observacao: `Transformação orçamento ${venda.id}`,
      },
    });
  }

  return prisma.pdvVenda.update({
    where: { id: venda.id },
    data: {
      status: 'concluida',
      concluidaEm: new Date(),
      caixaId: caixa?.id ?? null,
      destinoNomus: 'pedido',
      idPedidoNomus: idPedido,
      idDocumentoNomus: idDocumento,
      idPessoaVendedor: input.idEmpresa === 5 ? idVendedorTransform : venda.idPessoaVendedor,
      idCondicaoPagamento: venda.idCondicaoPagamento || config.idCondicaoPagamento,
      idTipoMovimentacao: venda.idTipoMovimentacao || config.idTipoMovimentacao,
      aliquotaIpiMedia: aliquotaMedia,
      troco,
      fiscalTipo: fiscal,
      ...fiscalResult,
    },
    include: { itens: true, pagamentos: true },
  });
}

function tPagDeForma(forma?: { nome?: string; extra?: Record<string, unknown> }): string {
  const explicit = String(forma?.extra?.meioPagamentoNfe ?? '').replace(/\D/g, '');
  if (explicit) return explicit.padStart(2, '0').slice(-2);
  const nome = (forma?.nome ?? '').toLowerCase();
  if (nome.includes('pix')) return '17';
  if (nome.includes('créd') || nome.includes('cred')) return '03';
  if (nome.includes('déb') || nome.includes('deb')) return '04';
  if (nome.includes('bolet')) return '15';
  if (nome.includes('cheq')) return '02';
  if (nome.includes('dinheir') || nome.includes('espéc') || nome.includes('espec')) return '01';
  if (nome.includes('cart')) return '03';
  return '99';
}

type VendaComItens = Awaited<ReturnType<typeof prisma.pdvVenda.findFirst>> & {
  itens: Array<{
    id: number;
    idProduto: number;
    codigo: string;
    descricao: string;
    quantidade: number;
    valorUnitario: number;
    descontoPercentual: number;
    ncm: string;
    origem: string;
    idUnidadeMedida: number | null;
    aliquotaIpi: number;
  }>;
  pagamentos: Array<{ idFormaPagamento: number; valor: number }>;
};

async function gravarPedidoNomusDaVenda(input: {
  idEmpresa: number;
  venda: NonNullable<VendaComItens>;
  config: {
    idEmpresa: number;
    idTabelaPreco: number | null;
    idTipoMovimentacao: number | null;
    idTipoPedido: number | null;
    idSetorSaida: number | null;
    idCondicaoPagamento: number | null;
    idFormaPagamento: number | null;
    idContaBancaria: number | null;
    idPessoaVendedor: number | null;
    idPessoaConsumidor: number | null;
  };
  idVendedor: number | null;
}) {
  if (input.venda.idPedidoNomus) return input.venda;
  const idCliente = input.venda.idPessoaCliente || input.config.idPessoaConsumidor;
  if (!idCliente) throw new PdvErro('Cadastre o cliente consumidor padrão desta empresa.', 409);
  const nomusCfg = configNomusDe({ ...input.config, idPessoaVendedor: input.idVendedor });
  const idForma = input.venda.pagamentos[0]?.idFormaPagamento ?? input.config.idFormaPagamento;
  const idPedido = await criarPedidoNomus({
    config: nomusCfg,
    idCliente,
    observacao: input.venda.observacao,
    total: input.venda.total,
    itens: input.venda.itens.map((item) => ({
      idProduto: item.idProduto,
      quantidade: item.quantidade,
      valorUnitario: item.valorUnitario,
      descontoPercentual: item.descontoPercentual,
      idUnidadeMedida: item.idUnidadeMedida,
    })),
    idFormaPagamento: idForma,
    idTipoMovimentacao: input.venda.idTipoMovimentacao || input.config.idTipoMovimentacao,
    idCondicaoPagamento: input.venda.idCondicaoPagamento || input.config.idCondicaoPagamento,
  });
  if (input.idEmpresa === 5 && idPedido && input.idVendedor) {
    await garantirVendedorPedidoEmpresa5(idPedido, input.idVendedor);
  }
  try {
    const mapa = await lerTributacaoPedido(idPedido);
    for (const item of input.venda.itens) {
      await prisma.pdvVendaItem.update({
        where: { id: item.id },
        data: { aliquotaIpi: mapa.get(item.idProduto) ?? 0 },
      });
    }
  } catch {
    // tributação do pedido é complementar; a nota já foi montada com o que havia na venda
  }
  return prisma.pdvVenda.update({
    where: { id: input.venda.id },
    data: { idPedidoNomus: idPedido },
    include: { itens: true, pagamentos: true },
  });
}

/** Cupom não fiscal: grava o pedido no Nomus só quando a venda segue sem NFC-e/NF-e. */
export async function confirmarCupomNaoFiscalPdv(input: { idEmpresa: number; vendaId: number }) {
  const config = await prisma.pdvEmpresaConfig.findUnique({ where: { idEmpresa: input.idEmpresa } });
  if (!config) throw new PdvErro('Empresa do PDV sem configuração.', 409);
  const venda = await prisma.pdvVenda.findFirst({
    where: { id: input.vendaId, idEmpresa: input.idEmpresa },
    include: { itens: true, pagamentos: true },
  });
  if (!venda) throw new PdvErro('Venda não encontrada.', 404);
  if (venda.status !== 'concluida' || venda.destinoNomus !== 'pedido') {
    throw new PdvErro('Só é possível confirmar cupom de venda já concluída.', 409);
  }
  if (venda.statusFiscal === 'autorizada' && venda.chave) {
    throw new PdvErro('Esta venda já tem nota autorizada. Conclua o documento de saída em vez do cupom não fiscal.', 409);
  }
  if (venda.idPedidoNomus) return venda;
  const idVendedor =
    input.idEmpresa === 5
      ? venda.idPessoaVendedor || config.idPessoaVendedor
      : config.idPessoaVendedor;
  if (input.idEmpresa === 5) {
    if (!idVendedor) throw new PdvErro('Selecione o vendedor no PDV antes de gravar o pedido.', 409);
    if (!(await vendedorNomusAtivo(idVendedor))) {
      throw new PdvErro('O vendedor selecionado no PDV não está ativo no Nomus.', 409);
    }
  }
  try {
    return await gravarPedidoNomusDaVenda({
      idEmpresa: input.idEmpresa,
      venda,
      config,
      idVendedor,
    });
  } catch (err) {
    throw err instanceof PdvErro ? err : new PdvErro('Falha ao criar o pedido no Nomus.', 502);
  }
}

/** Emite NFC-e/NF-e e só então grava pedido e documento de saída no Nomus. */
export async function emitirFiscalVendaPdv(input: {
  idEmpresa: number;
  vendaId: number;
  fiscal: 'nfce' | 'nfe';
  clienteDocumento?: string;
  clienteContribuinte?: boolean;
  clienteIe?: string;
  clienteUf?: string;
}) {
  const config = await prisma.pdvEmpresaConfig.findUnique({ where: { idEmpresa: input.idEmpresa } });
  if (!config) throw new PdvErro('Empresa do PDV sem configuração.', 409);
  const tipoPermitido = normalizarTipoEmissaoFiscal(config.tipoEmissaoFiscal);
  if (!emissaoFiscalPermitida(tipoPermitido, input.fiscal)) {
    throw new PdvErro(
      `Esta empresa está configurada para emitir apenas ${tipoPermitido === 'nfce' ? 'NFC-e' : 'NF-e'}.`,
      409,
    );
  }

  let venda = await prisma.pdvVenda.findFirst({
    where: { id: input.vendaId, idEmpresa: input.idEmpresa },
    include: { itens: true, pagamentos: true },
  });
  if (!venda) throw new PdvErro('Venda não encontrada.', 404);
  if (venda.status !== 'concluida' || venda.destinoNomus !== 'pedido') {
    throw new PdvErro('Só é possível emitir nota de venda já concluída.', 409);
  }
  if (input.idEmpresa !== 5 && !venda.idPedidoNomus) {
    throw new PdvErro('Esta venda ainda não tem pedido no Nomus.', 409);
  }
  if (venda.statusFiscal === 'autorizada' && venda.chave && venda.idDocumentoNomus) {
    throw new PdvErro('Esta venda já tem nota autorizada e documento de saída no Nomus.', 409);
  }

  const idVendedor =
    input.idEmpresa === 5
      ? venda.idPessoaVendedor || (venda.idPedidoNomus ? await lerVendedorPedidoNomus(venda.idPedidoNomus) : null) || config.idPessoaVendedor
      : config.idPessoaVendedor;
  if (input.idEmpresa === 5) {
    if (!idVendedor) throw new PdvErro('Selecione o vendedor no PDV antes de emitir a nota.', 409);
    if (!(await vendedorNomusAtivo(idVendedor))) {
      throw new PdvErro('O vendedor selecionado no PDV não está ativo no Nomus.', 409);
    }
    if (venda.idPedidoNomus) await garantirVendedorPedidoEmpresa5(venda.idPedidoNomus, idVendedor);
    if (!venda.idPessoaVendedor) {
      await prisma.pdvVenda.update({ where: { id: venda.id }, data: { idPessoaVendedor: idVendedor } });
    }
    const idFormaPre = venda.pagamentos[0]?.idFormaPagamento ?? config.idFormaPagamento;
    await condicaoDocumentoEmpresa5(venda.idCondicaoPagamento || config.idCondicaoPagamento, idFormaPre);
  }
  const nomusCfg = configNomusDe({ ...config, idPessoaVendedor: idVendedor });
  const idCliente = venda.idPessoaCliente || config.idPessoaConsumidor;
  const idForma = venda.pagamentos[0]?.idFormaPagamento ?? config.idFormaPagamento;
  const itensNomus = venda.itens.map((item) => ({
    idProduto: item.idProduto,
    quantidade: item.quantidade,
    valorUnitario: item.valorUnitario,
    descontoPercentual: item.descontoPercentual,
    idUnidadeMedida: item.idUnidadeMedida,
  }));

  let vendaComNota = venda;
  let numeroNotaEmitida: number | null = null;
  let serieNotaEmitida: number | null = null;
  const modelo = input.fiscal === 'nfce' ? '65' : '55';

  if (!(venda.statusFiscal === 'autorizada' && venda.chave)) {
    await garantirCertificado(input.idEmpresa, input.fiscal);
    const formas = await listarFormas().catch(() => []);
    try {
      const fiscalResult = await emitirFiscal({
        idEmpresa: input.idEmpresa,
        modelo,
        clienteNome: venda.clienteNome,
        clienteDocumento: String(input.clienteDocumento ?? ''),
        clienteContribuinte: Boolean(input.clienteContribuinte),
        clienteIe: String(input.clienteIe ?? ''),
        clienteUf: String(input.clienteUf ?? ''),
        itens: venda.itens.map((item) => ({
          idProduto: item.idProduto,
          codigo: item.codigo,
          descricao: item.descricao,
          quantidade: item.quantidade,
          valorUnitario: item.valorUnitario,
          descontoPercentual: item.descontoPercentual,
          ncm: item.ncm,
          origem: item.origem,
          idUnidadeMedida: item.idUnidadeMedida,
          aliquotaIpi: item.aliquotaIpi,
        })),
        pagamentos: venda.pagamentos.map((p) => ({
          idFormaPagamento: p.idFormaPagamento,
          valor: p.valor,
        })),
        formas,
      });
      numeroNotaEmitida = fiscalResult.numero;
      serieNotaEmitida = fiscalResult.serie;
      vendaComNota = await prisma.pdvVenda.update({
        where: { id: venda.id },
        data: {
          fiscalTipo: input.fiscal,
          statusFiscal: fiscalResult.statusFiscal,
          motivoFiscal: fiscalResult.motivoFiscal,
          chave: fiscalResult.chave,
          protocolo: fiscalResult.protocolo,
          xmlNota: fiscalResult.xmlNota,
          qrCode: fiscalResult.qrCode,
        },
        include: { itens: true, pagamentos: true },
      });
    } catch (err) {
      const motivo = err instanceof Error ? err.message : 'Falha na emissão.';
      await prisma.pdvVenda.update({
        where: { id: venda.id },
        data: {
          fiscalTipo: input.fiscal,
          statusFiscal: 'rejeitada',
          motivoFiscal: motivo,
        },
      });
      throw err instanceof PdvErro ? err : new PdvErro(motivo, 502);
    }
  }

  if (!vendaComNota.idPedidoNomus) {
    try {
      vendaComNota = await gravarPedidoNomusDaVenda({
        idEmpresa: input.idEmpresa,
        venda: vendaComNota,
        config,
        idVendedor,
      });
    } catch (err) {
      throw new PdvErro(
        `Nota autorizada na SEFAZ (chave ${vendaComNota.chave}), mas falhou ao gravar o pedido no Nomus: ${err instanceof Error ? err.message : 'erro desconhecido'}. Clique novamente em emitir para concluir apenas o vínculo no Nomus.`,
        502,
      );
    }
  } else if (input.idEmpresa === 5 && idVendedor && vendaComNota.idPedidoNomus) {
    await garantirVendedorPedidoEmpresa5(vendaComNota.idPedidoNomus, idVendedor);
  }

  // Nota autorizada na SEFAZ → cria Documento de Saída no Nomus vinculado ao Pedido para baixar estoque.
  if (!vendaComNota.idDocumentoNomus && idCliente) {
    try {
      if (!vendaComNota.idPedidoNomus) {
        throw new PdvErro('A nota foi autorizada, mas o pedido no Nomus ainda não foi gravado.', 502);
      }
      const rotuloNota = input.fiscal === 'nfce' ? 'NFC-e' : 'NF-e';
      const obsDoc = [
        vendaComNota.observacao?.trim(),
        `${rotuloNota} chave ${vendaComNota.chave}`,
      ]
        .filter(Boolean)
        .join(' | ');
      const idDocumento = await criarDocumentoSaidaNomus({
        config: nomusCfg,
        idCliente,
        observacao: obsDoc,
        numero: numeroNotaEmitida ? String(numeroNotaEmitida) : `PDV-${venda.id}`,
        itens: itensNomus,
        idFormaPagamento: idForma,
        idPedido: vendaComNota.idPedidoNomus,
        numeroNFe: numeroNotaEmitida,
        serieNFe: serieNotaEmitida,
        modeloDocumentoFiscal: modelo,
        xmlNota: vendaComNota.xmlNota,
        chave: vendaComNota.chave,
        protocolo: vendaComNota.protocolo,
        idPessoaVendedor: idVendedor,
        idCondicaoPagamento: vendaComNota.idCondicaoPagamento || config.idCondicaoPagamento,
      });
      vendaComNota = await prisma.pdvVenda.update({
        where: { id: venda.id },
        data: { idDocumentoNomus: idDocumento },
        include: { itens: true, pagamentos: true },
      });
    } catch (err) {
      throw new PdvErro(
        `Nota autorizada na SEFAZ (chave ${vendaComNota.chave}), mas falhou ao gravar o documento de saída no Nomus: ${err instanceof Error ? err.message : 'erro desconhecido'}. Clique novamente em emitir para concluir apenas o vínculo no Nomus.`,
        502,
      );
    }
  }

  return vendaComNota;
}

async function garantirCertificado(idEmpresa: number, fiscal: 'nfce' | 'nfe') {
  const cert = await prisma.pdvCertificado.findUnique({ where: { idEmpresa } });
  if (!cert?.pfxCipher || !cert.senhaCipher) {
    throw new PdvErro('Cadastre o certificado digital desta empresa antes de emitir.', 409);
  }
  try {
    const aberto = abrirPfx(decifrar(cert.pfxCipher), decifrarTexto(cert.senhaCipher));
    if (aberto.validoAte.getTime() < Date.now()) throw new PdvErro('Certificado vencido.', 409);
  } catch (err) {
    if (err instanceof PdvErro) throw err;
    throw new PdvErro(err instanceof Error ? err.message : 'Certificado inválido.', 409);
  }
  if (fiscal === 'nfce' && !cert.cscCipher) {
    throw new PdvErro('Informe o CSC desta empresa para emitir NFC-e.', 409);
  }
}

async function emitirFiscal(input: {
  idEmpresa: number;
  modelo: '55' | '65';
  clienteNome: string;
  clienteDocumento: string;
  clienteContribuinte: boolean;
  clienteIe: string;
  clienteUf: string;
  itens: ItemEntrada[];
  pagamentos: PagamentoEntrada[];
  formas: { id: number; nome: string; extra?: Record<string, unknown> }[];
}) {
  const cert = await prisma.pdvCertificado.findUnique({ where: { idEmpresa: input.idEmpresa } });
  if (!cert?.pfxCipher || !cert.senhaCipher) {
    throw new PdvErro('Cadastre o certificado digital desta empresa antes de emitir.', 409);
  }
  const config = await prisma.pdvEmpresaConfig.findUnique({ where: { idEmpresa: input.idEmpresa } });
  let aberto: CertificadoAberto;
  try {
    aberto = abrirPfx(decifrar(cert.pfxCipher), decifrarTexto(cert.senhaCipher));
  } catch (err) {
    throw new PdvErro(err instanceof Error ? err.message : 'Certificado inválido.', 409);
  }
  if (aberto.validoAte.getTime() < Date.now()) throw new PdvErro('Certificado vencido.', 409);

  const [emitSql, empresaRest] = await Promise.all([
    lerEmitenteNomusSql(input.idEmpresa),
    nomusRest<Record<string, unknown>>(`/empresas/${input.idEmpresa}`, { cacheMs: 60_000 }).catch(
      () => ({}) as Record<string, unknown>,
    ),
  ]);
  const txt = (chave: string) => String(empresaRest[chave] ?? '');
  const emitente: EmitenteNota = {
    cnpj: aberto.cnpj,
    nome: emitSql?.nome || txt('nome') || config?.nomeEmpresa || 'EMITENTE',
    fantasia: emitSql?.fantasia || txt('nomeFantasia'),
    ie: emitSql?.ie || txt('inscricaoEstadual'),
    crt: config?.crt || emitSql?.crt || txt('crt') || '1',
    logradouro: emitSql?.logradouro || txt('endereco'),
    numero: emitSql?.numero || txt('numero'),
    bairro: emitSql?.bairro || txt('bairro'),
    municipio: emitSql?.municipio || txt('municipio'),
    cMun: emitSql?.cMun || '',
    uf: config?.uf || emitSql?.uf || txt('uf') || 'PI',
    cep: emitSql?.cep || txt('cep'),
  };
  const ambiente = cert.ambiente === 'producao' ? 'producao' : 'homologacao';
  const numero = input.modelo === '65' ? cert.proximoNfce : cert.proximoNfe;
  const serie = input.modelo === '65' ? cert.serieNfce : cert.serieNfe;
  const csc = cert.cscCipher ? decifrarTexto(cert.cscCipher) : '';
  if (input.modelo === '65' && !csc) {
    throw new PdvErro('Informe o CSC desta empresa para emitir NFC-e.', 409);
  }
  if (input.modelo === '55' && !input.clienteDocumento) {
    throw new PdvErro('A NF-e precisa de um cliente identificado (CPF ou CNPJ).', 409);
  }

  const resultado = await emitirNota({
    modelo: input.modelo,
    ambiente,
    serie,
    numero,
    emitente,
    destinatario: input.clienteDocumento
      ? {
          documento: input.clienteDocumento,
          nome: input.clienteNome || 'CONSUMIDOR',
          ie: input.clienteIe,
          uf: input.clienteUf || emitente.uf,
          contribuinte: input.clienteContribuinte,
        }
      : null,
    itens: input.itens.map((item) => ({
      codigo: item.codigo,
      descricao: item.descricao,
      ncm: item.ncm,
      origem: item.origem,
      unidade: 'UN',
      quantidade: item.quantidade,
      valorUnitario: item.valorUnitario,
      desconto: item.quantidade * item.valorUnitario * (item.descontoPercentual / 100),
      aliquotaIpi: item.aliquotaIpi ?? 0,
    })),
    pagamentos: input.pagamentos.map((p) => ({
      tPag: tPagDeForma(input.formas.find((f) => f.id === p.idFormaPagamento)),
      valor: p.valor,
    })),
    certificado: aberto,
    cscId: cert.cscId || '1',
    csc,
  });

  if (!resultado.autorizado) {
    throw new PdvErro(`SEFAZ não autorizou a nota: ${resultado.motivo}`, 422);
  }

  await prisma.pdvCertificado.update({
    where: { idEmpresa: input.idEmpresa },
    data: input.modelo === '65' ? { proximoNfce: numero + 1 } : { proximoNfe: numero + 1 },
  });

  return {
    numero,
    serie,
    statusFiscal: 'autorizada',
    motivoFiscal: resultado.motivo,
    chave: resultado.chave,
    protocolo: resultado.protocolo,
    xmlNota: resultado.xml,
    qrCode: resultado.qrDataUrl,
  };
}
