/**
 * Relatório Excel: fornecedores de PC com endereço em SP,
 * com compra nos últimos 12 meses.
 * Preço unitário e quantidade = item do pedido de compra com emissão mais recente
 * por fornecedor + produto.
 *
 * Uso: npx tsx scripts/export-fornecedores-sp-12m.ts
 */
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as XLSX from 'xlsx';
import { getNomusPool, isNomusEnabled } from '../src/config/nomusDb.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, '../../docs');
const OUT_FILE = path.join(OUT_DIR, 'fornecedores-sp-compras-12meses.xlsx');

const SQL = `
SELECT
  COALESCE(NULLIF(TRIM(forn.nomeRazaoSocial), ''), NULLIF(TRIM(forn.nome), '')) AS pessoa,
  NULLIF(TRIM(forn.cnpjCpf), '') AS cnpj,
  COALESCE(NULLIF(TRIM(mun.nome), ''), NULLIF(TRIM(forn.municipio), '')) AS cidade,
  UPPER(TRIM(forn.uf)) AS uf,
  p.nome AS codigo,
  UPPER(TRIM(p.descricao)) AS descricao,
  ROUND(ipc.precoUnitario, 6) AS precoUnitario,
  ROUND(ipc.qtde, 4) AS quantidade,
  COALESCE(
    NULLIF(TRIM(umed.abreviatura), ''),
    NULLIF(TRIM(umed.nome), ''),
    ''
  ) AS unidadeMedida
FROM itempedidocompra ipc
INNER JOIN pedidocompra pc ON pc.id = ipc.idPedidoCompra
INNER JOIN pessoa forn ON forn.id = pc.idFornecedor
INNER JOIN produto p ON p.id = ipc.idProduto
LEFT JOIN municipio mun ON mun.id = forn.idMunicipio
LEFT JOIN unidademedida umed ON umed.id = COALESCE(ipc.idUnidadeMedida, p.idUnidadeMedida)
INNER JOIN (
  SELECT
    pc2.idFornecedor,
    ipc2.idProduto,
    MAX(pc2.dataEmissao) AS dataEmissaoMax
  FROM itempedidocompra ipc2
  INNER JOIN pedidocompra pc2 ON pc2.id = ipc2.idPedidoCompra
  INNER JOIN pessoa forn2 ON forn2.id = pc2.idFornecedor
  WHERE UPPER(TRIM(forn2.uf)) = 'SP'
    AND pc2.dataEmissao >= DATE_SUB(CURDATE(), INTERVAL 12 MONTH)
    AND COALESCE(ipc2.cancelado, 0) = 0
  GROUP BY pc2.idFornecedor, ipc2.idProduto
) ult ON
  ult.idFornecedor = pc.idFornecedor
  AND ult.idProduto = ipc.idProduto
  AND pc.dataEmissao = ult.dataEmissaoMax
WHERE UPPER(TRIM(forn.uf)) = 'SP'
  AND pc.dataEmissao >= DATE_SUB(CURDATE(), INTERVAL 12 MONTH)
  AND COALESCE(ipc.cancelado, 0) = 0
ORDER BY pessoa, codigo, ipc.id
`.trim();

type Row = {
  pessoa: string;
  cnpj: string;
  cidade: string;
  uf: string;
  codigo: string;
  descricao: string;
  precoUnitario: number;
  quantidade: number;
  unidadeMedida: string;
};

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

async function main() {
  if (!isNomusEnabled()) throw new Error('NOMUS_DB_URL não configurado.');
  const pool = getNomusPool();
  if (!pool) throw new Error('Pool Nomus indisponível.');

  console.log('Consultando Nomus (fornecedores SP, PCs últimos 12 meses)...');
  const [rows] = await pool.query<Record<string, unknown>[]>(SQL);
  await pool.end();

  const raw = Array.isArray(rows) ? rows : [];

  // Em caso de empate de dataEmissao no mesmo dia, fica a última linha do item (maior id).
  const porChave = new Map<string, Row>();
  for (const r of raw) {
    const pessoa = String(r.pessoa ?? '').trim();
    const codigo = String(r.codigo ?? '').trim();
    const key = `${pessoa}||${codigo}`;
    porChave.set(key, {
      pessoa,
      cnpj: String(r.cnpj ?? '').trim(),
      cidade: String(r.cidade ?? '').trim(),
      uf: String(r.uf ?? '').trim(),
      codigo,
      descricao: String(r.descricao ?? '').trim(),
      precoUnitario: num(r.precoUnitario),
      quantidade: num(r.quantidade),
      unidadeMedida: String(r.unidadeMedida ?? '').trim(),
    });
  }

  const data = [...porChave.values()].sort((a, b) => {
    const p = a.pessoa.localeCompare(b.pessoa, 'pt-BR');
    if (p !== 0) return p;
    return a.codigo.localeCompare(b.codigo, 'pt-BR');
  });

  const sheetRows = data.map((r) => ({
    Pessoa: r.pessoa,
    CNPJ: r.cnpj,
    Cidade: r.cidade,
    UF: r.uf,
    Cód: r.codigo,
    Descrição: r.descricao,
    'Preço unit': r.precoUnitario,
    Quantidade: r.quantidade,
    'Unidade de medida': r.unidadeMedida,
  }));

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(sheetRows);
  ws['!cols'] = [
    { wch: 45 },
    { wch: 20 },
    { wch: 22 },
    { wch: 4 },
    { wch: 14 },
    { wch: 50 },
    { wch: 14 },
    { wch: 12 },
    { wch: 16 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Fornecedores SP');
  XLSX.writeFile(wb, OUT_FILE);

  console.log(`Linhas: ${sheetRows.length}`);
  console.log(`Arquivo: ${OUT_FILE}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
