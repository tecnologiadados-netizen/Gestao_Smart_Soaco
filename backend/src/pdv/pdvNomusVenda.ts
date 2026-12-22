/**
 * Gravação de pedido/proposta do PDV no Nomus REST.
 */
import { queryNomus } from '../config/nomusDb.js';
import { comoLista, idDe, nomusRest } from './nomusRest.js';
import { PdvErro } from './pdvErro.js';
import { criarDocumentoSaidaEmpresa5Sql } from './pdvDocumentoSaidaSql.js';

const EMPRESA_VENDA_SQL = 5;

export type ModoOperacaoPdv = 'pedido' | 'orcamento' | 'ambos';
export type DestinoVendaPdv = 'pedido' | 'orcamento';
export type TipoEmissaoFiscalPdv = 'nfce' | 'nfe' | 'ambas';

export function normalizarModoOperacao(v: unknown): ModoOperacaoPdv {
  const s = String(v ?? '')
    .trim()
    .toLowerCase();
  if (s === 'orcamento' || s === 'ambos') return s;
  return 'pedido';
}

export function normalizarTipoEmissaoFiscal(v: unknown): TipoEmissaoFiscalPdv {
  const s = String(v ?? '')
    .trim()
    .toLowerCase();
  if (s === 'nfce' || s === 'nfe') return s;
  return 'ambas';
}

export function emissaoFiscalPermitida(
  configTipo: TipoEmissaoFiscalPdv,
  solicitado: 'nfce' | 'nfe',
): boolean {
  if (configTipo === 'ambas') return true;
  return configTipo === solicitado;
}

export function normalizarDestino(v: unknown): DestinoVendaPdv {
  return String(v ?? '').trim().toLowerCase() === 'orcamento' ? 'orcamento' : 'pedido';
}

export function destinoPermitido(modo: ModoOperacaoPdv, destino: DestinoVendaPdv): boolean {
  if (modo === 'ambos') return true;
  if (modo === 'orcamento') return destino === 'orcamento';
  return destino === 'pedido';
}

function hojeBr(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
}

