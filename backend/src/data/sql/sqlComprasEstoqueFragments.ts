/**
 * Fragmentos SQL compartilhados (compras / consulta de estoque PCP).
 */

/** Tipos de produto no escopo da Consulta de Estoque (Só Aço). */
export const TIPOS_PRODUTO_CONSULTA_ESTOQUE = [10, 16, 21, 6, 11, 8, 15] as const;

export const TIPOS_PRODUTO_CONSULTA_SQL = TIPOS_PRODUTO_CONSULTA_ESTOQUE.join(', ');

/** pd.idEmpresa Nomus — Só Aço Industrial (módulo PCP). */
export const PCP_ID_EMPRESA_SO_ACO = 1;

/** Setores de estoque padrão (produtoempresa.idSetorEstoquePadrao) — Pendências compras. */
export const NOMUS_SETOR_ESTOQUE_PADRAO = {
  MATERIAL_SECUNDARIO: 2,
  GALPAO_BOBINA: 19,
  MATERIA_PRIMA_PROCESSADA: 20,
} as const;

export const SQL_SETORES_ESTOQUE_VERIFICAR_PCP_IN = [
  NOMUS_SETOR_ESTOQUE_PADRAO.GALPAO_BOBINA,
  NOMUS_SETOR_ESTOQUE_PADRAO.MATERIA_PRIMA_PROCESSADA,
].join(', ');

/**
 * Painel Cobertura de Estoque — produto entra se estiver vinculado a pelo menos um:
 * almox secundário (2), galpão bobina (19) ou matéria-prima processada (20).
 */
export const SETORES_VINCULO_PAINEL_COBERTURA = [
  NOMUS_SETOR_ESTOQUE_PADRAO.MATERIAL_SECUNDARIO,
  NOMUS_SETOR_ESTOQUE_PADRAO.GALPAO_BOBINA,
  NOMUS_SETOR_ESTOQUE_PADRAO.MATERIA_PRIMA_PROCESSADA,
] as const;

export const SETORES_VINCULO_PAINEL_COBERTURA_SQL = SETORES_VINCULO_PAINEL_COBERTURA.join(', ');

/** Legenda dos IDs exibidos na coluna Setor do painel Cobertura. */
export const LABELS_SETOR_VINCULO_COBERTURA: Record<
  (typeof SETORES_VINCULO_PAINEL_COBERTURA)[number],
  string
> = {
  [NOMUS_SETOR_ESTOQUE_PADRAO.MATERIAL_SECUNDARIO]: 'Almoxarifado (secundário)',
  [NOMUS_SETOR_ESTOQUE_PADRAO.GALPAO_BOBINA]: 'Almoxarifado galpão bobina',
  [NOMUS_SETOR_ESTOQUE_PADRAO.MATERIA_PRIMA_PROCESSADA]: 'Almoxarifado matéria-prima processada',
};

/** Formata IDs de setor do painel como `2|19|20` (ordenados). */
export function formatarSetoresVinculoCobertura(ids: Iterable<number>): string {
  const set = new Set<number>();
  for (const id of ids) {
    const n = Number(id);
    if (
      n === NOMUS_SETOR_ESTOQUE_PADRAO.MATERIAL_SECUNDARIO ||
      n === NOMUS_SETOR_ESTOQUE_PADRAO.GALPAO_BOBINA ||
      n === NOMUS_SETOR_ESTOQUE_PADRAO.MATERIA_PRIMA_PROCESSADA
    ) {
      set.add(n);
    }
  }
  return [...set].sort((a, b) => a - b).join('|');
}

/** Atributos de produto no Nomus (atributoprodutovalor / atributolistaopcao). */
/** Tipo de material (Matéria Prima, Embalagem, Material Secundário, …). */
export const NOMUS_ATRIBUTO_TIPO_MATERIAL = 540;
export const NOMUS_ATRIBUTO_COLETA = 650;

/**
 * Coletas Ressup Não Almox em que o setor 2 (almox secundário) não entra no saldo.
 * Exceções (mantêm setor 2): FUNDÍVEIS, TANQUES DE RESFRIADORES.
 */
