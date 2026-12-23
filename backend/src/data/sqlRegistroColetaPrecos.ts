import {
  NOMUS_ATRIBUTO_COMPRA_RECORRENTE,
  NOMUS_ATRIBUTO_ITEM_CRITICO,
  PCP_ID_EMPRESA_SO_ACO,
  SQL_COND_PRE_ENTRADA_AINDA_ABERTA,
  SQL_JOIN_PRE_ENTRADA_AINDA_ABERTA,
  SQL_JOIN_SALDO_CONSULTA,
  sqlFiltroRequisicoesEmpenho,
  sqlJoinSaldoConsultaPorProdutos,
} from './sql/sqlComprasEstoqueFragments.js';
import {
  sqlFundiveisMapSubquery,
  type FundivelParNomus,
} from './ressupNaoAlmoxCatalogRepository.js';
import { SQL_IPC_ELEGIVEL_PRE_ENTRADA } from './acompanhamentoSolicitacaoRepository.js';

/**
 * Qtde em pré-entrada (doc tipo 46/189 + item Liberado/Parcial com saldo).
 * Atendido totalmente não entra. Mesma regra de SQL_GRADE_PRE_ENTRADA (grade = modal).
 */
export const SQL_PRE_ENTRADA_QTDE_POR_PRODUTO = `
Select
  pre.idProduto As idProduto,
  Sum(pre.qtde) As quantidade
From (
  Select
    ide.id As idItem,
    ide.idProduto As idProduto,
    Round(ide.qtde, 2) As qtde
  From itemdocumentoestoque ide
  Inner Join documentoestoque de On de.id = ide.idDocumentoEstoque
  Inner Join itemdocumentoestoque_itempedidocompra ideipc On ideipc.idItemDocumentoEstoque = ide.id
  Inner Join itempedidocompra ipc On ipc.id = ideipc.idItemPedidoCompra
  ${SQL_JOIN_PRE_ENTRADA_AINDA_ABERTA}
  Where de.idTipoMovimentacao In (46, 189)
    And de.idEmpresaEntrada = ${PCP_ID_EMPRESA_SO_ACO}
    And ide.discriminador = 'ItemDocumentoEntrada'
    And ${SQL_COND_PRE_ENTRADA_AINDA_ABERTA}
    And ${SQL_IPC_ELEGIVEL_PRE_ENTRADA}
    And Round(ide.qtde, 2) > 0
  Group By ide.id, ide.idProduto, ide.qtde
) pre
Group By pre.idProduto
`.trim();
/**
 * SQL para registro da coleta de preços no Nomus.
 * Parâmetro: lista de idProduto. O caller acrescenta AND p.id IN (?, ?, ...) e passa os ids.
 */
