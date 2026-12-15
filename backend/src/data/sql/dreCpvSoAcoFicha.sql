/* DRE — Ficha técnica CPV (composição BOM + custo médio mensal).
   Placeholders: {{ID_PRODUTO}}, {{MES}}, {{ANO}}, {{QTDE}}
   Retorna componentes com qtde total (qtde venda × BOM) e valor unitário (custo médio).
*/
WITH
base AS (
  SELECT
    ide.id,
    ide.idDocumentoEstoque,
    ide.idProduto,
    ide.idTipoMovimentacao,
    ide.qtde,
    CASE
      WHEN p.descricao LIKE '%GRAMPO%GRAMPEADO%PNEU%' THEN 0.01
      ELSE {{VALOR_UNITARIO_ENTRADA}}
    END AS valorUnitario,
    d.dataEntrada,
    p.descricao,
    p.nome
  FROM itemdocumentoestoque ide
  JOIN documentoestoque d ON d.id = ide.idDocumentoEstoque
  JOIN produto p ON p.id = ide.idProduto
  LEFT JOIN unidademedida umi ON umi.id = ide.idUnidadeMedida
  LEFT JOIN unidademedida ump ON ump.id = p.idUnidadeMedida
  WHERE ide.idTipoMovimentacao IN (11, 71, 116, 115, 114, 113, 112, 111, 142)
    AND ide.idSetorEntrada IN (2, 19, 20, 32)
    AND d.dataEntrada >= DATE('2016-01-01')
    AND ide.id NOT IN (493134, 493135, 493136, 493137, 493138, 493139, 493140)
),
norm AS (
  SELECT
    b.*,
    REPLACE(
      CASE
        WHEN UPPER(b.descricao) LIKE 'BOBINA%X%MM%' THEN
          CASE
            WHEN LENGTH(b.descricao) - LENGTH(REPLACE(UPPER(b.descricao), 'X', '')) = 1
              THEN CONCAT(TRIM(SUBSTRING_INDEX(UPPER(b.descricao), 'X', 1)),
                          SUBSTRING(UPPER(b.descricao), LOCATE('MM', UPPER(b.descricao)) + 2))
            ELSE CONCAT(LEFT(UPPER(b.descricao), LENGTH(SUBSTRING_INDEX(b.descricao, 'X', 2))),
                        SUBSTRING(UPPER(b.descricao), LOCATE('MM', UPPER(b.descricao)) + 2))
          END
        ELSE ''
      END,
      'BOBINA INTEIRA', 'BOBINA SLITADA'
    ) AS bobina
  FROM base b
),
cunit AS (
  SELECT
    n.idProduto,
    n.nome AS produto,
    n.bobina,
    n.valorUnitario AS valorUnitarioTotal,
    n.dataEntrada,
    n.qtde
  FROM norm n
),
last_by_bobina AS (
  SELECT
    REPLACE(
      CASE
        WHEN UPPER(descricao) LIKE 'BOBINA%X%MM%' THEN
          CASE
            WHEN LENGTH(descricao) - LENGTH(REPLACE(UPPER(descricao), 'X', '')) = 1
              THEN CONCAT(TRIM(SUBSTRING_INDEX(UPPER(descricao), 'X', 1)),
                          SUBSTRING(UPPER(descricao), LOCATE('MM', UPPER(descricao)) + 2))
            ELSE CONCAT(LEFT(UPPER(descricao), LENGTH(SUBSTRING_INDEX(descricao, 'X', 2))),
                        SUBSTRING(UPPER(descricao), LOCATE('MM', UPPER(descricao)) + 2))
          END
        ELSE ''
      END,
      'BOBINA INTEIRA', 'BOBINA SLITADA'
    ) AS bobina,
    MAX(dataEntrada) AS dataEntrada
  FROM base
  WHERE REPLACE(UPPER(descricao), 'INOX', 'INO') LIKE 'BOBINA%X%MM%'
    AND REPLACE(UPPER(descricao), 'INOX', 'INO') NOT LIKE '%ETIQUETA%'
  GROUP BY 1
),
bobin AS (
  SELECT DISTINCT
    n.bobina,
    n.valorUnitario AS valorUnitarioTotal
  FROM norm n
  JOIN last_by_bobina lb
    ON lb.bobina = n.bobina
   AND lb.dataEntrada = n.dataEntrada
),
escolhido AS (
  SELECT
    c.idProduto,
    c.produto,
    CASE
      WHEN c.bobina <> '' AND b.valorUnitarioTotal IS NOT NULL THEN b.valorUnitarioTotal
      ELSE c.valorUnitarioTotal
    END AS valorUnitario,
    c.dataEntrada,
    c.qtde
  FROM cunit c
  LEFT JOIN bobin b ON b.bobina = c.bobina
),
custo AS (
  SELECT
    e.idProduto,
    DATE(CONCAT(EXTRACT(YEAR FROM e.dataEntrada), '-', LPAD(EXTRACT(MONTH FROM e.dataEntrada), 2, '0'), '-01')) AS periodo,
    EXTRACT(YEAR FROM e.dataEntrada) AS ano,
    EXTRACT(MONTH FROM e.dataEntrada) AS mes,
    ROUND(SUM(e.qtde * e.valorUnitario) / NULLIF(SUM(e.qtde), 0), 5) AS custo_medio_mensal,
    SUM(e.qtde) AS qtde_total_mes
  FROM escolhido e
  GROUP BY e.idProduto, periodo, ano, mes
  HAVING ano IS NOT NULL AND mes IS NOT NULL
),
ft AS (
  SELECT
    pq.idProduto AS idprodutopai,
    pp.nome AS codigopai,
    pp.descricao AS descricaopai,
    COALESCE(pf5.id, pf4.id, pf3.id, pf2.id, pf1.id) AS idcomponente,
    COALESCE(pf5.nome, pf4.nome, pf3.nome, pf2.nome, pf1.nome) AS codigocomponente,
    COALESCE(pf5.descricao, pf4.descricao, pf3.descricao, pf2.descricao, pf1.descricao) AS componente,
    (
      COALESCE(CAST(REPLACE(pq.qtdeNecessaria, ',', '.') AS DECIMAL(10, 5)), 1) *
      COALESCE(CAST(REPLACE(pq2.qtdeNecessaria, ',', '.') AS DECIMAL(10, 5)), 1) *
      COALESCE(CAST(REPLACE(pq3.qtdeNecessaria, ',', '.') AS DECIMAL(10, 5)), 1) *
      COALESCE(CAST(REPLACE(pq4.qtdeNecessaria, ',', '.') AS DECIMAL(10, 5)), 1) *
      COALESCE(CAST(REPLACE(pq5.qtdeNecessaria, ',', '.') AS DECIMAL(10, 5)), 1)
    ) AS qtd_bom
  FROM produtoqtde pq
  JOIN produto pp ON pp.id = pq.idProduto
  JOIN listamateriais lm ON lm.id = pq.idListaMateriais
  LEFT JOIN produto pf1 ON pf1.id = pq.idProdutoComponente
  LEFT JOIN produtoqtde pq2 ON pq2.idProduto = pq.idProdutoComponente
  LEFT JOIN listamateriais lm2 ON lm2.id = pq2.idListaMateriais
  LEFT JOIN produto pf2 ON pf2.id = pq2.idProdutoComponente
  LEFT JOIN produtoqtde pq3 ON pq3.idProduto = pq2.idProdutoComponente
  LEFT JOIN listamateriais lm3 ON lm3.id = pq3.idListaMateriais
  LEFT JOIN produto pf3 ON pf3.id = pq3.idProdutoComponente
  LEFT JOIN produtoqtde pq4 ON pq4.idProduto = pq3.idProdutoComponente
  LEFT JOIN listamateriais lm4 ON lm4.id = pq4.idListaMateriais
  LEFT JOIN produto pf4 ON pf4.id = pq4.idProdutoComponente
  LEFT JOIN produtoqtde pq5 ON pq5.idProduto = pq4.idProdutoComponente
  LEFT JOIN listamateriais lm5 ON lm5.id = pq5.idListaMateriais
  LEFT JOIN produto pf5 ON pf5.id = pq5.idProdutoComponente
  WHERE pq.idProduto = {{ID_PRODUTO}}
    AND (lm.descricao LIKE 'Lista%Produ__o' OR lm.descricao LIKE 'Lista%Precifica__o')
    AND lm.padrao = 1
    AND pp.idTipoProduto IN (8, 15)
    AND COALESCE(lm.ativo, 1) = 1
    AND COALESCE(lm.padrao, 1) = 1
    AND COALESCE(lm.discriminador, 'Original') = 'Original'
    AND COALESCE(lm2.ativo, 1) = 1
    AND COALESCE(lm2.padrao, 1) = 1
    AND COALESCE(lm2.discriminador, 'Original') = 'Original'
    AND COALESCE(lm3.ativo, 1) = 1
    AND COALESCE(lm3.padrao, 1) = 1
    AND COALESCE(lm3.discriminador, 'Original') = 'Original'
    AND COALESCE(lm4.ativo, 1) = 1
    AND COALESCE(lm4.padrao, 1) = 1
    AND COALESCE(lm4.discriminador, 'Original') = 'Original'
    AND COALESCE(lm5.ativo, 1) = 1
    AND COALESCE(lm5.padrao, 1) = 1
    AND COALESCE(lm5.discriminador, 'Original') = 'Original'
)
SELECT
  ft.codigopai AS produtoCodigo,
  ft.descricaopai AS produtoDescricao,
  ft.idcomponente AS idComponente,
  ft.codigocomponente AS componenteCodigo,
  ft.componente AS componenteDescricao,
  ROUND({{QTDE}} * ft.qtd_bom, 5) AS qtde,
  (
    SELECT c.custo_medio_mensal
    FROM custo c
    WHERE c.idProduto = ft.idcomponente
    ORDER BY
      CASE WHEN c.periodo <= DATE(CONCAT({{ANO}}, '-', LPAD({{MES}}, 2, '0'), '-01')) THEN 0 ELSE 1 END,
      ABS(DATEDIFF(c.periodo, DATE(CONCAT({{ANO}}, '-', LPAD({{MES}}, 2, '0'), '-01')))),
      c.periodo DESC
    LIMIT 1
  ) AS valorUnitario
FROM ft
WHERE ft.idcomponente NOT IN (14272, 1393, 32962, 32963)
ORDER BY ft.codigocomponente, ft.componente