export const COLETAS_EXCLUIR_SETOR2_ALMOX = [
  'ISOPOR',
  'LAMIPRO/POLIPROPLENO',
  'AGLOMERADOS E COMPENSADOS',
] as const;

const SQL_COLETAS_EXCLUIR_SETOR2_IN = COLETAS_EXCLUIR_SETOR2_ALMOX.map((c) =>
  `'${c.replace(/'/g, "''")}'`
).join(', ');

/** Condição SQL: coleta do produto permite incluir setor 2 no saldo (usar dentro de saldo_por_setor, alias us). */
export const SQL_COND_SETOR2_NAO_EXCLUIDO_POR_COLETA = `Coalesce(us.coleta, '') Not In (${SQL_COLETAS_EXCLUIR_SETOR2_IN})`;

const SQL_JOIN_ATTR_COLETA_PRODUTO = `
    Left Join (
      Select apv.idProduto, alo.opcao
      From atributoprodutovalor apv
      Left Join atributolistaopcao alo On alo.id = apv.idListaOpcao
      Where apv.idAtributo = ${NOMUS_ATRIBUTO_COLETA}
    ) attr_coleta On attr_coleta.idProduto = sep.idProduto`;
export const NOMUS_ATRIBUTO_DIA_COMPRA = 651;
/** Comprador responsável pelo produto (pendências compras). */
export const NOMUS_ATRIBUTO_COMPRADOR = 674;
export const NOMUS_ATRIBUTO_COMPRA_RECORRENTE = 675;
export const NOMUS_ATRIBUTO_ITEM_CRITICO = 713;

/** Join atributo comprador (674) no alias `p`. */
export const SQL_JOIN_ATTR_COMPRADOR_PRODUTO = `
Left Join (
  Select apv.idProduto, alo.opcao
  From atributoprodutovalor apv
  Left Join atributolistaopcao alo On alo.id = apv.idListaOpcao
  Where apv.idAtributo = ${NOMUS_ATRIBUTO_COMPRADOR}
) attr_comprador On attr_comprador.idProduto = p.id`;

/** Restringe pedidos de empenho à empresa Só Aço Industrial. */
export const SQL_FILTRO_PEDIDO_EMPRESA_PCP = ` And pd.idEmpresa = ${PCP_ID_EMPRESA_SO_ACO}`;

/** idTipoPedido Nomus — Produção para estoque (sempre incluído no empenho bruto). */
export const PCP_ID_TIPO_PEDIDO_PRODUCAO_ESTOQUE = 5;

const SQL_NOT_EXISTS_REQUISICAO_ATTR313 = `
    And Not Exists (
      Select 1
      From atributopedidovalor apvreq
      Left Join atributolistaopcao aloreq On aloreq.id = apvreq.idListaOpcao
      Where apvreq.idPedido = pd.id
        And apvreq.idAtributo = 313
        And Coalesce(aloreq.opcao, '') = 'Sim'
    )`;

/**
 * Filtro do toggle "Considerar requisições" nos blocos de empenho (pab/pac/empd/open).
 * PD Estoque (tipo 5) NUNCA é excluído — só pedidos com attr. Requisitado (313) = Sim.
 */
export function sqlFiltroRequisicoesEmpenho(considerarRequisicoes: boolean): string {
  return considerarRequisicoes ? '' : SQL_NOT_EXISTS_REQUISICAO_ATTR313;
}

/** Cotação (Pré Compra): Preparação, Coleta de preços, Decisão de compra. */
export const STATUS_COTACAO_AGPAG_SQL = '1, 2, 3';

export const OPCAO_FILTRO_VAZIO = '(vazio)';

/** Soma de qtde em cotação por produto (status 1–3). */
export const SQL_JOIN_COTACAO_AGREGADA = `
Left Join (
  Select
    icc.idProduto,
    Sum(icc.qtde) As qtde
  From itemcotacaocompra icc
  Inner Join cotacaocompra cc On cc.id = icc.idCotacaoCompra
  Where cc.status In (${STATUS_COTACAO_AGPAG_SQL})
  Group By icc.idProduto
) cot_agg On cot_agg.idProduto = p.id`;