export const SQL_REGISTRO_COLETA_BASE = `
Select
  p.id As 'Id Produto',
  p.nome As 'Codigo do Produto',
  Upper(p.descricao) As 'Descricao do Produto',
  umed.abreviatura As 'Unidade de Medida',
  tp.descricao As 'Tipo do Produto',
  gp.nome As 'Grupo do Produto',
  fp.id As 'IDFamiliaPrduto',
  fp.nome As 'Familia do Produto',
  If((p.ativo = 1), 'Sim', 'Não') As 'Produto ativo',
  coalesce(round(p.estoqueSeguranca, 2),0) As 'Estoque de Seguranca',
  round(p.estoqueMaximo, 2) As 'Estoque Maximo',
  coalesce(round(saldo_agg.saldo, 2),0) As 'Saldo Estoque',
  IfNull(round((Select Sum(a3.quantidade) As quantidade_solicitada
  From solicitacaocompra a3
  Where (a3.idProduto = p.id) And (a3.status = 3) And (a3.lixeira Is Null)), 2),
  0) As 'Qtd Confirmada',
  sco.id As 'Id Solicitação',
  u.nome As 'Usuario',
  Coalesce(sco.quantidadesolicitada, 0) As 'Qtd Liberada',
  cast(sco.dataNecessidade as date) as 'Data Necessidade',
  Cast(sco.dataEmissao As date) As 'Data Solicitacao',
  IfNull(round((Select Sum(a4.qtde - IfNull(a4.qtdeAtendida, 0)) As
    quantidadecompra From itempedidocompra a4
  Where (a4.idProduto = p.id) And
    (a4.status = 2)), 2), 0) As 'PC_Aguardando Liberacao',
  IfNull(round((Select Sum(a4.qtde - IfNull(a4.qtdeAtendida, 0)) As
    quantidadecompra From itempedidocompra a4
  Where (a4.idProduto = p.id) And (a4.status In (3, 2, 4))), 2), 0) As 'PC',
  Cast(Str_To_Date(um.dataentrada, '%d/%m/%Y') As DATE) As 'Ultima Entrada',
  Cast(Str_To_Date(um.datapedidocompra, '%d/%m/%Y') As DATE) As
  'Data Ultimo Pedido',
  um.quantidade As 'Qtde Ult Compra',
  um.valorunitario As 'Custo Unitario Compra',
  um.idFornecedor As 'IDFornecedor',
  um.nomefornecedor As 'Ultimo Fornecedor',
  Coalesce(cm.ConsumoMedio, 0) As 'Consumo Medio',
  Coalesce(cm.divisao, 0) As 'Qtd Meses',
  sauc.saldoSetorInicial As 'Saldo em Estoque Antes UE',
  o.observacoes As 'Observacoes SC',
  (Coalesce(emp.qtdempenhada, 0)
    + Case When emp.idprod Is Null Then Coalesce(empd.saldo, 0) Else 0 End) As 'Qtde Empenhada',
  nc.opcao As 'Nome Coleta',
  ds.opcao As 'Dia da Semana',
  Coalesce(ic.opcao, 'Sem Definição') As 'Item Crítico',
  Coalesce(cr.opcao, 'Sem Definição') As 'Compra Recorrente',
  coalesce(agpag.quantidade,0) as 'Pré Compra',
  Coalesce(preent.quantidade, 0) As 'Pré Entrada'
From
  produto p
  Left Join
  unidademedida umed On p.idUnidadeMedida = umed.id
  Left Join
  tipoproduto tp On p.idTipoProduto = tp.id
  Left Join
  grupoproduto gp On p.idGrupoProduto = gp.id
  Left Join
  familiaproduto fp On p.idFamiliaProduto = fp.id
${SQL_JOIN_SALDO_CONSULTA}
  Left Join
  (SELECT 
    b.idProduto,
    c.ids_item_documento_estoque,
    c.ids_item_pedido_compra,
    c.quantidade,
    c.idprod,
    (c.valorunitario +  COALESCE(c.valorunitario*(t.aliquotaIPI/100),0)) as valorunitario ,
    c.dataentrada,
    c.datapedidocompra,
    CAST(SUBSTRING_INDEX(c.idfornecedor, ',', 1) AS UNSIGNED) AS idfornecedor,
    c.nomefornecedor,
    CAST(SUBSTRING_INDEX(c.ids_item_documento_estoque, ',', -1) AS UNSIGNED)  AS idult,
    t.aliquotaIPI,
    COALESCE(c.valorunitario*(t.aliquotaIPI/100),0) as valorIPi
FROM (
    /* Última data (de emissão do pedido de compra) por produto */
    SELECT 
        b2.idProduto,
        DATE(MAX(de.dataEntrada)) AS dataMaxima
    FROM itemdocumentoestoque_itempedidocompra a2
    LEFT JOIN itemdocumentoestoque b2 ON a2.idItemDocumentoEstoque = b2.id
    LEFT JOIN itempedidocompra ipc2 ON ipc2.id = a2.idItemPedidoCompra
    LEFT JOIN pedidocompra pc2 ON pc2.id = ipc2.idPedidoCompra
    left join documentoestoque de on de.id = b2.idDocumentoEstoque
     where de.idTipoMovimentacao in (11,111,112,113,114,115,116,122)
    GROUP BY b2.idProduto
) AS b
LEFT JOIN (
    SELECT
	c.idProduto AS idprod,
	DATE(d.dataEmissao) AS data_pedido,
	f.dataEntrada as data_entrada,
	ROUND(SUM(a.qtde), 2) AS quantidade,
	ROUND(ANY_VALUE(e.valorUnitario), 2) AS valorunitario,
	DATE_FORMAT(MAX(f.dataEntrada), "%d/%m/%Y") AS dataentrada,
	DATE_FORMAT(d.dataEmissao, "%d/%m/%Y") AS datapedidocompra,
	GROUP_CONCAT(DISTINCT a.idItemDocumentoEstoque ORDER BY a.idItemDocumentoEstoque) AS ids_item_documento_estoque,
	GROUP_CONCAT(DISTINCT a.idItemPedidoCompra ORDER BY a.idItemPedidoCompra) AS ids_item_pedido_compra,
	GROUP_CONCAT(DISTINCT h.id ORDER BY h.id) AS idfornecedor,
	GROUP_CONCAT(DISTINCT h.nome ORDER BY h.nome SEPARATOR ' | ') AS nomefornecedor
FROM
	itemdocumentoestoque_itempedidocompra a
LEFT JOIN movimentacaoproducao b ON a.idItemDocumentoEstoque = b.id
LEFT JOIN itempedidocompra c ON a.idItemPedidoCompra = c.id
LEFT JOIN pedidocompra d ON c.idPedidoCompra = d.id
LEFT JOIN itemdocumentoestoque e ON a.idItemDocumentoEstoque = e.id
LEFT JOIN documentoestoque f ON e.idDocumentoEstoque = f.id
LEFT JOIN produto g ON c.idProduto = g.id
LEFT JOIN pessoa h ON f.idParceiro = h.id 
 where f.idTipoMovimentacao in (11,111,112,113,114,115,116,122)
GROUP BY c.idProduto, DATE(f.dataEntrada)
) AS c
    ON b.idProduto = c.idprod 
   AND b.dataMaxima = date(c.data_entrada)
   left join tributacao t on t.idItemDocumentoEstoque =  CAST(SUBSTRING_INDEX(c.ids_item_documento_estoque, ',', -1) AS UNSIGNED)) um
    On um.idProduto = p.id
  Left Join
  (Select a.idProduto As idProduto,
    c.nome As nome,
    CurDate() As hoje,
    AddDate(CurDate(), -180) As datareferencia,
    da.primeiraentrada,
    a.data,
    DateDiff(CurDate(), da.primeiraentrada) As totaldias,
    Case When DateDiff(CurDate(), a.data) > 180 Then 180
      Else DateDiff(CurDate(), a.data) End As maxdias,
    Case When DateDiff(CurDate(), da.primeiraentrada) > 180 Then 180 Else (Case
        When DateDiff(CurDate(), a.data) > 180 Then 180
        Else DateDiff(CurDate(), a.data) End) End As divisao,
    Sum(a.qtde) As qtd,
    round((Sum(a.qtde) / Case
      When DateDiff(CurDate(), da.primeiraentrada) > 180 Then 180 Else (Case
        When DateDiff(CurDate(), a.data) > 180 Then 180
        Else DateDiff(CurDate(), a.data) End) End) * 30, 0) As ConsumoMedio
  From movimentacaoproducao a
    Left Join tipomovimentacao b On a.idTipoMovimentacao = b.id
    Left Join produto c On a.idProduto = c.id
    Left Join (Select a.idProduto As idProduto,
      c.nome As nome,
      a.data As primeiraentrada
    From movimentacaoproducao a
      Left Join tipomovimentacao b On a.idTipoMovimentacao = b.id
      Left Join produto c On a.idProduto = c.id
    Where (a.idTipoMovimentacao In (50, 77, 18)) And
      (a.idSetorEstoqueSaida In (2, 19)) And (b.natureza In (2, 6))
    Group By a.idProduto, a.idSetorEstoqueSaida) da On da.idProduto = a.idProduto
  Where (a.data > (Select Date_Sub(d.datafinal, Interval DayOfMonth(d.datafinal)
      - 1 Day) From (Select CurDate(),
        Date_Add(CurDate(), Interval -6 Month) As datafinal) d)) And
    (a.idTipoMovimentacao In (50, 77, 18)) And (a.idSetorEstoqueSaida In (2,
    19)) And (b.natureza In (2, 6))
  Group By a.idProduto) cm On p.id = cm.idProduto
  Left Join
  (Select ud.idProduto,
    ud.nome,
    sauc.saldoSetorInicial
  From (Select sep.idProduto,
      p.nome,
      Max(sep.id) As maxid
    From saldoestoque_produto sep
      Left Join movimentacaoproducao mp On sep.idMovimentacao = mp.id
      Left Join produto p On p.id = sep.idProduto
    Where (sep.idSetorEstoque In (2, 19)) And (mp.idTipoMovimentacao In (11, 51,
      111, 112, 113, 114, 115, 116))
    Group By sep.idProduto) ud
    Left Join (Select sep.id,
      sep.idProduto,
      sep.dataMovimentacao,
      sep.saldoSetorInicial,
      sep.idMovimentacao
    From saldoestoque_produto sep
      Left Join movimentacaoproducao mp On sep.idMovimentacao = mp.id
    Where (sep.idSetorEstoque In (2, 19)) And (mp.idTipoMovimentacao In (11, 51,
      111, 112, 113, 114, 115, 116))
    Order By sep.idProduto) sauc On ud.maxid = sauc.id) sauc On p.id =
    sauc.idProduto
  Left Join
  (Select pq.idProdutoComponente As idprod,
    (Greatest(0,
      Sum(Coalesce(pq.qtdeNecessaria, 0) * Coalesce(pab.saldo, 0)) -
      Sum(Coalesce(pq.qtdeNecessaria, 0) * Coalesce(ec.saldoestoque, 0))
    ) + Coalesce(pac.saldo, 0)) As qtdempenhada
  From (Select ft.idprodutopai,
      Coalesce(Coalesce(Coalesce(Coalesce(ft.idcomponente5, ft.idcomponente4),
      ft.idcomponente3), ft.idcomponente2), ft.idcomponente1) As
      idProdutoComponente,
      round((ft.qtd1 * ft.qtd2 * ft.qtd3 * ft.qtd4 * ft.qtd5), 5) As
      qtdeNecessaria
    From (Select
		pq.idProduto As idprodutopai,
		pp.nome As codigopai,
		pp.descricao As descricaopai,
		pf1.id As idcomponente1,
		pf1.nome As codigocomponente1,
		pf1.descricao As descricaocomponente1,
		tp1.nome As tipoproduto1,
		lm.nome,
		lm.descricao,
		Coalesce(Cast(Replace(pq.qtdeNecessaria, ',', '.') As Decimal(10, 5)),
    1) As qtd1,
		pfl1.id As perfiladeira1,
		tm1.opcao As tipomaterial1,
		pf2.id As idcomponente2,
		pf2.nome As codigocomponente2,
		pf2.descricao As descricaocomponente2,
		tp2.nome As tipoproduto2,
		Coalesce(Cast(Replace(pq2.qtdeNecessaria, ',', '.') As Decimal(10, 5)),
    1) As qtd2,
		pf2.id As perfiladeira2,
		tm2.opcao As tipomaterial2,
		pf3.id As idcomponente3,
		pf3.nome As codigocomponente3,
		pf3.descricao As descricaocomponente3,
		tp3.nome As tipoproduto3,
		Coalesce(Cast(Replace(pq3.qtdeNecessaria, ',', '.') As Decimal(10, 5)),
    1) As qtd3,
		pf3.id As perfiladeira3,
		tm3.opcao As tipomaterial3,
		pf4.id As idcomponente4,
		pf4.nome As codigocomponente4,
		pf4.descricao As descricaocomponente4,
		tp4.nome As tipoproduto4,
		Coalesce(Cast(Replace(pq4.qtdeNecessaria, ',', '.') As Decimal(10, 5)),
    1) As qtd4,
		pf4.id As perfiladeira4,
		tm4.opcao As tipomaterial4,
		pf5.id As idcomponente5,
		pf5.nome As codigocomponente5,
		pf5.descricao As descricaocomponente5,
		tp5.nome As tipoproduto5,
		Coalesce(Cast(Replace(pq5.qtdeNecessaria, ',', '.') As Decimal(10, 5)),
    1) As qtd5,
		pf5.id As perfiladeira5,
		tm5.opcao As tipomaterial5
	From
		produtoqtde pq
	Left Join produto pp On
		pq.idProduto = pp.id
	Left Join listamateriais lm On
		lm.id = pq.idListaMateriais
	Left Join produto pf1 On
		pq.idProdutoComponente = pf1.id
	Left Join tipoproduto tp1 On
		tp1.id = pf1.idTipoProduto
	Left Join (
		Select
			Distinct p.id
		From
			roteiroproduto r
		Left Join produto p On
			p.id = r.idProduto
		Left Join operacaoroteiroproduto o On
			o.idRoteiroProduto = r.id
		Left Join recursohabilitadoroteiroproduto rhrp
        On
			rhrp.idOperacaoRoteiroProduto = o.id
		Left Join recurso re On
			re.id = rhrp.idRecurso
		Left Join tipoproduto tp On
			tp.id = p.idTipoProduto
		Where
			(r.ativo = 1)
				And (tp.nome = 'Produto em processo'
					Or
        tp.nome = 'Produto intermediário')
				And (p.ativo = 1)
					And
      (re.id In (1, 4, 46, 124, 123))) pfl1 On
		pfl1.id = pf1.id
	Left Join (
		Select
			apv.idProduto,
			alo.opcao
		From
			atributoprodutovalor apv
		Left Join atributolistaopcao alo On
			alo.id = apv.idListaOpcao
		Where
			apv.idAtributo = 540) tm1 On
		tm1.idProduto = pf1.id
	Left Join produtoqtde pq2 On
		pq.idProdutoComponente = pq2.idProduto
	Left Join listamateriais lm2 On
		lm2.id = pq2.idListaMateriais
	Left Join produto pf2 On
		pq2.idProdutoComponente = pf2.id
	Left Join tipoproduto tp2 On
		tp2.id = pf2.idTipoProduto
	Left Join (
		Select
			Distinct p.id
		From
			roteiroproduto r
		Left Join produto p On
			p.id = r.idProduto
		Left Join operacaoroteiroproduto o On
			o.idRoteiroProduto = r.id
		Left Join recursohabilitadoroteiroproduto rhrp
        On
			rhrp.idOperacaoRoteiroProduto = o.id
		Left Join recurso re On
			re.id = rhrp.idRecurso
		Left Join tipoproduto tp On
			tp.id = p.idTipoProduto
		Where
			(r.ativo = 1)
				And (tp.nome = 'Produto em processo'
					Or
        tp.nome = 'Produto intermediário')
				And (p.ativo = 1)
					And
      (re.id In (1, 4, 46, 124, 123))) pfl2 On
		pfl2.id = pf2.id
	Left Join (
		Select
			apv.idProduto,
			alo.opcao
		From
			atributoprodutovalor apv
		Left Join atributolistaopcao alo On
			alo.id = apv.idListaOpcao
		Where
			apv.idAtributo = 540) tm2 On
		tm2.idProduto = pf2.id
	Left Join produtoqtde pq3 On
		pq2.idProdutoComponente = pq3.idProduto
	Left Join listamateriais lm3 On
		lm3.id = pq3.idListaMateriais
	Left Join produto pf3 On
		pq3.idProdutoComponente = pf3.id
	Left Join tipoproduto tp3 On
		tp3.id = pf3.idTipoProduto
	Left Join (
		Select
			Distinct p.id
		From
			roteiroproduto r
		Left Join produto p On
			p.id = r.idProduto
		Left Join operacaoroteiroproduto o On
			o.idRoteiroProduto = r.id
		Left Join recursohabilitadoroteiroproduto rhrp
        On
			rhrp.idOperacaoRoteiroProduto = o.id
		Left Join recurso re On
			re.id = rhrp.idRecurso
		Left Join tipoproduto tp On
			tp.id = p.idTipoProduto
		Where
			(r.ativo = 1)
				And (tp.nome = 'Produto em processo'
					Or
        tp.nome = 'Produto intermediário')
				And (p.ativo = 1)
					And
      (re.id In (1, 4, 46, 124, 123))) pfl3 On
		pfl3.id = pf3.id
	Left Join (
		Select
			apv.idProduto,
			alo.opcao
		From
			atributoprodutovalor apv
		Left Join atributolistaopcao alo On
			alo.id = apv.idListaOpcao
		Where
			apv.idAtributo = 540) tm3 On
		tm3.idProduto = pf3.id
	Left Join produtoqtde pq4 On
		pq3.idProdutoComponente = pq4.idProduto
	Left Join listamateriais lm4 On
		lm4.id = pq4.idListaMateriais
	Left Join produto pf4 On
		pq4.idProdutoComponente = pf4.id
	Left Join tipoproduto tp4 On
		tp4.id = pf4.idTipoProduto
	Left Join (
		Select
			Distinct p.id
		From
			roteiroproduto r
		Left Join produto p On
			p.id = r.idProduto
		Left Join operacaoroteiroproduto o On
			o.idRoteiroProduto = r.id
		Left Join recursohabilitadoroteiroproduto rhrp
        On
			rhrp.idOperacaoRoteiroProduto = o.id
		Left Join recurso re On
			re.id = rhrp.idRecurso
		Left Join tipoproduto tp On
			tp.id = p.idTipoProduto
		Where
			(r.ativo = 1)
				And (tp.nome = 'Produto em processo'
					Or
        tp.nome = 'Produto intermediário')
				And (p.ativo = 1)
					And
      (re.id In (1, 4, 46, 124, 123))) pfl4 On
		pfl4.id = pf4.id
	Left Join (
		Select
			apv.idProduto,
			alo.opcao
		From
			atributoprodutovalor apv
		Left Join atributolistaopcao alo On
			alo.id = apv.idListaOpcao
		Where
			apv.idAtributo = 540) tm4 On
		tm4.idProduto = pf4.id
	Left Join produtoqtde pq5 On
		pq4.idProdutoComponente = pq5.idProduto
	Left Join listamateriais lm5 On
		lm5.id = pq5.idListaMateriais
	Left Join produto pf5 On
		pq5.idProdutoComponente = pf5.id
	Left Join tipoproduto tp5 On
		tp5.id = pf5.idTipoProduto
	Left Join (
		Select
			Distinct p.id
		From
			roteiroproduto r
		Left Join produto p On
			p.id = r.idProduto
		Left Join operacaoroteiroproduto o On
			o.idRoteiroProduto = r.id
		Left Join recursohabilitadoroteiroproduto rhrp
        On
			rhrp.idOperacaoRoteiroProduto = o.id
		Left Join recurso re On
			re.id = rhrp.idRecurso
		Left Join tipoproduto tp On
			tp.id = p.idTipoProduto
		Where
			(r.ativo = 1)
				And (tp.nome = 'Produto em processo'
					Or
        tp.nome = 'Produto intermediário')
				And (p.ativo = 1)
					And
      (re.id In (1, 4, 46, 124, 123))) pfl5 On
		pfl5.id = pf5.id
	Left Join (
		Select
			apv.idProduto,
			alo.opcao
		From
			atributoprodutovalor apv
		Left Join atributolistaopcao alo On
			alo.id = apv.idListaOpcao
		Where
			apv.idAtributo = 540) tm5 On
		tm5.idProduto = pf5.id
	Where
		(lm.descricao LIKE 'Lista%Produ__o' OR lm.descricao LIKE 'Lista%Precifica__o' or lm.descricao LIKE 'Lista%Parci%' ) AND
		(lm.padrao = 1) AND
		(pp.idTipoProduto In (8, 15))
		And (Coalesce(lm.ativo, 1) = 1)
		And
    (Coalesce(lm.padrao, 1) = 1)
		And (Coalesce(lm.discriminador, 'Original') =
    'Original')
		And (Coalesce(lm2.ativo, 1) = 1)
		And (Coalesce(lm2.padrao, 1) =
    1)
		And (Coalesce(lm2.discriminador, 'Original') = 'Original')
		And
    (Coalesce(lm3.ativo, 1) = 1)
		And (Coalesce(lm3.padrao, 1) = 1)
		And
    (Coalesce(lm3.discriminador, 'Original') = 'Original')
		And
    (Coalesce(lm4.ativo, 1) = 1)
		And (Coalesce(lm4.padrao, 1) = 1)
		And (Coalesce(lm4.discriminador, 'Original') = 'Original')
		And
    (Coalesce(lm5.ativo, 1) = 1)
		And (Coalesce(lm5.padrao, 1) = 1)
		And
    (Coalesce(lm5.discriminador, 'Original') = 'Original')
		And (pp.ativo = 1)
		And ((Case
			When (tp1.nome Is Not Null
				Or tp1.nome Is Null) Then 1
			When ((pfl1.id Is Null
				And (tp1.nome = 'Produto em processo'
					Or
      tp1.nome = 'Produto intermediário'))
			And ((pf2.id Is Not Null)
				And
      (tp2.nome = 'Produto em processo'
					Or tp2.nome = 'Produto intermediário'))
			Or ((pf3.id Is Not Null)
				And (tp3.nome = 'Produto em processo'
					Or
      tp3.nome = 'Produto intermediário'))
			Or
      ((pf4.id Is Not Null)
				And (tp2.nome = 'Produto em processo'
					Or
      tp4.nome = 'Produto intermediário'))
			Or
      ((pf5.id Is Not Null)
				And (tp2.nome = 'Produto em processo'
					Or
      tp5.nome = 'Produto intermediário'))) Then 1
			Else 0
		End) = 1)) ft
      Left Join produto pum
        On pum.id = Coalesce(Coalesce(Coalesce(Coalesce(ft.idcomponente5,
        ft.idcomponente4), ft.idcomponente3), ft.idcomponente2),
        ft.idcomponente1)
      Left Join unidademedida u On u.id = pum.idUnidadeMedida
      Left Join produto pp On pp.id = ft.idprodutopai
      Left Join unidademedida up On up.id = pp.idUnidadeMedida
      Left Join (Select apv.idProduto,
        alo.opcao
      From atributoprodutovalor apv
        Left Join atributolistaopcao alo On alo.id = apv.idListaOpcao
      Where apv.idAtributo = 540) t
        On (Coalesce(Coalesce(Coalesce(Coalesce(ft.idcomponente5,
        ft.idcomponente4), ft.idcomponente3), ft.idcomponente2),
        ft.idcomponente1)) = t.idProduto) pq
    Left Join (Select p.id,
      Sum(If((ip.status In (5, 4, 6)), 0, (If((ip.qtde >= ip.qtdeAtendida),
      (ip.qtde - ip.qtdeAtendida), 0) + IfNull((Select Sum(ide.qtde)
      From itemdocumentoestoque ide, itemdocumentoestoque_itempedidovenda ideipv
      Where (ide.idItemOrigemDevolucao = ideipv.idItemDocumentoEstoque) And
        (ideipv.idItemPedidoVenda = ip.id)), 0)))) As saldo
    From itempedido ip
    left join pedido pd on pd.id = ip.idPedido
      Left Join produto p On p.id = ip.idProduto
    Where ip.status In (2, 3) and pd.idTipoPedido <> 5
    Group By p.id) pab On pab.id = pq.idprodutopai
    Left Join (Select p.id,
      Sum(If((ip.status In (5, 4, 6)), 0, (If((ip.qtde >= ip.qtdeAtendida),
      (ip.qtde - ip.qtdeAtendida), 0) + IfNull((Select Sum(ide.qtde)
      From itemdocumentoestoque ide, itemdocumentoestoque_itempedidovenda ideipv
      Where (ide.idItemOrigemDevolucao = ideipv.idItemDocumentoEstoque) And
        (ideipv.idItemPedidoVenda = ip.id)), 0)))) As saldo
    From itempedido ip
      Left Join produto p On p.id = ip.idProduto
      left join pedido pd on pd.id = ip.idPedido
    Where ip.status In (2, 3) and pd.idTipoPedido <> 5
    Group By p.id) pac On pac.id = pq.idProdutoComponente
    Left Join (Select p.id,
      IfNull(If(ssf.saldoSetorFinal <= 0, 0, ssf.saldoSetorFinal),
      0) As saldoestoque
    From produto p
      Left Join (WITH ultimos_saldos AS (
    SELECT 
        sep.id,
        sep.idProduto,
        p.nome AS cod,
        p.descricao,
        case when p.ativo = 1 then 'Ativo' else 'Inativo' end as ativo,
        tp.nome as tipoProduto,
        sep.idSetorEstoque,
        sep.idEmpresa,
        sep.dataMovimentacao,
        CASE 
            WHEN sep.saldoSetorInicial <= 0 THEN 0 
            ELSE sep.saldoSetorFinal 
        END AS saldoFinal,
        sep.qtdeEntrada,
        sep.qtdeSaida,
        sep.saldoSetorFinal AS saldoSetorFinalRaw,
        sep.idMovimentacao,
        tm.nome,
        ROW_NUMBER() OVER (
            PARTITION BY sep.idProduto, sep.idSetorEstoque
            ORDER BY sep.dataMovimentacao DESC, sep.id DESC
        ) AS rn
    FROM saldoestoque_produto sep 
    LEFT JOIN setorestoque se ON se.id = sep.idSetorEstoque
    LEFT JOIN produto p       ON p.id = sep.idProduto
    LEFT JOIN movimentacaoproducao mp ON mp.id = sep.idMovimentacao
    LEFT JOIN tipomovimentacao tm ON tm.id = mp.idTipoMovimentacao 
    left join tipoproduto tp on tp.id = p.idTipoProduto
    WHERE sep.idSetorEstoque in (5,24)
    and tp.id in (8,15) and p.ativo = 1
      AND se.idEmpresa = 1
)
SELECT
idProduto,
    cod AS nome,
    descricao,
    ativo,
    tipoProduto,
    case when SUM(saldoSetorFinalRaw) <= 0 then 0 else SUM(saldoSetorFinalRaw) end AS saldoSetorFinal
FROM ultimos_saldos
WHERE rn = 1
GROUP BY idProduto, cod) ssf On ssf.idProduto = p.id
      Left Join tipoproduto tp On tp.id = p.idTipoProduto
    Where (tp.id In (8, 15)) And (p.ativo = 1)) ec On ec.id = pq.idprodutopai
  Where ((Coalesce(pq.qtdeNecessaria, 0) * Coalesce(pab.saldo, 0)) > 0
    Or (Coalesce(pq.qtdeNecessaria, 0) * Coalesce(ec.saldoestoque, 0)) > 0
    Or (Coalesce(pac.saldo, 0) > 0))
  Group By pq.idProdutoComponente) emp On emp.idprod = p.id
  Left Join
  (Select p.id As idprod,
    Sum(If((ip.status In (5, 4, 6)), 0, (If((ip.qtde >= ip.qtdeAtendida),
    (ip.qtde - ip.qtdeAtendida), 0) + IfNull((Select Sum(ide.qtde)
    From itemdocumentoestoque ide, itemdocumentoestoque_itempedidovenda ideipv
    Where (ide.idItemOrigemDevolucao = ideipv.idItemDocumentoEstoque) And
      (ideipv.idItemPedidoVenda = ip.id)), 0)))) As saldo
  From itempedido ip
    Left Join produto p On p.id = ip.idProduto
    left join pedido pd on pd.id = ip.idPedido
  Where ip.status In (2, 3) and pd.idTipoPedido <> 5
  Group By p.id) empd On empd.idprod = p.id
  Left Join
  (Select apv.idProduto,
    apv.idAtributo,
    alo.opcao,
    apv.idListaOpcao
  From atributoprodutovalor apv
    Left Join atributolistaopcao alo On alo.id = apv.idListaOpcao
  Where apv.idAtributo = 650) nc On nc.idProduto = p.id
  Left Join
  (Select apv.idProduto,
    apv.idAtributo,
    alo.opcao,
    apv.idListaOpcao
  From atributoprodutovalor apv
    Left Join atributolistaopcao alo On alo.id = apv.idListaOpcao
  Where apv.idAtributo = 651) ds On ds.idProduto = p.id
  Left Join
  (Select apv.idProduto,
    alo.opcao
  From atributoprodutovalor apv
    Left Join atributolistaopcao alo On alo.id = apv.idListaOpcao
  Where apv.idAtributo = ${NOMUS_ATRIBUTO_ITEM_CRITICO}) ic On ic.idProduto = p.id
  Left Join
  (Select apv.idProduto,
    alo.opcao
  From atributoprodutovalor apv
    Left Join atributolistaopcao alo On alo.id = apv.idListaOpcao
  Where apv.idAtributo = ${NOMUS_ATRIBUTO_COMPRA_RECORRENTE}) cr On cr.idProduto = p.id
  Left Join
  (Select 
a3.id,
a3.idUsuario,
a3.idProduto,
    (a3.quantidade) - Coalesce(Sum(scipc.qtdeAtendida), 0) As
    quantidadesolicitada,
    a3.dataEmissao,
    a3.dataNecessidade 
  From solicitacaocompra a3
    Left Join solicitacaocompraitempedidocompra scipc
      On a3.id = scipc.idSolicitacaoCompra
  Where (a3.status In (2, 6)) And (a3.lixeira Is Null)
  Group By a3.id ) sco On sco.idProduto = p.id
   Left Join
  (Select sc.id,
    sc.idProduto,
    Upper(sc.observacoes) As observacoes
  From solicitacaocompra sc
  Where (sc.status In (6, 2)) And (sc.lixeira Is Null)
  Group By sc.idProduto, sc.id
  Order By sc.idProduto
  ) o On o.id = sco.id
  Left Join
  (Select sc.id,
    sc.idProduto,
    sc.quantidade,
    p.nome,
    sc.dataEmissao,
    sc.status,
    If(sc.status = 1, 'Encerrada', If(sc.status = 2, 'Atendida parcialmente',
    If(sc.status = 3, 'Confirmada', If(sc.status = 4, 'Cancelada',
    If(sc.status = 5, 'Planejada', If(sc.status = 6, 'Liberada', 'Avaliar'))))))
    As statusnome
  From solicitacaocompra sc
    Left Join produto p On p.id = sc.idProduto
  Where (sc.dataEmissao = (Select Max(solicitacaocompra.dataEmissao)
    From solicitacaocompra
    Where (solicitacaocompra.idProduto = sc.idProduto) And
      (solicitacaocompra.status In (2, 6)))) And (sc.status In (2, 6))) dtsco
    On dtsco.id = sco.id
    left JOIN
    (select
icc.idProduto,
p.nome,
sum(icc.qtde) as quantidade
from itemcotacaocompra icc
left join cotacaocompra cc on cc.id = icc.idCotacaoCompra
left join produto p on p.id = icc.idProduto
where cc.status in (1, 2, 3)
group by
icc.idProduto,
p.nome) agpag on agpag.idproduto = p.id
  Left Join (
${SQL_PRE_ENTRADA_QTDE_POR_PRODUTO}
  ) preent On preent.idProduto = p.id
  left join usuario u on u.id = sco.idUsuario
Where
  (p.idTipoProduto In (5, 13, 14, 6, 10, 16, 21, 22))
`.trim();

