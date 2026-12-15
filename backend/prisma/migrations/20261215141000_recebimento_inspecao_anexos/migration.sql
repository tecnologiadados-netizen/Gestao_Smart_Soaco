CREATE TABLE "recebimento_inspecao_anexo" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "avaliacaoId" INTEGER NOT NULL,
    "nome" TEXT NOT NULL,
    "caminho" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "criadoEm" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "recebimento_inspecao_anexo_avaliacaoId_fkey" FOREIGN KEY ("avaliacaoId") REFERENCES "recebimento_inspecao_avaliacao" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "recebimento_inspecao_anexo_avaliacaoId_idx" ON "recebimento_inspecao_anexo"("avaliacaoId");

INSERT INTO "recebimento_inspecao_anexo" ("avaliacaoId", "nome", "caminho", "mime")
SELECT "id", "anexoNome", "anexoCaminho", COALESCE("anexoMime", 'application/octet-stream')
FROM "recebimento_inspecao_avaliacao"
WHERE "anexoNome" IS NOT NULL AND "anexoCaminho" IS NOT NULL;