/** Saldo bruto de SC abertas (status 2, 6) por produto. */
export const SQL_JOIN_SC_BRUTO_AGREGADA = `
Left Join (
  Select
    a3.idProduto,
    Sum((a3.quantidade) - Coalesce(ate.qtdeAtendida, 0)) As qtde_bruta
  From solicitacaocompra a3
  Left Join (
    Select
      idSolicitacaoCompra,
      Sum(qtdeAtendida) As qtdeAtendida
    From solicitacaocompraitempedidocompra
    Group By idSolicitacaoCompra
  ) ate On ate.idSolicitacaoCompra = a3.id
  Where a3.status In (2, 6) And a3.lixeira Is Null
  Group By a3.idProduto
) sc_bruto On sc_bruto.idProduto = p.id`;

/**
 * Solicitação líquida agregada por produto (sem vínculo SC↔cotação no Nomus):
 * MAX(0, SUM(SC abertas) − SUM(cotação status 1–3)).
 */
export const SQL_JOIN_SOLICITACAO_LIQUIDA = `
Left Join (
  Select
    p2.id As idProduto,
    Greatest(
      0,
      Coalesce(sc_bruto.qtde_bruta, 0) - Coalesce(cot_agg.qtde, 0)
    ) As solicitacao
  From produto p2
  Left Join (
    Select
      a3.idProduto,
      Sum((a3.quantidade) - Coalesce(ate.qtdeAtendida, 0)) As qtde_bruta
    From solicitacaocompra a3
    Left Join (
      Select idSolicitacaoCompra, Sum(qtdeAtendida) As qtdeAtendida
      From solicitacaocompraitempedidocompra
      Group By idSolicitacaoCompra
    ) ate On ate.idSolicitacaoCompra = a3.id
    Where a3.status In (2, 6) And a3.lixeira Is Null
    Group By a3.idProduto
  ) sc_bruto On sc_bruto.idProduto = p2.id
  Left Join (
    Select icc.idProduto, Sum(icc.qtde) As qtde
    From itemcotacaocompra icc
    Inner Join cotacaocompra cc On cc.id = icc.idCotacaoCompra
    Where cc.status In (${STATUS_COTACAO_AGPAG_SQL})
    Group By icc.idProduto
  ) cot_agg On cot_agg.idProduto = p2.id
) sc_liq On sc_liq.idProduto = p.id`;

/**
 * Documentos de entrada já efetivados, chave empresa + parceiro + NF.
 * Materializado uma vez: o Not Exists correlacionado com Trim varria dezenas de
 * milhares de documentos por item de PC.
 * NF vazia na pré-entrada continua valendo como pré-entrada (não casa com esta chave).
 */
export const SQL_CHAVES_ENTRADA_EFETIVADA = `
Select Distinct
  deEfetivado.idEmpresaEntrada As idEmpresaEntrada,
  Coalesce(deEfetivado.idParceiro, 0) As idParceiro,
  Trim(deEfetivado.numeroDocumentoFiscal) As numeroDocumentoFiscal
From documentoestoque deEfetivado
Where deEfetivado.idTipoMovimentacao In (11, 35, 111, 112, 113, 114, 115, 116)
  And NullIf(Trim(deEfetivado.numeroDocumentoFiscal), '') Is Not Null`;

/**
 * Pré-entrada (tipo 46/189) ainda sem documento efetivado de mesmo número fiscal.
 * Alias do documento: `de`. Mesma regra de SQL_PRE_ENTRADA_SEM_DOCUMENTO_EFETIVADO.
 */
export const SQL_JOIN_PRE_ENTRADA_AINDA_ABERTA = `
Left Join (
${SQL_CHAVES_ENTRADA_EFETIVADA}
) efetivado_pe
  On efetivado_pe.idEmpresaEntrada = de.idEmpresaEntrada
 And efetivado_pe.idParceiro = Coalesce(de.idParceiro, 0)
 And efetivado_pe.numeroDocumentoFiscal = Trim(de.numeroDocumentoFiscal)
 And NullIf(Trim(de.numeroDocumentoFiscal), '') Is Not Null`;