/**
 * Consulta usada pelo gestor ao montar a grade (GET precos / Nomus): igual à BASE, mas sem o join
 * pesado de empenho (BOM/listas). `Qtde Empenhada` vem como 0 — troca latência por precisão nesse campo.
 * O SQL integral permanece em SQL_REGISTRO_COLETA_BASE / `_paste_nomus.sql`.
 */
function sqlRegistroColetaLeveFromBase(base: string): string {
  const withZero = base.replace(
    /  \(Coalesce\(emp\.qtdempenhada, 0\)\r?\n    \+ Case When emp\.idprod Is Null Then Coalesce\(empd\.saldo, 0\) Else 0 End\) As 'Qtde Empenhada',\r?\n/,
    "  0 As 'Qtde Empenhada',\n"
  );
  const startMarker = '\n  Left Join\n  (Select pq.idProdutoComponente As idprod,';
  const endMarker = '  Group By p.id) empd On empd.idprod = p.id\n';
  const i = withZero.indexOf(startMarker);
  const j = withZero.indexOf(endMarker);
  if (i === -1 || j === -1 || j < i) {
    throw new Error('[sqlRegistroColetaPrecos] Falha ao derivar SQL_REGISTRO_COLETA_LEVE (join emp).');
  }
  return withZero.slice(0, i) + '\n' + withZero.slice(j + endMarker.length);
}

