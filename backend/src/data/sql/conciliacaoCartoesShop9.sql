/* Conciliação de cartões — contas a receber Shop9 em aberto (não baixadas).
   Mesmo universo da DFC projetada: Situacao = A, vencimento >= 2024-01-01,
   plano 10003 (Cartão de Crédito/Débito/Convênio), crédito e débito.
   NSU preenchido em TEF_SNSU (campo ao lado de TEF_NSU). */
SELECT
  fc.Ordem AS ordemFinanceira,
  fc.Ordem_Filial AS ordemFilial,
  fc.Ordem_Caixa AS ordemCaixa,
  fc.Ordem_Pai AS ordemPai,
  fc.Ordem_Conta_Bancaria AS ordemContaBancaria,
  CASE
    WHEN cc.Nome = 'Não Cadastrado' THEN fl.Nome
    ELSE cc.Nome
  END AS empresa,
  cc.Nome AS centrocusto,
  fl.Nome AS nomeFilial,
  fc.Tipo_Conta AS tipoCartao,
  fc.Descricao AS descricao,
  fc.Nota AS nota,
  fc.Parcela_Numero AS parcelaNumero,
  fc.Parcela_Descricao AS parcelaDescricao,
  CAST(fc.Data_Emissao AS DATE) AS dataEmissao,
  CAST(fc.Data_Vencimento AS DATE) AS dataVencimento,
  ISNULL(fc.Valor_Total_Calculado, 0) AS valor,
  ISNULL(fc.Valor_Taxa, 0) AS valorTaxa,
  fc.Cartao_Numero AS cartaoNumero,
  fc.TEF_SNSU AS nsuTexto,
  fc.TEF_NSU AS nsuNumero,
  fc.TEF_NSU_Host AS nsuHost,
  fc.TEF_SAutorizacao AS autorizacaoTexto,
  fc.TEF_Autorizacao AS autorizacaoNumero,
  adm.Nome AS administradora,
  adm.Tipo AS tipoAdministradora,
  cf.Nome AS cliente
FROM Financeiro_Contas fc
LEFT JOIN Plano_Contas3 pc ON pc.Ordem = fc.Ordem_Plano_Contas3
LEFT JOIN Filiais fl ON fl.Ordem = fc.Ordem_Filial
LEFT JOIN Centro_Custo cc ON cc.Ordem = fc.Ordem_Centro_Custo
LEFT JOIN Administradoras_Cartao adm ON adm.Ordem = fc.Cartao_Ordem_Administradora
LEFT JOIN Cli_For cf ON cf.Ordem = fc.Ordem_Cli_For
WHERE
  CAST(fc.Data_Vencimento AS DATE) >= '2024-01-01'
  AND fc.Situacao = 'A'
  AND fc.Pagar_Receber = 'R'
  AND pc.Codigo = 10003
  AND fc.Tipo_Conta IN ('C', 'D')
  AND ISNULL(fc.Valor_Total_Calculado, 0) > 0
  AND (fc.Descricao IS NULL OR fc.Descricao NOT LIKE '%conta pai%')
  AND (@dataDe IS NULL OR CAST(fc.Data_Emissao AS DATE) >= @dataDe)
  AND (@dataAte IS NULL OR CAST(fc.Data_Emissao AS DATE) <= @dataAte);