export const SQL_COND_PRE_ENTRADA_AINDA_ABERTA = `(
  NullIf(Trim(de.numeroDocumentoFiscal), '') Is Null
  Or efetivado_pe.numeroDocumentoFiscal Is Null
)`;

/**
 * PC pendente agregado (status 2, 3, 4), excluindo item com pré-entrada vinculada.
 * A qtde com pré-entrada (tipos 46/189, sem entrada efetivada) vai para a coluna
 * Pré Entrada — espelha SQL_EXISTS_PRE_ENTRADA_DO_IPC (sem import circular).
 */
export const SQL_JOIN_PC_PEND_AGREGADA = `
Left Join (
  Select
    ipc.idProduto,
    Sum(ipc.qtde - IfNull(ipc.qtdeAtendida, 0)) As qtde
  From itempedidocompra ipc
  Where ipc.status In (2, 3, 4)
    And (ipc.qtde - IfNull(ipc.qtdeAtendida, 0)) > 0
    And Not Exists (
      Select 1
      From itemdocumentoestoque_itempedidocompra ideipc_pe
      Inner Join itemdocumentoestoque ide_pe On ide_pe.id = ideipc_pe.idItemDocumentoEstoque
      Inner Join documentoestoque de On de.id = ide_pe.idDocumentoEstoque
      ${SQL_JOIN_PRE_ENTRADA_AINDA_ABERTA}
      Where ideipc_pe.idItemPedidoCompra = ipc.id
        And de.idTipoMovimentacao In (46, 189)
        And de.idEmpresaEntrada = ${PCP_ID_EMPRESA_SO_ACO}
        And ide_pe.discriminador = 'ItemDocumentoEntrada'
        And Round(ide_pe.qtde, 2) > 0
        And ${SQL_COND_PRE_ENTRADA_AINDA_ABERTA}
    )
  Group By ipc.idProduto
) pc_agg On pc_agg.idProduto = p.id`;
/**
 * Último lançamento por produto × setor: maior dataMovimentacao e, no empate, maior id.
 * Evita a window sobre todo o histórico de saldoestoque_produto.
 * Marcadores /*FILTRO_*\/ são preenchidos quando a consulta já conhece os produtos.
 */
const SQL_ULTIMO_SALDO_SETOR_CONSULTA = `
    Select
      sep.idProduto,
      sep.idSetorEstoque,
      p.idTipoProduto,
      se.consideraComoSaldoDisponivel,
      Coalesce(attr_coleta.opcao, '') As coleta,
      Case When sep.saldoSetorFinal <= 0 Then 0 Else sep.saldoSetorFinal End As saldo
    From (
      Select sep_id.idProduto, sep_id.idSetorEstoque, Max(sep_id.id) As id
      From saldoestoque_produto sep_id
      Inner Join (
        Select
          sep.idProduto,
          sep.idSetorEstoque,
          Max(sep.dataMovimentacao) As dataMovimentacao
        From saldoestoque_produto sep
        Inner Join setorestoque se On se.id = sep.idSetorEstoque
        Inner Join produto p On p.id = sep.idProduto
        Where se.idEmpresa = 1 And p.ativo = 1
          /*FILTRO_SALDO_PRODUTO*/
        Group By sep.idProduto, sep.idSetorEstoque
      ) ult_dt
        On ult_dt.idProduto = sep_id.idProduto
       And ult_dt.idSetorEstoque = sep_id.idSetorEstoque
       And ult_dt.dataMovimentacao <=> sep_id.dataMovimentacao
      Inner Join setorestoque se_id On se_id.id = sep_id.idSetorEstoque And se_id.idEmpresa = 1
      Where 1 = 1
        /*FILTRO_SALDO_PRODUTO_ID*/
      Group By sep_id.idProduto, sep_id.idSetorEstoque
    ) ult
    Inner Join saldoestoque_produto sep On sep.id = ult.id
    Inner Join setorestoque se On se.id = sep.idSetorEstoque
    Inner Join produto p On p.id = sep.idProduto
    ${SQL_JOIN_ATTR_COLETA_PRODUTO}`;

/**
 * Saldo disponível por produto (regras por tipo / vínculo setor 2).
 */