export const SQL_REGISTRO_COLETA_LEVE = sqlRegistroColetaLeveFromBase(SQL_REGISTRO_COLETA_BASE);

/**
 * SQL da grade da coleta de preços para uma lista fechada de produtos.
 * Sem o join BOM de empenho (preenchido depois em lote) e com saldo restrito aos IDs.
 */
export function buildSqlRegistroColetaPorProdutos(idsProduto: number[]): string {
  if (!SQL_REGISTRO_COLETA_LEVE.includes(SQL_JOIN_SALDO_CONSULTA)) {
    throw new Error('[sqlRegistroColetaPrecos] SQL leve sem SQL_JOIN_SALDO_CONSULTA.');
  }
  return SQL_REGISTRO_COLETA_LEVE.replace(
    SQL_JOIN_SALDO_CONSULTA,
    sqlJoinSaldoConsultaPorProdutos(idsProduto)
  );
}

const EMP_JOIN_START = '\n  Left Join\n  (Select pq.idProdutoComponente As idprod,';
const EMP_JOIN_END = '  Group By p.id) empd On empd.idprod = p.id\n';

/** SQL de registro da coleta com join de empenho parametrizado (Ressup Almox / Não Almox). */
export function buildSqlRegistroColetaComEmpenho(
  considerarRequisicoes: boolean,
  leve = false,
  paresFundiveis: FundivelParNomus[] = []
): string {
  const base = leve ? SQL_REGISTRO_COLETA_LEVE : SQL_REGISTRO_COLETA_BASE;
  const i = base.indexOf(EMP_JOIN_START);
  const j = base.indexOf(EMP_JOIN_END);
  if (i === -1 || j === -1 || j < i) return base;
  const newJoin = buildEmpJoinSql(considerarRequisicoes, paresFundiveis);
  return base.slice(0, i) + newJoin + base.slice(j + EMP_JOIN_END.length);
}

