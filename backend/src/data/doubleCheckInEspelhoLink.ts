/**
 * Link estável, por documento, da evidência visual das divergências.
 * Quem recebe o endereço abre os cards sem login.
 * O comparativo fica congelado na leitura referente: correção posterior do pedido não altera o link.
 */
import { randomBytes } from 'node:crypto';
import { prisma } from '../config/prisma.js';
import type { DoubleCheckInComparativoLinha } from './doubleCheckInRepository.js';

export type CabecalhoEvidenciaDoubleCheck = {
  numeroDocumentoFiscal: string | null;
  numeroNfe: string | null;
  dataEntrada: string | null;
  dataEmissao: string | null;
  nomeParceiro: string | null;
};

export type RetratoLinkEvidencia = {
  linhas: DoubleCheckInComparativoLinha[];
  semVinculo: boolean;
  ordemLeitura: number | null;
};

export type EvidenciaLinkAcesso = {
  idDocumentoEstoque: number;
  cabecalho: CabecalhoEvidenciaDoubleCheck;
  criadoEm: string | null;
  retrato: RetratoLinkEvidencia | null;
};

let tabelaPronta = false;

async function ensureTabela(): Promise<void> {
  if (tabelaPronta) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "double_checkin_espelho_link" (
      "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
      "token" TEXT NOT NULL,
      "idDocumentoEstoque" INTEGER NOT NULL,
      "cabecalhoJson" TEXT NOT NULL,
      "criadoEm" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await prisma.$executeRawUnsafe(`
    CREATE UNIQUE INDEX IF NOT EXISTS "double_checkin_espelho_link_token_key"
    ON "double_checkin_espelho_link"("token")
  `);
  await prisma.$executeRawUnsafe(`
    CREATE UNIQUE INDEX IF NOT EXISTS "double_checkin_espelho_link_idDocumentoEstoque_key"
    ON "double_checkin_espelho_link"("idDocumentoEstoque")
  `);
  const colunas = await prisma.$queryRawUnsafe<Array<{ name: string }>>(
    `PRAGMA table_info("double_checkin_espelho_link")`
  );
  const nomes = new Set(colunas.map((coluna) => coluna.name));
  if (!nomes.has('linhasJson')) {
    await prisma.$executeRawUnsafe(`ALTER TABLE "double_checkin_espelho_link" ADD COLUMN "linhasJson" TEXT`);
  }
  if (!nomes.has('semVinculo')) {
    await prisma.$executeRawUnsafe(
      `ALTER TABLE "double_checkin_espelho_link" ADD COLUMN "semVinculo" INTEGER NOT NULL DEFAULT 0`
    );
  }
  if (!nomes.has('ordemLeitura')) {
    await prisma.$executeRawUnsafe(`ALTER TABLE "double_checkin_espelho_link" ADD COLUMN "ordemLeitura" INTEGER`);
  }
  if (!nomes.has('congeladoEm')) {
    await prisma.$executeRawUnsafe(`ALTER TABLE "double_checkin_espelho_link" ADD COLUMN "congeladoEm" DATETIME`);
  }
  tabelaPronta = true;
}

function novoToken(): string {
  return randomBytes(12).toString('base64url');
}

function lerCabecalho(raw: string): CabecalhoEvidenciaDoubleCheck {
  try {
    const v = JSON.parse(raw) as Partial<CabecalhoEvidenciaDoubleCheck>;
    return {
      numeroDocumentoFiscal: v.numeroDocumentoFiscal ?? null,
      numeroNfe: v.numeroNfe ?? null,
      dataEntrada: v.dataEntrada ?? null,
      dataEmissao: v.dataEmissao ?? null,
      nomeParceiro: v.nomeParceiro ?? null,
    };
  } catch {
    return {
      numeroDocumentoFiscal: null,
      numeroNfe: null,
      dataEntrada: null,
      dataEmissao: null,
      nomeParceiro: null,
    };
  }
}

function lerRetrato(row: {
  linhasJson: string | null;
  semVinculo: number | boolean | null;
  ordemLeitura: number | null;
}): RetratoLinkEvidencia | null {
  if (!row.linhasJson) return null;
  try {
    const valor = JSON.parse(row.linhasJson) as unknown;
    if (!Array.isArray(valor)) return null;
    const linhas = valor.filter((item): item is DoubleCheckInComparativoLinha => {
      if (!item || typeof item !== 'object') return false;
      const linha = item as Partial<DoubleCheckInComparativoLinha>;
      return Number.isFinite(Number(linha.idItemDocumentoEstoque));
    });
    if (linhas.length === 0) return null;
    return {
      linhas,
      semVinculo: Number(row.semVinculo) === 1,
      ordemLeitura: row.ordemLeitura == null ? null : Number(row.ordemLeitura),
    };
  } catch {
    return null;
  }
}

export async function gravarRetratoLinkEvidencia(
  idDocumentoEstoque: number,
  retrato: RetratoLinkEvidencia
): Promise<void> {
  await ensureTabela();
  const linhasJson = JSON.stringify(retrato.linhas);
  const semVinculo = retrato.semVinculo ? 1 : 0;
  const ordemLeitura = retrato.ordemLeitura;
  await prisma.$executeRaw`
    UPDATE double_checkin_espelho_link
    SET linhasJson = ${linhasJson},
        semVinculo = ${semVinculo},
        ordemLeitura = ${ordemLeitura},
        congeladoEm = CURRENT_TIMESTAMP
    WHERE idDocumentoEstoque = ${idDocumentoEstoque}
      AND (linhasJson IS NULL OR trim(linhasJson) = '')
  `;
}

export async function obterOuCriarLinkEvidencia(
  idDocumentoEstoque: number,
  cabecalho: CabecalhoEvidenciaDoubleCheck
): Promise<string> {
  await ensureTabela();
  const cabecalhoJson = JSON.stringify(cabecalho);
  const existentes = await prisma.$queryRaw<{ token: string }[]>`
    SELECT token FROM double_checkin_espelho_link
    WHERE idDocumentoEstoque = ${idDocumentoEstoque}
    LIMIT 1
  `;
  if (existentes[0]?.token) {
    await prisma.$executeRaw`
      UPDATE double_checkin_espelho_link
      SET cabecalhoJson = ${cabecalhoJson}
      WHERE idDocumentoEstoque = ${idDocumentoEstoque}
    `;
    return existentes[0].token;
  }
  for (let tentativa = 0; tentativa < 5; tentativa++) {
    const token = novoToken();
    try {
      await prisma.$executeRaw`
        INSERT INTO double_checkin_espelho_link (token, idDocumentoEstoque, cabecalhoJson)
        VALUES (${token}, ${idDocumentoEstoque}, ${cabecalhoJson})
      `;
      return token;
    } catch {
      const deNovo = await prisma.$queryRaw<{ token: string }[]>`
        SELECT token FROM double_checkin_espelho_link
        WHERE idDocumentoEstoque = ${idDocumentoEstoque}
        LIMIT 1
      `;
      if (deNovo[0]?.token) return deNovo[0].token;
    }
  }
  throw new Error('Não foi possível gerar o link da evidência.');
}

export async function buscarEvidenciaPorToken(token: string): Promise<EvidenciaLinkAcesso | null> {
  await ensureTabela();
  const rows = await prisma.$queryRaw<
    {
      idDocumentoEstoque: number;
      cabecalhoJson: string;
      criadoEm: string | Date | null;
      linhasJson: string | null;
      semVinculo: number | boolean | null;
      ordemLeitura: number | null;
    }[]
  >`
    SELECT idDocumentoEstoque, cabecalhoJson, criadoEm, linhasJson, semVinculo, ordemLeitura
    FROM double_checkin_espelho_link
    WHERE token = ${token}
    LIMIT 1
  `;
  const row = rows[0];
  if (!row) return null;
  return {
    idDocumentoEstoque: Number(row.idDocumentoEstoque),
    cabecalho: lerCabecalho(row.cabecalhoJson),
    criadoEm: row.criadoEm == null ? null : String(row.criadoEm),
    retrato: lerRetrato(row),
  };
}

export async function buscarEvidenciaPorDocumento(
  idDocumentoEstoque: number
): Promise<EvidenciaLinkAcesso | null> {
  await ensureTabela();
  const rows = await prisma.$queryRaw<
    {
      token: string;
      idDocumentoEstoque: number;
      cabecalhoJson: string;
      criadoEm: string | Date | null;
      linhasJson: string | null;
      semVinculo: number | boolean | null;
      ordemLeitura: number | null;
    }[]
  >`
    SELECT token, idDocumentoEstoque, cabecalhoJson, criadoEm, linhasJson, semVinculo, ordemLeitura
    FROM double_checkin_espelho_link
    WHERE idDocumentoEstoque = ${idDocumentoEstoque}
    LIMIT 1
  `;
  const row = rows[0];
  if (!row) return null;
  return {
    idDocumentoEstoque: Number(row.idDocumentoEstoque),
    cabecalho: lerCabecalho(row.cabecalhoJson),
    criadoEm: row.criadoEm == null ? null : String(row.criadoEm),
    retrato: lerRetrato(row),
  };
}