export const SQL_JOIN_SALDO_CONSULTA = `
Left Join (
  With ultimo_saldo_setor As (
    ${SQL_ULTIMO_SALDO_SETOR_CONSULTA}
  ),
  vinculo_setor2 As (
    Select Distinct pe.idProduto
    From produtoempresa pe
    Inner Join produtoempresa_setorestoque pese On pese.idProdutoEmpresa = pe.id
    Where pe.idEmpresa = 1 And pese.idSetorEstoque = 2
      /*FILTRO_VINCULO_PRODUTO*/
  ),
  saldo_por_setor As (
    Select us.idProduto, us.saldo
    From ultimo_saldo_setor us
    Left Join vinculo_setor2 v2 On v2.idProduto = us.idProduto
    Where (
        (us.idTipoProduto = 8 And us.idSetorEstoque = 5)
        Or (us.idTipoProduto = 15 And us.idSetorEstoque = 24)
        Or (
          us.idTipoProduto In (${TIPOS_PRODUTO_CONSULTA_SQL})
          And us.idTipoProduto Not In (8, 15)
          And v2.idProduto Is Not Null
          And us.idSetorEstoque = 2
          And ${SQL_COND_SETOR2_NAO_EXCLUIDO_POR_COLETA}
        )
        Or (
          us.idTipoProduto In (${TIPOS_PRODUTO_CONSULTA_SQL})
          And us.idTipoProduto Not In (8, 15)
          And v2.idProduto Is Null
          And us.consideraComoSaldoDisponivel = 1
          And Exists (
            Select 1
            From produtoempresa pe2
            Inner Join produtoempresa_setorestoque pese2 On pese2.idProdutoEmpresa = pe2.id
            Where pe2.idProduto = us.idProduto
              And pe2.idEmpresa = 1
              And pese2.idSetorEstoque = us.idSetorEstoque
          )
        )
        Or (
          us.idTipoProduto In (${TIPOS_PRODUTO_CONSULTA_SQL})
          And us.idTipoProduto Not In (8, 15)
          And us.idSetorEstoque In (5, 24)
        )
      )
  )
  Select idProduto, Sum(saldo) As saldo
  From saldo_por_setor
  Group By idProduto
) saldo_agg On saldo_agg.idProduto = p.id`;

const SQL_MARCA_FILTRO_SALDO = '/*FILTRO_SALDO_PRODUTO*/';
const SQL_MARCA_FILTRO_SALDO_ID = '/*FILTRO_SALDO_PRODUTO_ID*/';
const SQL_MARCA_FILTRO_VINCULO = '/*FILTRO_VINCULO_PRODUTO*/';

function idsProdutoSqlIn(ids: number[]): number[] {
  return [...new Set(ids.map((id) => Math.trunc(Number(id))).filter((id) => Number.isFinite(id) && id > 0))];
}

/**
 * Mesma regra de `SQL_JOIN_SALDO_CONSULTA`, restrita aos produtos informados.
 * Sem o filtro, o último saldo varre o histórico inteiro de `saldoestoque_produto`
 * mesmo quando a consulta externa pede um único item.
 */
export function sqlJoinSaldoConsultaPorProdutos(idsProduto: number[]): string {
  const ids = idsProdutoSqlIn(idsProduto);
  if (ids.length === 0) return SQL_JOIN_SALDO_CONSULTA;
  const inList = ids.join(', ');
  if (
    !SQL_JOIN_SALDO_CONSULTA.includes(SQL_MARCA_FILTRO_SALDO) ||
    !SQL_JOIN_SALDO_CONSULTA.includes(SQL_MARCA_FILTRO_SALDO_ID) ||
    !SQL_JOIN_SALDO_CONSULTA.includes(SQL_MARCA_FILTRO_VINCULO)
  ) {
    throw new Error('[sqlComprasEstoqueFragments] Falha ao restringir SQL_JOIN_SALDO_CONSULTA por produto.');
  }
  return SQL_JOIN_SALDO_CONSULTA.replaceAll(SQL_MARCA_FILTRO_SALDO, `And sep.idProduto In (${inList})`)
    .replaceAll(SQL_MARCA_FILTRO_SALDO_ID, `And sep_id.idProduto In (${inList})`)
    .replaceAll(SQL_MARCA_FILTRO_VINCULO, `And pe.idProduto In (${inList})`);
}