/**
 * Realoca folha pintada (com par fundível) para o id sem pintura e aplica fator BOM.
 * Pintado deixa de ser dono de empenho; sem pintura herda a quantidade.
 */
function applyFundiveisRemapToEmpBlock(block: string, pares: FundivelParNomus[]): string {
  const mapSql = sqlFundiveisMapSubquery(pares);
  if (!mapSql) return block;

  let out = block.replace(
    '(Select pq.idProdutoComponente As idprod,',
    '(Select Coalesce(fund_emp.id_sem, pq.idProdutoComponente) As idprod,'
  );
  out = out.replace(
    /Coalesce\(pq\.qtdeNecessaria, 0\)/g,
    'Coalesce(pq.qtdeNecessaria, 0) * Coalesce(fund_emp.fator_sem, 1)'
  );
  out = out.replace(
    'pac On pac.id = pq.idProdutoComponente',
    'pac On pac.id = Coalesce(fund_emp.id_sem, pq.idProdutoComponente)'
  );
  // Join logo após o subquery `pq`, antes de pab/pac/ec (pac referencia fund_emp).
  const pqClose = ') pq\n    Left Join (Select p.id,';
  if (!out.includes(pqClose)) {
    throw new Error('[sqlRegistroColetaPrecos] Falha ao inserir mapa fundíveis no join emp.');
  }
  out = out.replace(
    pqClose,
    `) pq\n    Left Join (
    ${mapSql}
  ) fund_emp On fund_emp.id_pintado = pq.idProdutoComponente
    Left Join (Select p.id,`
  );
  out = out.replace(
    /Group By pq\.idProdutoComponente\) emp On emp\.idprod = /g,
    'Group By Coalesce(fund_emp.id_sem, pq.idProdutoComponente)) emp On emp.idprod = '
  );
  return out;
}

/**
 * Troca o piso global `Greatest(0, Σ(nec×open) − Σ(nec×estoquePA))` pelo piso por PA
 * `Σ Greatest(0, nec×open − nec×estoquePA)`. Sem isso, estoque de um PA/PI sem demanda
 * (ou com folga) abate indevidamente a necessidade de outro produto acabado — a grade
 * de Ressup/Consulta zerava o empenho enquanto a planilha de pendente componente
 * ainda mostrava centenas de unidades.
 */
const RE_EMPENHO_PISO_GLOBAL =
  /\(Greatest\(0,\r?\n\s*Sum\(Coalesce\(pq\.qtdeNecessaria, 0\) \* Coalesce\(pab\.saldo, 0\)\) -\r?\n\s*Sum\(Coalesce\(pq\.qtdeNecessaria, 0\) \* Coalesce\(ec\.saldoestoque, 0\)\)\r?\n\s*\) \+ Coalesce\(pac\.saldo, 0\)\)/;

const SQL_EMPENHO_PISO_POR_PA = `(Sum(Greatest(0,
      (Coalesce(pq.qtdeNecessaria, 0) * Coalesce(pab.saldo, 0)) -
      (Coalesce(pq.qtdeNecessaria, 0) * Coalesce(ec.saldoestoque, 0))
    )) + Coalesce(pac.saldo, 0))`;

/**
 * Consulta de Estoque: pai de Gôndolas ou Porta Paletes não tem estoque controlado.
 * A demanda desse pai entra pelo bruto; os demais pais seguem o piso por PA.
 */
const SQL_PAI_GONDOLA_OU_PORTA_PALETE = `Exists (
      Select 1
      From atributoprodutovalor apv_g
      Left Join atributolistaopcao alo_g On alo_g.id = apv_g.idListaOpcao
      Where apv_g.idProduto = pq.idprodutopai
        And apv_g.idAtributo = 679
        And (
          alo_g.opcao Like '%gondol%'
          Or (alo_g.opcao Like '%porta%' And alo_g.opcao Like '%palet%')
        )
    )`;

const SQL_EMPENHO_PISO_POR_PA_CONSULTA = `(Sum(
      Case When ${SQL_PAI_GONDOLA_OU_PORTA_PALETE} Then
        (Coalesce(pq.qtdeNecessaria, 0) * Coalesce(pab.saldo, 0))
      Else Greatest(0,
        (Coalesce(pq.qtdeNecessaria, 0) * Coalesce(pab.saldo, 0)) -
        (Coalesce(pq.qtdeNecessaria, 0) * Coalesce(ec.saldoestoque, 0))
      ) End
    ) + Coalesce(pac.saldo, 0))`;

