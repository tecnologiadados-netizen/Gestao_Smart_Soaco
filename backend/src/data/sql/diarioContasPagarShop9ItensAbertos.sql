/* Itens das notas dos títulos em aberto da aba Vencidos/Reprogramados.
   Sem recorte de vencimento: a aba lista vencidos e reprogramados de qualquer data. */
SELECT
  fc.Ordem AS ordemFinanceira,
  CAST(ps.Codigo AS VARCHAR(40)) AS codigoProduto,
  ps.Nome AS produto,
  mps.Quantidade AS qtde,
  mps.Preco_Unitario AS valorUnitario,
  mps.Preco_Total_Sem_Desconto AS valorTotal,
  mps.Desconto_Valor AS valorDesconto,
  mps.Preco_Total_Com_Desconto AS valorTotalComDesconto
FROM Financeiro_Contas fc
INNER JOIN Movimento m
  ON m.Sequencia = fc.Codigo_Sequencia
 AND ISNULL(fc.Codigo_Sequencia, 0) <> 0
 AND fc.Ordem_Filial = m.Ordem_Filial
 AND m.Efetivado_Financeiro = 1
 AND fc.Ordem_Plano_Contas3 <> 10008
INNER JOIN Movimento_Prod_Serv mps ON mps.Ordem_Movimento = m.Ordem
LEFT JOIN Prod_Serv ps ON ps.Ordem = mps.Ordem_Prod_Serv
WHERE fc.Pagar_Receber = 'P'
  AND fc.Situacao = 'A'
  AND fc.Data_Vencimento IS NOT NULL
  AND ISNULL(fc.Valor_Total_Calculado, 0) > 0
  AND (fc.Descricao IS NULL OR fc.Descricao NOT LIKE '%conta pai%');