/**
 * Empenho agregado leve (somente itens de pedido de venda diretos — sem explosão BOM).
 * Usado na grade; detalhe de empenho usa BOM completo sob demanda.
 */
export function sqlJoinEmpenhoLeve(considerarRequisicoes: boolean): string {
  const reqFilter = sqlFiltroRequisicoesEmpenho(considerarRequisicoes);
  return `
Left Join (
  Select
    ip.idProduto,
    Sum(
      If((ip.qtde >= ip.qtdeAtendida), (ip.qtde - ip.qtdeAtendida), 0)
      + IfNull((
        Select Sum(ide.qtde)
        From itemdocumentoestoque ide
        Inner Join itemdocumentoestoque_itempedidovenda ideipv
          On ide.idItemOrigemDevolucao = ideipv.idItemDocumentoEstoque
        Where ideipv.idItemPedidoVenda = ip.id
      ), 0)
    ) As qtdempenhada
  From itempedido ip
  Inner Join pedido pd On pd.id = ip.idPedido
  Where ip.status In (2, 3)
    ${SQL_FILTRO_PEDIDO_EMPRESA_PCP}
    ${reqFilter}
  Group By ip.idProduto
) emp On emp.idProduto = p.id`;
}

/** Empenho venda direta (sem BOM) para lote de produtos. */
export function sqlJoinEmpenhoDiretoBatch(
  considerarRequisicoes: boolean,
  joinAlias = 'p.id'
): string {
  const reqFilter = sqlFiltroRequisicoesEmpenho(considerarRequisicoes);
  return `
Left Join (
  Select
    ip.idProduto,
    Round(Sum(
      If((ip.qtde >= ip.qtdeAtendida), (ip.qtde - ip.qtdeAtendida), 0)
      + IfNull((
        Select Sum(ide.qtde)
        From itemdocumentoestoque ide
        Inner Join itemdocumentoestoque_itempedidovenda ideipv
          On ide.idItemOrigemDevolucao = ideipv.idItemDocumentoEstoque
        Where ideipv.idItemPedidoVenda = ip.id
      ), 0)
    ), 2) As qtdempenhada
  From itempedido ip
  Inner Join pedido pd On pd.id = ip.idPedido
  Where ip.status In (2, 3)
    ${SQL_FILTRO_PEDIDO_EMPRESA_PCP}
    ${reqFilter}
  Group By ip.idProduto
) emp_dir On emp_dir.idProduto = ${joinAlias}`;
}