function aplicarSemAbatimentoGondolaNoBlocoEmp(block: string): string {
  const out = block.replace(SQL_EMPENHO_PISO_POR_PA, SQL_EMPENHO_PISO_POR_PA_CONSULTA);
  if (out === block) {
    throw new Error(
      '[sqlRegistroColetaPrecos] Falha ao montar SQL de empenho: consulta de estoque sem abater estoque de gôndola e porta-palete.'
    );
  }
  return out;
}

function aplicarPisoPorPaNoBlocoEmp(block: string): string {
  return replaceEmpenhoOuFalhar(
    block,
    RE_EMPENHO_PISO_GLOBAL,
    SQL_EMPENHO_PISO_POR_PA,
    'piso por produto acabado no abatimento de estoque em PA'
  );
}

/**
 * Bloco LEFT JOIN de empenho (BOM + venda direta) extraído da SQL base.
 * @param considerarRequisicoes quando true, inclui pedidos com attr. Requisitado (313) = Sim
 * @param paresFundiveis pares pintado→sem; pintado não agrega, demanda vai ao sem pintura
 */
export function buildEmpJoinSql(
  considerarRequisicoes: boolean,
  paresFundiveis: FundivelParNomus[] = []
): string {
  const i = SQL_REGISTRO_COLETA_BASE.indexOf(EMP_JOIN_START);
  const j = SQL_REGISTRO_COLETA_BASE.indexOf(EMP_JOIN_END);
  if (i === -1 || j === -1 || j < i) {
    throw new Error('[sqlRegistroColetaPrecos] Falha ao extrair join emp.');
  }
  let block = SQL_REGISTRO_COLETA_BASE.slice(i, j + EMP_JOIN_END.length);
  // PD Estoque (tipo 5) sempre entra — remove filtro legado por idTipoPedido.
  block = block.replace(/\s+and\s+pd\.idTipoPedido\s*<>\s*5/gi, '');
  const reqFilter = sqlFiltroRequisicoesEmpenho(considerarRequisicoes);
  if (reqFilter) {
    block = block.replace(/Where ip\.status In \(2, 3\)/gi, `Where ip.status In (2, 3)${reqFilter}`);
  }
  // Piso por PA antes do remap de fundíveis (que reescreve Coalesce(pq.qtdeNecessaria)).
  block = aplicarPisoPorPaNoBlocoEmp(block);
  return applyFundiveisRemapToEmpBlock(block, paresFundiveis);
}

/** Empenho Ressup Não Almox: abate PA via explosão BOM (setor 5), não estoque ec por PA. */
export function buildEmpJoinSqlNaoAlmox(
  considerarRequisicoes: boolean,
  saldoPaExplosaoScalarSql: string,
  paresFundiveis: FundivelParNomus[] = []
): string {
  let block = buildEmpJoinSql(considerarRequisicoes, paresFundiveis);
  const qtdeNec =
    paresFundiveis.length > 0
      ? 'Coalesce(pq.qtdeNecessaria, 0) * Coalesce(fund_emp.fator_sem, 1)'
      : 'Coalesce(pq.qtdeNecessaria, 0)';
  // Abatimento por explosão (escalar único): bruto BOM − estoque equivalente no setor PA.
  block = replaceEmpenhoOuFalhar(
    block,
    /\(Sum\(Greatest\(0,\s*\([\s\S]*?ec\.saldoestoque, 0\)\)\s*\)\) \+ Coalesce\(pac\.saldo, 0\)\)/i,
    `(Greatest(0, Sum(${qtdeNec} * Coalesce(pab.saldo, 0)) - Coalesce((${saldoPaExplosaoScalarSql}), 0)) + Max(Coalesce(pac.saldo, 0)))`,
    'abatimento por explosão PA (Ressup Não Almox)'
  );
  return block;
}

/**
 * Detalhe (analítico) do empenho das telas de Ressup, por produto componente.
 *
 * Reutiliza EXATAMENTE os mesmos blocos do join `emp` da grade (explosão de BOM +
 * `pab` pedidos em aberto do PA + `ec` estoque de PA setores 5/24 + `pac` venda direta),
 * apenas trocando o SELECT agregado por linhas por produto acabado (PA). Assim o total do
 * modal (Σ net + venda direta) é IGUAL ao valor da grade por construção (mesma regra/abatimento).
 *
 * Parâmetro de bind: `idProdutoComponente` (1x).
 */
