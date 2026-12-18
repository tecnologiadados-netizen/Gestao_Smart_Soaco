/**
 * Gera HTML autônomo de visualização de um fluxo decisório.
 * Uso: npx tsx scripts/export-mind-map-html.ts [nome-parcial]
 */
import { writeFileSync, mkdirSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { PrismaClient } from '@prisma/client';
import { buildMindMapHtmlDocument } from '../../frontend/src/utils/exportMindMapHtml.ts';

const __dirname = dirname(fileURLToPath(import.meta.url));

async function main() {
  const q = (process.argv[2] || 'Consumidor Final').toLowerCase();
  const prisma = new PrismaClient();
  try {
    const rows = await prisma.mindMapSaved.findMany({
      orderBy: { updatedAt: 'desc' },
    });
    const row = rows.find((r) => r.name.toLowerCase().includes(q));
    if (!row) {
      console.error('Fluxo não encontrado. Disponíveis:');
      for (const r of rows) console.error(' -', r.name);
      process.exit(1);
    }
    const graph = JSON.parse(row.graphJson) as {
      root: unknown;
      pan?: unknown;
      zoom?: unknown;
    };
    const html = buildMindMapHtmlDocument({
      map: {
        name: row.name,
        mapDescription: row.mapDescription ?? undefined,
        root: graph.root as never,
      },
    });
    const outDir = join(__dirname, '../../exports');
    mkdirSync(outDir, { recursive: true });
    const stem = row.name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\w\-]+/g, '_')
      .replace(/_+/g, '_')
      .slice(0, 80);
    const outPath = join(outDir, `${stem}_visualizacao.html`);
    writeFileSync(outPath, html, 'utf8');
    console.log(outPath);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