/** Saldo agregado restrito a um conjunto de produtos (CTE `produtos_filtrados`). */
export const SQL_SALDO_AGREGADO_PARA_PRODUTOS_FILTRADOS = `
Left Join (
  With ultimo_saldo_setor As (
    Select
      sep.idProduto,
      sep.idSetorEstoque,
      pf.idTipoProduto,
      se.consideraComoSaldoDisponivel,
      Coalesce(attr_coleta.opcao, '') As coleta,
      Case When sep.saldoSetorFinal <= 0 Then 0 Else sep.saldoSetorFinal End As saldo
    From (
      Select sep_id.idProduto, sep_id.idSetorEstoque, Max(sep_id.id) As id
      From saldoestoque_produto sep_id
      Inner Join (
        Select
          sep.idProduto,
          sep.idSetorEstoque,
          Max(sep.dataMovimentacao) As dataMovimentacao
        From saldoestoque_produto sep
        Inner Join setorestoque se On se.id = sep.idSetorEstoque
        Inner Join produtos_filtrados pf On pf.id = sep.idProduto
        Where se.idEmpresa = 1
        Group By sep.idProduto, sep.idSetorEstoque
      ) ult_dt
        On ult_dt.idProduto = sep_id.idProduto
       And ult_dt.idSetorEstoque = sep_id.idSetorEstoque
       And ult_dt.dataMovimentacao <=> sep_id.dataMovimentacao
      Inner Join setorestoque se_id On se_id.id = sep_id.idSetorEstoque And se_id.idEmpresa = 1
      Inner Join produtos_filtrados pf_id On pf_id.id = sep_id.idProduto
      Group By sep_id.idProduto, sep_id.idSetorEstoque
    ) ult
    Inner Join saldoestoque_produto sep On sep.id = ult.id
    Inner Join setorestoque se On se.id = sep.idSetorEstoque
    Inner Join produtos_filtrados pf On pf.id = sep.idProduto
    ${SQL_JOIN_ATTR_COLETA_PRODUTO}
  ),
  vinculo_setor2 As (
    Select Distinct pe.idProduto
    From produtoempresa pe
    Inner Join produtoempresa_setorestoque pese On pese.idProdutoEmpresa = pe.id
    Inner Join produtos_filtrados pf On pf.id = pe.idProduto
    Where pe.idEmpresa = 1 And pese.idSetorEstoque = 2
  ),
  saldo_por_setor As (
    Select us.idProduto, us.saldo
    From ultimo_saldo_setor us
    Left Join vinculo_setor2 v2 On v2.idProduto = us.idProduto
    Where (
        (us.idTipoProduto = 8 And us.idSetorEstoque = 5)
        Or (us.idTipoProduto = 15 And us.idSetorEstoque = 24)
        Or (
          us.idTipoProduto In (${TIPOS_PRODUTO_CONSULTA_SQL})
          And us.idTipoProduto Not In (8, 15)
          And v2.idProduto Is Not Null
          And us.idSetorEstoque = 2
          And ${SQL_COND_SETOR2_NAO_EXCLUIDO_POR_COLETA}
        )
        Or (
          us.idTipoProduto In (${TIPOS_PRODUTO_CONSULTA_SQL})
          And us.idTipoProduto Not In (8, 15)
          And v2.idProduto Is Null
          And us.consideraComoSaldoDisponivel = 1
          And Exists (
            Select 1
            From produtoempresa pe2
            Inner Join produtoempresa_setorestoque pese2 On pese2.idProdutoEmpresa = pe2.id
            Where pe2.idProduto = us.idProduto
              And pe2.idEmpresa = 1
              And pese2.idSetorEstoque = us.idSetorEstoque
          )
        )
        Or (
          us.idTipoProduto In (${TIPOS_PRODUTO_CONSULTA_SQL})
          And us.idTipoProduto Not In (8, 15)
          And us.idSetorEstoque In (5, 24)
        )
      )
  )
  Select idProduto, Sum(saldo) As saldo
  From saldo_por_setor
  Group By idProduto
) saldo_agg On saldo_agg.idProduto = pf_outer.id`;

/** Joins de atributos usados nos filtros da consulta de estoque. */
export const SQL_JOINS_ATRIBUTOS_FILTRO = `
Left Join (
  Select apv.idProduto, alo.opcao
  From atributoprodutovalor apv
  Left Join atributolistaopcao alo On alo.id = apv.idListaOpcao
  Where apv.idAtributo = ${NOMUS_ATRIBUTO_TIPO_MATERIAL}
) attr_tipo_material On attr_tipo_material.idProduto = p.id
Left Join (
  Select apv.idProduto, alo.opcao
  From atributoprodutovalor apv
  Left Join atributolistaopcao alo On alo.id = apv.idListaOpcao
  Where apv.idAtributo = ${NOMUS_ATRIBUTO_COLETA}
) attr_coleta On attr_coleta.idProduto = p.id
Left Join (
  Select apv.idProduto, alo.opcao
  From atributoprodutovalor apv
  Left Join atributolistaopcao alo On alo.id = apv.idListaOpcao
  Where apv.idAtributo = 679
) attr_setor On attr_setor.idProduto = p.id
Left Join (
  Select apv.idProduto, alo.opcao
  From atributoprodutovalor apv
  Left Join atributolistaopcao alo On alo.id = apv.idListaOpcao
  Where apv.idAtributo = 398
) attr_sg1 On attr_sg1.idProduto = p.id
Left Join (
  Select apv.idProduto, alo.opcao
  From atributoprodutovalor apv
  Left Join atributolistaopcao alo On alo.id = apv.idListaOpcao
  Where apv.idAtributo = 399
) attr_sg2 On attr_sg2.idProduto = p.id`;