export function buildEmpenhoRessupDetalheSql(
  considerarRequisicoes: boolean,
  paresFundiveis: FundivelParNomus[] = []
): string {
  const block = buildEmpJoinSql(considerarRequisicoes, paresFundiveis);
  const fromMarker = '\n  From (Select ft.idprodutopai,';
  // Where pode ter qtdeNec reescrito por fundíveis (* fator_sem).
  const whereRe = /\n  Where \(\(/;
  const fi = block.indexOf(fromMarker);
  const wiMatch = whereRe.exec(block.slice(fi >= 0 ? fi : 0));
  const wi = wiMatch && fi >= 0 ? fi + (wiMatch.index ?? 0) : -1;
  if (fi === -1 || wi === -1 || wi < fi) {
    throw new Error('[sqlRegistroColetaPrecos] Falha ao montar detalhe de empenho Ressup.');
  }
  const fromPart = block.slice(fi, wi);
  const qtdeNecExpr =
    paresFundiveis.length > 0
      ? 'Coalesce(pq.qtdeNecessaria, 0) * Coalesce(fund_emp.fator_sem, 1)'
      : 'Coalesce(pq.qtdeNecessaria, 0)';
  // Contribuição líquida por PA — mesma regra da grade (piso por produto acabado).
  const netExpr =
    `(Case When ((${qtdeNecExpr} * Coalesce(pab.saldo, 0)) - ` +
    `(${qtdeNecExpr} * Coalesce(ec.saldoestoque, 0))) <= 0 Then 0 ` +
    `Else ((${qtdeNecExpr} * Coalesce(pab.saldo, 0)) - ` +
    `(${qtdeNecExpr} * Coalesce(ec.saldoestoque, 0))) End)`;
  const whereComp =
    paresFundiveis.length > 0
      ? 'Coalesce(fund_emp.id_sem, pq.idProdutoComponente) = ?'
      : 'pq.idProdutoComponente = ?';
  // fund_emp já entra em fromPart via applyFundiveisRemapToEmpBlock.
  return `Select
  pq.idprodutopai As idPa,
  ppai.nome As codigoPa,
  ppai.descricao As descricaoPa,
  ${qtdeNecExpr} As qtdeNecessaria,
  Coalesce(pab.saldo, 0) As pedidosPa,
  Coalesce(ec.saldoestoque, 0) As estoquePa,
  Coalesce(pac.saldo, 0) As venda_direta,
  ${netExpr} As net${fromPart}
  Left Join produto ppai On ppai.id = pq.idprodutopai
  Where ${whereComp}`;
}

/**
 * Open qty (pedidos de venda em aberto) por (produto acabado, pedido), espelhando EXATAMENTE
 * a expressão e os filtros do bloco `pab` do join `emp` — apenas quebrando por pedido.
 * Por construção, Σ por pedido de um PA == `pab.saldo` daquele PA, garantindo que o detalhe
 * por pedido some o mesmo total da grade.
 *
 * Binds: ids dos PAs (numPas vezes).
 */
export function buildRessupOpenPorPaPedidoSql(considerarRequisicoes: boolean, numPas: number): string {
  const reqFilter = sqlFiltroRequisicoesEmpenho(considerarRequisicoes);
  const ph = Array.from({ length: Math.max(0, numPas) }, () => '?').join(', ');
  return `Select
  ip.idProduto As idPa,
  pd.id As idPedido,
  pd.nome As pedido,
  Sum(If((ip.status In (5, 4, 6)), 0, (If((ip.qtde >= ip.qtdeAtendida),
    (ip.qtde - ip.qtdeAtendida), 0) + IfNull((Select Sum(ide.qtde)
    From itemdocumentoestoque ide, itemdocumentoestoque_itempedidovenda ideipv
    Where (ide.idItemOrigemDevolucao = ideipv.idItemDocumentoEstoque) And
      (ideipv.idItemPedidoVenda = ip.id)), 0)))) As saldo
From itempedido ip
  Left Join pedido pd On pd.id = ip.idPedido
Where ip.status In (2, 3)${reqFilter}
  And ip.idProduto In (${ph})
Group By ip.idProduto, pd.id, pd.nome
Having saldo > 0.0001`;
}

/**
 * Venda direta (empenho do próprio item) por pedido, espelhando EXATAMENTE a expressão/filtros
 * do bloco `pac`/`empd`. Σ por pedido == venda direta total do item. Bind: idProduto (1x).
 */
export function buildRessupDiretoPorPedidoSql(considerarRequisicoes: boolean): string {
  const reqFilter = sqlFiltroRequisicoesEmpenho(considerarRequisicoes);
  return `Select
  pd.id As idPedido,
  pd.nome As pedido,
  Sum(If((ip.status In (5, 4, 6)), 0, (If((ip.qtde >= ip.qtdeAtendida),
    (ip.qtde - ip.qtdeAtendida), 0) + IfNull((Select Sum(ide.qtde)
    From itemdocumentoestoque ide, itemdocumentoestoque_itempedidovenda ideipv
    Where (ide.idItemOrigemDevolucao = ideipv.idItemDocumentoEstoque) And
      (ideipv.idItemPedidoVenda = ip.id)), 0)))) As saldo
From itempedido ip
  Left Join pedido pd On pd.id = ip.idPedido
Where ip.status In (2, 3)${reqFilter}
  And ip.idProduto = ?
Group By pd.id, pd.nome
Having saldo > 0.0001`;
}

/**
 * Empenho BOM para consulta de estoque: mesma regra bruto − PA da grade Ressup.
 * Mantido como ponto de extensão do escopo; não altera empresa nem joins.
 */
export function buildEmpJoinSqlConsultaEstoque(considerarRequisicoes: boolean): string {
  return buildEmpJoinSql(considerarRequisicoes);
}

/**
 * Join de empenho BOM completo restrito aos produtos da CTE (consulta estoque).
 */
export function buildEmpJoinSqlRestricted(
  considerarRequisicoes: boolean,
  joinOnAlias = 'pf_outer.id'
): string {
  let block = buildEmpJoinSql(considerarRequisicoes);
  block = block.replace(
    /Group By pq\.idProdutoComponente\) emp On emp\.idprod = p\.id/,
    `    And pq.idProdutoComponente In (Select id From produtos_filtrados)
  Group By pq.idProdutoComponente) emp On emp.idprod = ${joinOnAlias}`
  );
  return block;
}

function buildPlaceholdersEmpenho(n: number): string {
  return Array.from({ length: Math.max(0, n) }, () => '?').join(', ');
}

/**
 * Marcadores usados na montagem dos SQLs de empenho em lote. Os binds são materializados
 * em uma única varredura da esquerda para a direita, garantindo que a ordem dos parâmetros
 * acompanhe a ordem posicional real dos `?` no SQL final (contar placeholders por regex
 * desalinha os binds quando os fragmentos são intercalados).
 */
const TOKEN_EMPENHO_PEDIDO = '--:PD:--';
const TOKEN_EMPENHO_IDS = '--:IDS:--';
const TOKEN_EMPENHO_PAIS = '--:PAIS:--';

export type SqlComParams = { sql: string; params: unknown[] };

function materializarBindsEmpenho(
  sqlComTokens: string,
  valores: { idPedido?: number; ids?: number[]; idsPais?: number[] }
): SqlComParams {
  const params: unknown[] = [];
  const sql = sqlComTokens.replace(/--:(PD|IDS|PAIS):--/g, (_m, tipo: string) => {
    if (tipo === 'PD') {
      if (valores.idPedido == null) {
        throw new Error('[sqlRegistroColetaPrecos] Bind de pedido ausente no SQL de empenho.');
      }
      params.push(valores.idPedido);
      return '?';
    }
    const lista = tipo === 'IDS' ? valores.ids : valores.idsPais;
    if (!lista || lista.length === 0) {
      throw new Error(`[sqlRegistroColetaPrecos] Bind de lista ${tipo} ausente no SQL de empenho.`);
    }
    params.push(...lista);
    return buildPlaceholdersEmpenho(lista.length);
  });
  return { sql, params };
}

/** Replace que falha alto: SQL parcialmente montado desalinha binds silenciosamente. */
function replaceEmpenhoOuFalhar(
  texto: string,
  padrao: RegExp,
  substituto: string,
  contexto: string
): string {
  const out = texto.replace(padrao, substituto);
  if (out === texto) {
    throw new Error(`[sqlRegistroColetaPrecos] Falha ao montar SQL de empenho: ${contexto}.`);
  }
  return out;
}

/**
 * Empenho líquido em lote para a grade da Consulta de Estoque.
 * Reaproveita EXATAMENTE os blocos `emp`/`empd` do Ressup (abatimento PA setores 5/24)
 * com a mesma expressão `Qtde Empenhada` da grade de coleta/ressup.
 *
 * Binds materializados na ordem posicional dos `?` (ids em 3 pontos: emp, empd e WHERE externo).
 */
export function buildEmpenhoLiquidoBatchSql(
  considerarRequisicoes: boolean,
  ids: number[],
  naoAbaterEstoqueGondola = false
): SqlComParams {
  let block = buildEmpJoinSql(considerarRequisicoes);
  if (naoAbaterEstoqueGondola) block = aplicarSemAbatimentoGondolaNoBlocoEmp(block);
  block = replaceEmpenhoOuFalhar(
    block,
    /Group By pq\.idProdutoComponente\) emp On emp\.idprod = p\.id/,
    `    And pq.idProdutoComponente In (${TOKEN_EMPENHO_IDS})
  Group By pq.idProdutoComponente) emp On emp.idprod = p.id`,
    'filtro de componentes no join emp'
  );
  block = replaceEmpenhoOuFalhar(
    block,
    /  From itempedido ip\r?\n    Left Join produto p On p\.id = ip\.idProduto\r?\n    left join pedido pd on pd\.id = ip\.idPedido\r?\n  Where ip\.status In \(2, 3\)([\s\S]*?)\r?\n  Group By p\.id\) empd On empd\.idprod = p\.id/,
    `  From itempedido ip
    Left Join produto p On p.id = ip.idProduto
    left join pedido pd on pd.id = ip.idPedido
  Where ip.status In (2, 3)$1
    And p.id In (${TOKEN_EMPENHO_IDS})
  Group By p.id) empd On empd.idprod = p.id`,
    'filtro de produtos no join empd'
  );
  return materializarBindsEmpenho(montarSelectEmpenhoLiquido(block), { ids });
}

function montarSelectEmpenhoLiquido(block: string): string {
  return `Select
  p.id As idProduto,
  Round(
    Coalesce(emp.qtdempenhada, 0)
    + Case When emp.idprod Is Null Then Coalesce(empd.saldo, 0) Else 0 End,
    2
  ) As empenho
From produto p
${block}
Where p.id In (${TOKEN_EMPENHO_IDS})`;
}

/**
 * Bloco emp/empd da Consulta de Estoque com os filtros aplicados via marcadores.
 * O piso por PA já vem de `buildEmpJoinSql`; aqui só restringe componentes / PAs do escopo.
 */
function buildBlocoEmpenhoConsultaEstoque(
  considerarRequisicoes: boolean,
  escopo: { filtroPedido?: string; porProdutoPai?: boolean; naoAbaterEstoqueGondola?: boolean }
): string {
  let block = buildEmpJoinSqlConsultaEstoque(considerarRequisicoes);
  if (escopo.naoAbaterEstoqueGondola) block = aplicarSemAbatimentoGondolaNoBlocoEmp(block);

  const filtroPai = escopo.porProdutoPai
    ? `\n    And pq.idprodutopai In (${TOKEN_EMPENHO_PAIS})`
    : '';
  block = replaceEmpenhoOuFalhar(
    block,
    /Group By pq\.idProdutoComponente\) emp On emp\.idprod = p\.id/,
    `    And pq.idProdutoComponente In (${TOKEN_EMPENHO_IDS})${filtroPai}
  Group By pq.idProdutoComponente) emp On emp.idprod = p.id`,
    'filtro de componentes no join emp (consulta estoque)'
  );

  if (escopo.porProdutoPai) {
    // Venda direta do próprio componente só entra se ele for um dos itens filtrados.
    block = replaceEmpenhoOuFalhar(
      block,
      /(\r?\n    Where ip\.status In \(2, 3\)[^\r\n]*)(\r?\n    Group By p\.id\) pac On pac\.id = pq\.idProdutoComponente)/,
      `$1\n      And p.id In (${TOKEN_EMPENHO_PAIS})$2`,
      'escopo de itens filtrados no bloco pac'
    );
  }

  block = replaceEmpenhoOuFalhar(
    block,
    /  From itempedido ip\r?\n    Left Join produto p On p\.id = ip\.idProduto\r?\n    left join pedido pd on pd\.id = ip\.idPedido\r?\n  Where ip\.status In \(2, 3\)([\s\S]*?)\r?\n  Group By p\.id\) empd On empd\.idprod = p\.id/,
    `  From itempedido ip
    Left Join produto p On p.id = ip.idProduto
    left join pedido pd on pd.id = ip.idPedido
  Where ip.status In (2, 3)$1
    And p.id In (${TOKEN_EMPENHO_IDS})${
      escopo.porProdutoPai ? `\n    And p.id In (${TOKEN_EMPENHO_PAIS})` : ''
    }
  Group By p.id) empd On empd.idprod = p.id`,
    'filtro de produtos no join empd (consulta estoque)'
  );

  if (!escopo.filtroPedido) return block;

  return replaceEmpenhoOuFalhar(
    block,
    /Where ip\.status In \(2, 3\)/gi,
    `Where ip.status In (2, 3) And ${escopo.filtroPedido}`,
    'escopo de pedidos nos blocos pab/pac/empd'
  );
}