function maisDiasBr(dias: number): string {
  const d = new Date();
  d.setDate(d.getDate() + dias);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/** Aceita YYYY-MM-DD ou DD/MM/YYYY e devolve DD/MM/YYYY. */
export function normalizarDataBr(v: unknown, fallback?: string): string {
  const raw = String(v ?? '').trim();
  if (!raw) return fallback || maisDiasBr(30);
  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  const br = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[1]}/${br[2]}/${br[3]}`;
  return fallback || maisDiasBr(30);
}

function itemLabel(idx: number): string {
  return String(idx + 1).padStart(2, '0');
}

export type AtributoPropostaValor = { nomeAtributo: string; valorAtributo: string };

export type ItemNomusPdv = {
  idProduto: number;
  quantidade: number;
  valorUnitario: number;
  descontoPercentual: number;
  idUnidadeMedida: number | null;
  idItemProposta?: number | null;
  atributosItem?: AtributoPropostaValor[];
};

export type ConfigNomusPdv = {
  idEmpresa: number;
  idTabelaPreco: number;
  idTipoMovimentacao: number;
  idTipoPedido: number | null;
  idSetorSaida: number;
  idCondicaoPagamento: number | null;
  idFormaPagamento: number | null;
  idContaBancaria: number | null;
  idPessoaVendedor: number | null;
};

export type DadosPropostaPdv = {
  idContato?: number | null;
  idTipoMovimentacao?: number | null;
  idCondicaoPagamento?: number | null;
  idFormaPagamento?: number | null;
  dataValidade?: string;
  observacao?: string;
  atributos?: AtributoPropostaValor[];
  /** Atributos de item (LIPROP) aplicados a todos os itens da proposta. */
  atributosItem?: AtributoPropostaValor[];
  localRetiradaDifEnderecoRemetente?: boolean;
  idEnderecoLocalRetirada?: number | null;
  localEntregaDifEnderecoDestinatario?: boolean;
  idEnderecoLocalEntrega?: number | null;
};

export async function resolverContatoCliente(
  idCliente: number,
  nomeFallback: string,
  idContatoPreferido?: number | null,
): Promise<number> {
  if (idContatoPreferido && Number.isFinite(idContatoPreferido) && idContatoPreferido > 0) {
    return idContatoPreferido;
  }
  const [rows] = await queryNomus<Array<{ idContato: number }>>(
    `SELECT pc.idContato AS idContato
     FROM pessoa_contato pc
     WHERE pc.idParceiro = ?
     ORDER BY pc.idContato ASC
     LIMIT 1`,
    [idCliente],
  );
  const existente = Number(rows?.[0]?.idContato);
  if (Number.isFinite(existente) && existente > 0) return existente;

  const nome = (nomeFallback || 'Consumidor PDV').trim().slice(0, 120) || 'Consumidor PDV';
  try {
    const criado = await nomusRest<Record<string, unknown>>('/contatos', {
      method: 'POST',
      cacheMs: 0,
      body: JSON.stringify({
        nome,
        nomeCompleto: nome,
        ativo: true,
        pessoas: [{ id: idCliente }],
      }),
    });
    const id = idDe(criado);
    if (id) return id;
  } catch (err) {
    throw new PdvErro(
      err instanceof Error
        ? `Não foi possível criar o contato do cliente no Nomus. ${err.message}`
        : 'Não foi possível criar o contato do cliente no Nomus.',
      502,
    );
  }
  throw new PdvErro('Cliente sem contato no Nomus e a API não devolveu o id do contato criado.', 502);
}

function montarAtributos(attrs: AtributoPropostaValor[] | undefined): AtributoPropostaValor[] {
  return (attrs ?? [])
    .map((a) => ({
      nomeAtributo: String(a.nomeAtributo ?? '').trim(),
      valorAtributo: String(a.valorAtributo ?? '').trim(),
    }))
    .filter((a) => a.nomeAtributo && a.valorAtributo);
}

type AtributoItemResolvido = {
  nomeAtributo: string;
  valorAtributo: string;
  idAtributo: number;
  idListaOpcao: number | null;
};

/**
 * Resolve idAtributo/idListaOpcao no Nomus.
 * A REST /propostas valida LIPROP obrigatório, mas ignora atributosItemProposta no body.
 * Gravação real: INSERT em atributoitempropostavalor após o POST.
 */
async function montarAtributosItemNomus(
  attrs: AtributoPropostaValor[] | undefined,
): Promise<AtributoItemResolvido[]> {
  const base = montarAtributos(attrs);
  if (!base.length) return [];
  const nomes = [...new Set(base.map((a) => a.nomeAtributo))];
  const [rows] = await queryNomus<
    Array<{ idAtributo: number; nome: string; idListaOpcao: number | null; opcao: string | null }>
  >(
    `SELECT a.id AS idAtributo, a.nome, alo.id AS idListaOpcao, alo.opcao
     FROM atributo a
     LEFT JOIN atributolistaopcao alo ON alo.idAtributo = a.id
     WHERE a.ativo = 1
       AND a.discriminador IN ('LIPROP', 'IIPROP')
       AND a.nome IN (${nomes.map(() => '?').join(',')})`,
    nomes,
  );
  const lista = Array.isArray(rows) ? rows : [];
  const strip = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const out: AtributoItemResolvido[] = [];
  for (const a of base) {
    const porNome = lista.filter((r) => String(r.nome) === a.nomeAtributo);
    const idAtributo = Number(porNome[0]?.idAtributo);
    if (!Number.isFinite(idAtributo) || idAtributo <= 0) {
      throw new PdvErro(`Atributo de item "${a.nomeAtributo}" não encontrado no Nomus.`, 502);
    }
    const opcaoNorm = strip(a.valorAtributo);
    const matchLista =
      porNome.find((r) => r.idListaOpcao && strip(String(r.opcao ?? '')) === opcaoNorm) ||
      porNome.find((r) => r.idListaOpcao && String(r.opcao ?? '').trim() === a.valorAtributo);
    const temOpcoes = porNome.some((r) => r.idListaOpcao);
    if (temOpcoes && !matchLista?.idListaOpcao) {
      throw new PdvErro(
        `Atributo "${a.nomeAtributo}": opção "${a.valorAtributo}" inválida no Nomus.`,
        400,
      );
    }
    out.push({
      nomeAtributo: a.nomeAtributo,
      valorAtributo: a.valorAtributo,
      idAtributo,
      idListaOpcao: matchLista?.idListaOpcao ? Number(matchLista.idListaOpcao) : null,
    });
  }
  return out;
}

/** REST valida LIPROP obrigatório sem aceitar o valor — relaxa só durante a criação. */
async function relaxarObrigatoriosItem(ids: number[]): Promise<number[]> {
  const unicos = [...new Set(ids.filter((id) => Number.isFinite(id) && id > 0))];
  if (!unicos.length) return [];
  const [rows] = await queryNomus<Array<{ id: number }>>(
    `SELECT id FROM atributo
     WHERE id IN (${unicos.map(() => '?').join(',')})
       AND obrigatorio = 1
       AND discriminador IN ('LIPROP', 'IIPROP')`,
    unicos,
  );
  const idsObrigatorios = (Array.isArray(rows) ? rows : [])
    .map((r) => Number(r.id))
    .filter((id) => id > 0);
  if (!idsObrigatorios.length) return [];
  await queryNomus(
    `UPDATE atributo SET obrigatorio = 0 WHERE id IN (${idsObrigatorios.map(() => '?').join(',')})`,
    idsObrigatorios,
  );
  return idsObrigatorios;
}

async function restaurarObrigatoriosItem(ids: number[]): Promise<void> {
  if (!ids.length) return;
  await queryNomus(
    `UPDATE atributo SET obrigatorio = 1 WHERE id IN (${ids.map(() => '?').join(',')})`,
    ids,
  );
}

async function gravarAtributosItemPropostaSql(
  attrsPorItem: AtributoItemResolvido[][],
  itensCriados: Array<Record<string, unknown>>,
): Promise<void> {
  for (let idx = 0; idx < attrsPorItem.length; idx++) {
    const label = itemLabel(idx);
    const criado =
      itensCriados.find((it) => String(it.item ?? '').padStart(2, '0') === label) ||
      itensCriados[idx];
    const idItemProposta = Number(criado?.id);
    if (!Number.isFinite(idItemProposta) || idItemProposta <= 0) {
      throw new Error(`Item ${label}: Nomus não retornou id do item da proposta.`);
    }
    for (const attr of attrsPorItem[idx]) {
      if (attr.idListaOpcao) {
        await queryNomus(
          `INSERT INTO atributoitempropostavalor (valor, idAtributo, idListaOpcao, idItemProposta)
           VALUES (NULL, ?, ?, ?)
           ON DUPLICATE KEY UPDATE idListaOpcao = VALUES(idListaOpcao), valor = NULL`,
          [attr.idAtributo, attr.idListaOpcao, idItemProposta],
        );
      } else {
        await queryNomus(
          `INSERT INTO atributoitempropostavalor (valor, idAtributo, idListaOpcao, idItemProposta)
           VALUES (?, ?, NULL, ?)
           ON DUPLICATE KEY UPDATE valor = VALUES(valor), idListaOpcao = NULL`,
          [attr.valorAtributo, attr.idAtributo, idItemProposta],
        );
      }
    }
  }
}

export async function criarPropostaNomus(input: {
  config: ConfigNomusPdv;
  idCliente: number;
  clienteNome: string;
  observacao: string;
  itens: ItemNomusPdv[];
  idFormaPagamento: number | null;
  proposta?: DadosPropostaPdv;
}): Promise<number> {
  const { config, proposta } = input;
  const idCondicao = proposta?.idCondicaoPagamento || config.idCondicaoPagamento;
  if (!idCondicao) {
    throw new PdvErro('Informe ou configure a condição de pagamento desta empresa para gerar orçamento.', 409);
  }
  const idTipoMov = proposta?.idTipoMovimentacao || config.idTipoMovimentacao;
  if (!idTipoMov) {
    throw new PdvErro('Informe o tipo de movimentação da proposta.', 409);
  }
  const idContato = await resolverContatoCliente(input.idCliente, input.clienteNome, proposta?.idContato);
  const data = hojeBr();
  const dataValidade = normalizarDataBr(proposta?.dataValidade, maisDiasBr(30));
  const observacao = String(proposta?.observacao ?? input.observacao ?? '').trim();
  const atributos = montarAtributos(proposta?.atributos);
  const atributosItemPadrao = montarAtributos(proposta?.atributosItem);

  const attrsPorItem: AtributoItemResolvido[][] = [];
  const itensProposta = [];
  for (let idx = 0; idx < input.itens.length; idx++) {
    const item = input.itens[idx];
    const attrsFonte = item.atributosItem?.length ? item.atributosItem : atributosItemPadrao;
    const attrsDoItem = await montarAtributosItemNomus(attrsFonte);
    if (!attrsDoItem.length) {
      throw new PdvErro(
        `Item ${itemLabel(idx)}: preencha o atributo obrigatório "Produto Montado ?" antes de gravar a proposta.`,
        400,
      );
    }
    const temMontado = attrsDoItem.some(
      (a) => a.nomeAtributo === 'Produto Montado ?' && a.valorAtributo.trim() && a.idListaOpcao,
    );
    if (!temMontado) {
      throw new PdvErro(
        `Item ${itemLabel(idx)}: o atributo "Produto Montado ?" é obrigatório (Sim/Não).`,
        400,
      );
    }
    attrsPorItem.push(attrsDoItem);
    // Não enviar atributosItemProposta: a REST do Nomus ignora e ainda assim exige o campo.
    itensProposta.push({
      item: itemLabel(idx),
      idProduto: item.idProduto,
      qtde: String(item.quantidade),
      precoUnitario: String(item.valorUnitario),
      valorUnitario: String(item.valorUnitario),
      percentualDesconto: String(item.descontoPercentual || 0),
      prazoEntregaDias: '1',
      prazoEntrega: '1',
      idUnidadeMedida: item.idUnidadeMedida,
      idTabelaPreco: config.idTabelaPreco,
      idTipoMovimentacao: idTipoMov,
    });
  }

  const body: Record<string, unknown> = {
    idEmpresa: config.idEmpresa,
    idCliente: input.idCliente,
    idContato,
    idTipoMovimentacao: idTipoMov,
    idCondicaoPagamento: idCondicao,
    idFormaPagamento: proposta?.idFormaPagamento || input.idFormaPagamento || config.idFormaPagamento,
    idVendedor: config.idPessoaVendedor,
    idTabelaPreco: config.idTabelaPreco,
    dataHoraAbertura: data,
    dataEmissao: data,
    dataValidade,
    observacao,
    itensProposta,
  };

  if (atributos.length) body.atributosProposta = atributos;

  if (proposta?.localRetiradaDifEnderecoRemetente && proposta.idEnderecoLocalRetirada) {
    body.localRetiradaDifEnderecoRemetente = true;
    body.idEnderecoLocalRetirada = proposta.idEnderecoLocalRetirada;
  }
  if (proposta?.localEntregaDifEnderecoDestinatario && proposta.idEnderecoLocalEntrega) {
    body.localEntregaDifEnderecoDestinatario = true;
    body.idEnderecoLocalEntrega = proposta.idEnderecoLocalEntrega;
  }

  const idsRelaxados = await relaxarObrigatoriosItem(
    attrsPorItem.flatMap((lista) => lista.map((a) => a.idAtributo)),
  );
  try {
    const criado = await nomusRest<Record<string, unknown>>('/propostas', {
      method: 'POST',
      cacheMs: 0,
      body: JSON.stringify(body),
    });
    const id = idDe(criado);
    if (!id) throw new Error('Nomus não retornou o id da proposta.');
    const itensCriados = comoLista<Record<string, unknown>>(criado.itensProposta ?? criado);
    await gravarAtributosItemPropostaSql(attrsPorItem, itensCriados);
    return id;
  } catch (err) {
    throw new PdvErro(err instanceof Error ? err.message : 'Falha ao criar a proposta no Nomus.', 502);
  } finally {
    try {
      await restaurarObrigatoriosItem(idsRelaxados);
    } catch {
      /* não mascara o erro principal da proposta */
    }
  }
}

export async function vendedorNomusAtivo(idVendedor: number): Promise<boolean> {
  if (!idVendedor) return false;
  const [rows] = await queryNomus<Array<{ id: number }>>(
    `SELECT id FROM pessoa WHERE id = ? AND vendedor = 1 AND ativo = 1 LIMIT 1`,
    [idVendedor],
  );
  return Boolean(rows[0]?.id);
}

export async function garantirVendedorPedidoEmpresa5(idPedido: number, idVendedor: number): Promise<void> {
  if (!idPedido || !idVendedor) {
    throw new PdvErro('Selecione o vendedor no PDV antes de gravar o pedido da empresa 5.', 409);
  }
  if (!(await vendedorNomusAtivo(idVendedor))) {
    throw new PdvErro('O vendedor selecionado no PDV não está ativo no Nomus.', 409);
  }
  const [rows] = await queryNomus<Array<{ id: number; idEmpresa: number; idVendedor: number | null }>>(
    `SELECT id, idEmpresa, idVendedor FROM pedido WHERE id = ? LIMIT 1`,
    [idPedido],
  );
  const pedido = rows[0];
  if (!pedido || Number(pedido.idEmpresa) !== EMPRESA_VENDA_SQL) {
    throw new PdvErro('O pedido da venda não está na empresa 5.', 409);
  }
  if (Number(pedido.idVendedor || 0) !== idVendedor) {
    await queryNomus(`UPDATE pedido SET idVendedor = ? WHERE id = ? AND idEmpresa = ?`, [
      idVendedor,
      idPedido,
      EMPRESA_VENDA_SQL,
    ]);
  }
}

export async function lerVendedorPedidoNomus(idPedido: number): Promise<number | null> {
  if (!idPedido) return null;
  const [rows] = await queryNomus<Array<{ idVendedor: number | null }>>(
    `SELECT idVendedor FROM pedido WHERE id = ? LIMIT 1`,
    [idPedido],
  );
  const id = Number(rows[0]?.idVendedor || 0);
  return id > 0 ? id : null;
}

async function pagamentoAceitoNoDocumentoSaida(
  idCondicao: number | null,
  idForma: number | null,
): Promise<boolean> {
  if (!idCondicao || !idForma) return false;
  const [condRows] = await queryNomus<Array<{ restringirFormaPagamento: number | null; idFormaPagamento: number | null }>>(
    `SELECT restringirFormaPagamento, idFormaPagamento FROM condicaopagamento WHERE id = ? LIMIT 1`,
    [idCondicao],
  );
  const cond = condRows[0];
  if (!cond) return false;
  if (Number(cond.restringirFormaPagamento) !== 1) return true;
  if (Number(cond.idFormaPagamento || 0) === idForma) return true;
  const [formaRows] = await queryNomus<Array<{ idFormaPagamento: number }>>(
    `SELECT idFormaPagamento FROM condicaopagamento_formapagamento
     WHERE idCondicaoPagamento = ? AND idFormaPagamento = ? LIMIT 1`,
    [idCondicao, idForma],
  );
  return Boolean(formaRows[0]);
}

async function condicaoQueAceitaForma(idForma: number): Promise<number | null> {
  const [rows] = await queryNomus<
    Array<{ id: number; prazoMedioPagamentoDias: number | null; restringirFormaPagamento: number | null }>
  >(
    `SELECT c.id, c.prazoMedioPagamentoDias, c.restringirFormaPagamento
     FROM condicaopagamento c
     WHERE c.ativo = 1 AND (
       IFNULL(c.restringirFormaPagamento, 0) <> 1
       OR c.idFormaPagamento = ?
       OR EXISTS (
         SELECT 1 FROM condicaopagamento_formapagamento f
         WHERE f.idCondicaoPagamento = c.id AND f.idFormaPagamento = ?
       )
     )
     ORDER BY
       CASE WHEN c.idFormaPagamento = ? THEN 0 ELSE 1 END,
       CASE
         WHEN IFNULL(c.restringirFormaPagamento, 0) = 1 AND (
           c.idFormaPagamento = ?
           OR EXISTS (
             SELECT 1 FROM condicaopagamento_formapagamento f
             WHERE f.idCondicaoPagamento = c.id AND f.idFormaPagamento = ?
           )
         ) THEN 0
         ELSE 1
       END,
       IFNULL(c.prazoMedioPagamentoDias, 9999),
       c.id
     LIMIT 1`,
    [idForma, idForma, idForma, idForma, idForma],
  );
  const id = Number(rows[0]?.id || 0);
  return id > 0 ? id : null;
}

export async function condicaoDocumentoEmpresa5(
  idCondicao: number | null,
  idForma: number | null,
): Promise<number | null> {
  if (await pagamentoAceitoNoDocumentoSaida(idCondicao, idForma)) return idCondicao;
  if (await pagamentoAceitoNoDocumentoSaida(82, idForma)) return 82;
  if (idForma) {
    const alternativa = await condicaoQueAceitaForma(idForma);
    if (alternativa && (await pagamentoAceitoNoDocumentoSaida(alternativa, idForma))) return alternativa;
  }
  throw new PdvErro('A forma de pagamento desta venda não entra em nenhuma condição ativa da empresa 5.', 409);
}

export async function criarPedidoNomus(input: {
  config: ConfigNomusPdv;
  idCliente: number;
  observacao: string;
  total: number;
  itens: ItemNomusPdv[];
  idFormaPagamento: number | null;
  idTipoMovimentacao?: number | null;
  idCondicaoPagamento?: number | null;
}): Promise<number> {
  const { config } = input;
  if (!config.idTipoPedido) {
    throw new PdvErro('Configure o tipo de pedido desta empresa para emitir pedido.', 409);
  }
  const idTipoMov = input.idTipoMovimentacao || config.idTipoMovimentacao;
  const data = hojeBr();
  const body = {
    dataEmissao: data,
    idCondicaoPagamento: input.idCondicaoPagamento || config.idCondicaoPagamento,
    idEmpresa: config.idEmpresa,
    idFormaPagamento: input.idFormaPagamento || config.idFormaPagamento,
    idPessoaCliente: input.idCliente,
    idPessoaVendedor: config.idPessoaVendedor,
    idTipoMovimentacao: idTipoMov,
    idTipoPedido: config.idTipoPedido,
    idTabelaPreco: config.idTabelaPreco,
    observacoes: input.observacao,
    idSetorSaida: config.idSetorSaida,
    itensPedido: input.itens.map((item, idx) => ({
      item: itemLabel(idx),
      idProduto: item.idProduto,
      idSetorSaida: config.idSetorSaida,
      idTabelaPreco: config.idTabelaPreco,
      idTipoMovimentacao: idTipoMov,
      idUnidadeMedida: item.idUnidadeMedida,
      idItemProposta: item.idItemProposta || undefined,
      percentualDesconto: String(item.descontoPercentual || 0),
      quantidade: String(item.quantidade),
      status: 4,
      valorDesconto: '0',
      valorUnitario: String(item.valorUnitario),
      dataEntrega: data,
    })),
    parcelas: [
      {
        dataVencimento: data,
        geraAdiantamento: false,
        valorParcela: input.total.toFixed(2).replace('.', ','),
        idContaBancaria: config.idContaBancaria,
        idFormaPagamento: input.idFormaPagamento || config.idFormaPagamento,
      },
    ],
  };

  try {
    const criado = await nomusRest<Record<string, unknown>>('/pedidos', {
      method: 'POST',
      cacheMs: 0,
      body: JSON.stringify(body),
    });
    const id = idDe(criado);
    if (!id) throw new Error('Nomus não retornou o id do pedido.');
    return id;
  } catch (err) {
    throw new PdvErro(err instanceof Error ? err.message : 'Falha ao criar o pedido no Nomus.', 502);
  }
}

export type DadosEmitenteNomus = {
  nome: string;
  fantasia: string;
  ie: string;
  crt: string;
  logradouro: string;
  numero: string;
  bairro: string;
  municipio: string;
  cMun: string;
  uf: string;
  cep: string;
};

export async function lerEmitenteNomusSql(idEmpresa: number): Promise<DadosEmitenteNomus | null> {
  try {
    const rows = await queryNomus<{
      nome: string | null;
      nomeRazaoSocial: string | null;
      nomeFantasia: string | null;
      inscricaoEstadual: string | null;
      crt: number | string | null;
      endereco: string | null;
      numero: string | null;
      bairro: string | null;
      municipio: string | null;
      uf: string | null;
      cep: string | null;
      cMun: string | null;
      nomeMun: string | null;
    }>(
      `SELECT e.nome, e.nomeRazaoSocial, e.nomeFantasia, e.inscricaoEstadual, e.crt,
              e.endereco, e.numero, e.bairro, e.municipio, e.uf, e.cep,
              m.codigo AS cMun, m.nome AS nomeMun
       FROM empresa e
       LEFT JOIN municipio m ON m.id = e.idMunicipio
       WHERE e.id = ?
       LIMIT 1`,
      [idEmpresa],
    );
    const r = rows[0];
    if (!r) return null;
    return {
      nome: String(r.nomeRazaoSocial || r.nome || '').trim(),
      fantasia: String(r.nomeFantasia || r.nome || '').trim(),
      ie: String(r.inscricaoEstadual || '').trim(),
      crt: r.crt != null ? String(r.crt).trim() : '',
      logradouro: String(r.endereco || '').trim(),
      numero: String(r.numero || '').trim(),
      bairro: String(r.bairro || '').trim(),
      municipio: String(r.nomeMun || r.municipio || '').trim(),
      cMun: String(r.cMun || '').trim(),
      uf: String(r.uf || '').trim(),
      cep: String(r.cep || '').trim(),
    };
  } catch {
    return null;
  }
}

async function vincularDocumentoAoPedidoSql(input: {
  idDocumento: number;
  idPedido: number;
  numeroNFe?: number | null;
  serieNFe?: number | null;
  modeloDocumentoFiscal?: string | null;
}): Promise<void> {
  try {
    const itensDoc = await queryNomus<{ id: number; idProduto: number; qtde: number }>(
      `SELECT id, idProduto, qtde FROM itemdocumentoestoque WHERE idDocumentoEstoque = ? ORDER BY id`,
      [input.idDocumento],
    );
    const itensPed = await queryNomus<{ id: number; idProduto: number; qtde: number }>(
      `SELECT id, idProduto, qtde FROM itempedido WHERE idPedido = ? ORDER BY id`,
      [input.idPedido],
    );
    const usadosPed = new Set<number>();
    for (const itemDoc of itensDoc) {
      const match = itensPed.find(
        (ip) => Number(ip.idProduto) === Number(itemDoc.idProduto) && !usadosPed.has(Number(ip.id)),
      );
      if (!match) continue;
      usadosPed.add(Number(match.id));
      const qtdeVinc = Number(itemDoc.qtde) || Number(match.qtde) || 1;
      const encerra = qtdeVinc >= (Number(match.qtde) || 0) ? 1 : 0;
      const jaExiste = await queryNomus<{ id: number }>(
        `SELECT id FROM itemdocumentoestoque_itempedidovenda
         WHERE idItemDocumentoEstoque = ? AND idItemPedidoVenda = ? LIMIT 1`,
        [itemDoc.id, match.id],
      );
      if (jaExiste.length === 0) {
        await queryNomus(
          `INSERT INTO itemdocumentoestoque_itempedidovenda
           (idItemDocumentoEstoque, idItemPedidoVenda, qtde, encerraItem)
           VALUES (?, ?, ?, ?)`,
          [itemDoc.id, match.id, qtdeVinc, encerra],
        );
      }
    }
    if (input.numeroNFe || input.serieNFe || input.modeloDocumentoFiscal) {
      await queryNomus(
        `UPDATE documentoestoque
         SET numeroNFe = COALESCE(?, numeroNFe),
             serieNFe = COALESCE(?, serieNFe),
             modeloDocumentoFiscal = COALESCE(?, modeloDocumentoFiscal)
         WHERE id = ?`,
        [
          input.numeroNFe ? String(input.numeroNFe) : null,
          input.serieNFe ? String(input.serieNFe) : null,
          input.modeloDocumentoFiscal || null,
          input.idDocumento,
        ],
      );
    }
  } catch (err) {
    console.warn('[pdv] Aviso ao vincular documento de saída ao pedido no Nomus:', err);
  }
}

export async function criarDocumentoSaidaNomus(input: {
  config: ConfigNomusPdv;
  idCliente: number;
  observacao: string;
  numero: string;
  itens: ItemNomusPdv[];
  idFormaPagamento: number | null;
  idTipoMovimentacao?: number | null;
  idPedido?: number | null;
  numeroNFe?: number | null;
  serieNFe?: number | null;
  modeloDocumentoFiscal?: string | null;
  xmlNota?: string | null;
  chave?: string | null;
  protocolo?: string | null;
  idPessoaVendedor?: number | null;
  idCondicaoPagamento?: number | null;
}): Promise<number> {
  const { config } = input;
  const idTipoMov = input.idTipoMovimentacao || config.idTipoMovimentacao;
  if (config.idEmpresa === EMPRESA_VENDA_SQL) {
    const idForma = input.idFormaPagamento || config.idFormaPagamento;
    const idCondicao = await condicaoDocumentoEmpresa5(
      input.idCondicaoPagamento || config.idCondicaoPagamento,
      idForma,
    );
    const idVendedor = Number(input.idPessoaVendedor || config.idPessoaVendedor || 0) || null;
    return criarDocumentoSaidaEmpresa5Sql({
      config: { ...config, idPessoaVendedor: idVendedor },
      idCliente: input.idCliente,
      observacao: input.observacao,
      itens: input.itens,
      idFormaPagamento: idForma,
      idCondicaoPagamento: idCondicao,
      idPedido: Number(input.idPedido || 0),
      xmlNota: String(input.xmlNota || ''),
      chave: String(input.chave || ''),
      protocolo: String(input.protocolo || ''),
      idPessoaVendedor: idVendedor,
    });
  }
  try {
    const doc = await nomusRest<Record<string, unknown>>('/documentosSaida', {
      method: 'POST',
      cacheMs: 0,
      body: JSON.stringify({
        numero: input.numero,
        idEmpresa: config.idEmpresa,
        idPessoa: input.idCliente,
        idTipoMovimentacao: idTipoMov,
        idSetorSaida: config.idSetorSaida,
        idTabelaPreco: config.idTabelaPreco,
        observacoes: input.observacao,
        idCondicaoPagamento: config.idCondicaoPagamento,
        idFormaPagamento: input.idFormaPagamento || config.idFormaPagamento,
        geraContaReceber: true,
        idContaBancariaContaReceber: config.idContaBancaria,
        itens: input.itens.map((item) => ({
          idProduto: item.idProduto,
          idTipoMovimentacao: idTipoMov,
          idUnidadeMedida: item.idUnidadeMedida,
          idSetorSaida: config.idSetorSaida,
          idTabelaPreco: config.idTabelaPreco,
          quantidade: String(item.quantidade),
          valorUnitario: String(item.valorUnitario),
          tipoDesconto: 'percentual',
          porcentagemDesconto: String(item.descontoPercentual || 0),
        })),
      }),
    });
    const id = idDe(doc);
    if (!id) throw new Error('Nomus não retornou o id do documento de saída.');
    if (input.idPedido) {
      await vincularDocumentoAoPedidoSql({
        idDocumento: id,
        idPedido: input.idPedido,
        numeroNFe: input.numeroNFe,
        serieNFe: input.serieNFe,
        modeloDocumentoFiscal: input.modeloDocumentoFiscal,
      });
    }
    return id;
  } catch (err) {
    throw new PdvErro(err instanceof Error ? err.message : 'Falha ao criar o documento de saída no Nomus.', 502);
  }
}

function parseNumeroNomus(v: unknown): number {
  const s = String(v ?? '')
    .replace(/\s+por\s+.*/i, '')
    .trim();
  if (!s) return 0;
  if (s.includes(',') && s.includes('.')) return Number(s.replace(/\./g, '').replace(',', '.')) || 0;
  if (s.includes(',')) return Number(s.replace(',', '.')) || 0;
  return Number(s) || 0;
}

export async function itensPropostaNomus(idProposta: number): Promise<ItemNomusPdv[]> {
  const prop = await nomusRest<Record<string, unknown>>(`/propostas/${idProposta}`, { cacheMs: 0 });
  const itens = Array.isArray(prop.itensProposta) ? (prop.itensProposta as Record<string, unknown>[]) : [];
  return itens
    .map((row) => ({
      idProduto: Number(row.idProduto),
      quantidade: parseNumeroNomus(row.qtde ?? row.quantidade),
      valorUnitario: parseNumeroNomus(row.precoUnitario ?? row.valorUnitario) || parseNumeroNomus(row.valorTotal),
      descontoPercentual: parseNumeroNomus(row.percentualDesconto),
      idUnidadeMedida: Number(row.idUnidadeMedida) || null,
      idItemProposta: Number(row.id) || null,
    }))
    .filter((item) => item.idProduto > 0 && item.quantidade > 0);
}

export async function obterPropostaNomus(idProposta: number): Promise<Record<string, unknown>> {
  return nomusRest<Record<string, unknown>>(`/propostas/${idProposta}`, { cacheMs: 0 });
}