/**
 * Empenho líquido em lote restrito a um único pedido de venda (Consulta de Estoque).
 */
export function buildEmpenhoLiquidoBatchSqlPorPedido(
  considerarRequisicoes: boolean,
  ids: number[],
  modo: 'diretos' | 'componentes',
  idPedido: number,
  naoAbaterEstoqueGondola = false
): SqlComParams {
  if (modo === 'diretos') {
    const reqFilter = sqlFiltroRequisicoesEmpenho(considerarRequisicoes);
    return materializarBindsEmpenho(
      `Select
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
  ), 2) As empenho
From itempedido ip
Inner Join pedido pd On pd.id = ip.idPedido And pd.id = ${TOKEN_EMPENHO_PEDIDO}
Where ip.status In (2, 3)${reqFilter}
  And ip.idProduto In (${TOKEN_EMPENHO_IDS})
Group By ip.idProduto`,
      { idPedido, ids }
    );
  }

  const block = buildBlocoEmpenhoConsultaEstoque(considerarRequisicoes, {
    filtroPedido: `pd.id = ${TOKEN_EMPENHO_PEDIDO}`,
    naoAbaterEstoqueGondola,
  });
  return materializarBindsEmpenho(montarSelectEmpenhoLiquido(block), { idPedido, ids });
}

/**
 * Empenho líquido em lote restrito à demanda dos produtos filtrados
 * (escopo "somente do item filtrado" do filtro por produto da Consulta de Estoque).
 */
export function buildEmpenhoLiquidoBatchSqlPorProduto(
  considerarRequisicoes: boolean,
  ids: number[],
  idsPais: number[],
  naoAbaterEstoqueGondola = false
): SqlComParams {
  const block = buildBlocoEmpenhoConsultaEstoque(considerarRequisicoes, {
    porProdutoPai: true,
    naoAbaterEstoqueGondola,
  });
  return materializarBindsEmpenho(montarSelectEmpenhoLiquido(block), { ids, idsPais });
}

/** Quantidade de proposta injetada no empenho (id de produto + qtde). Valores entram como literais numéricos. */
export type DemandaSinteticaEmpenhoSql = { idProduto: number; qtde: number };

function sqlListaDemanda(linhas: DemandaSinteticaEmpenhoSql[]): string {
  const validas = linhas.filter(
    (l) => Number.isFinite(l.idProduto) && l.idProduto > 0 && Number.isFinite(l.qtde) && l.qtde > 0
  );
  if (validas.length === 0) return 'Select 0 As idProduto, 0 As qtde Where 1 = 0';
  return validas
    .map((l) => {
      const id = Math.trunc(l.idProduto);
      const qtde = Math.round(l.qtde * 1e6) / 1e6;
      return `Select ${id} As idProduto, ${qtde} As qtde`;
    })
    .join(' Union All ');
}

function sqlJoinDemanda(alias: string, linhas: DemandaSinteticaEmpenhoSql[], onExpr: string): string {
  return `
    Left Join (
      Select idProduto, Sum(qtde) As qtde
      From (${sqlListaDemanda(linhas)}) ${alias}_src
      Group By idProduto
    ) ${alias} On ${alias}.idProduto = ${onExpr}`;
}

/**
 * Soma (ou substitui) a demanda da proposta nos blocos `pab` (PA) e `pac` (venda direta do componente).
 * `substituir` zera o pedido de venda e deixa só a proposta — piso por PA do escopo restrito.
 */
function injetarDemandaNoBlocoEmp(
  block: string,
  demandas: DemandaSinteticaEmpenhoSql[],
  substituir: boolean
): string {
  if (!block.includes('Coalesce(pab.saldo, 0)') || !block.includes('Coalesce(pac.saldo, 0)')) {
    throw new Error('[sqlRegistroColetaPrecos] Bloco emp sem pab/pac para a proposta.');
  }
  const pabExpr = substituir
    ? 'Coalesce(sim_pab.qtde, 0)'
    : '(Coalesce(pab.saldo, 0) + Coalesce(sim_pab.qtde, 0))';
  const pacExpr = substituir
    ? 'Coalesce(sim_pac.qtde, 0)'
    : '(Coalesce(pac.saldo, 0) + Coalesce(sim_pac.qtde, 0))';
  let out = block.split('Coalesce(pab.saldo, 0)').join(pabExpr);
  out = out.split('Coalesce(pac.saldo, 0)').join(pacExpr);
  const anchor = ') ec On ec.id = pq.idprodutopai';
  if (!out.includes(anchor)) {
    throw new Error('[sqlRegistroColetaPrecos] Falha ao inserir demanda da proposta no empenho.');
  }
  const joins =
    sqlJoinDemanda('sim_pab', demandas, 'pq.idprodutopai') +
    sqlJoinDemanda('sim_pac', demandas, 'pq.idProdutoComponente');
  return out.replace(anchor, `${anchor}${joins}`);
}

function blocoEmpenhoGlobalFiltrado(considerarRequisicoes: boolean): string {
  let block = buildEmpJoinSqlConsultaEstoque(considerarRequisicoes);
  block = replaceEmpenhoOuFalhar(
    block,
    /Group By pq\.idProdutoComponente\) emp On emp\.idprod = p\.id/,
    `    And pq.idProdutoComponente In (${TOKEN_EMPENHO_IDS})
  Group By pq.idProdutoComponente) emp On emp.idprod = p.id`,
    'filtro de componentes no join emp (simulador)'
  );
  block = replaceEmpenhoOuFalhar(
    block,
    /  From itempedido ip\r?\n    Left Join produto p On p\.id = ip\.idProduto\r?\n    left join pedido pd on pd\.id = ip\.idPedido\r?\n  Where ip\.status In \(2, 3\)([\s\S]*?)\r?\n  Group By p\.id\) empd On empd\.idprod = p\.id/,
    `  From itempedido ip
    Left Join produto p On p.id = ip.idProduto
    left join pedido pd on pd.id = ip.idPedido
  Where ip.status In (2, 3)$1
    And p.id In (${TOKEN_EMPENHO_IDS})
  Group By p.id) empd On empd.idprod = p.id`,
    'filtro de produtos no join empd (simulador)'
  );
  return block;
}

/**
 * Empenho líquido dos componentes no Simulador de Propostas.
 * `substituirPedidos`: só a proposta (sem pedidos do sistema). Em ambos os casos o abatimento
 * de estoque em PA usa piso por produto acabado (mesma regra da Consulta / Ressup).
 */
export function buildEmpenhoLiquidoSimuladorComponentes(
  considerarRequisicoes: boolean,
  ids: number[],
  opts: { substituirPedidos: boolean; demandas: DemandaSinteticaEmpenhoSql[] }
): SqlComParams {
  const blockBase = opts.substituirPedidos
    ? buildBlocoEmpenhoConsultaEstoque(considerarRequisicoes, {})
    : blocoEmpenhoGlobalFiltrado(considerarRequisicoes);
  const block = injetarDemandaNoBlocoEmp(blockBase, opts.demandas, opts.substituirPedidos);
  let sql = montarSelectEmpenhoLiquido(block);
  const fallback = opts.substituirPedidos
    ? 'Case When emp.idprod Is Null Then Coalesce(sim_outer.qtde, 0) Else 0 End'
    : 'Case When emp.idprod Is Null Then Coalesce(empd.saldo, 0) + Coalesce(sim_outer.qtde, 0) Else 0 End';
  const alvoFallback = 'Case When emp.idprod Is Null Then Coalesce(empd.saldo, 0) Else 0 End';
  if (!sql.includes(alvoFallback)) {
    throw new Error('[sqlRegistroColetaPrecos] Falha ao montar SQL de empenho: fallback de venda direta do simulador.');
  }
  sql = sql.replace(alvoFallback, fallback);
  const joinOuter = sqlJoinDemanda('sim_outer', opts.demandas, 'p.id');
  sql = sql.replace('From produto p\n', `From produto p\n${joinOuter}\n`);
  return materializarBindsEmpenho(sql, { ids });
}
