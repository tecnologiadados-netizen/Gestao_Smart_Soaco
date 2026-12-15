CREATE TABLE "recebimento_inspecao_avaliacao" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "conferenciaId" INTEGER NOT NULL,
    "idItemDocumento" INTEGER NOT NULL,
    "idProduto" INTEGER NOT NULL,
    "avaliacao" TEXT NOT NULL,
    "escolhidaPorLogin" TEXT,
    "escolhidaEm" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "recebimento_inspecao_avaliacao_conferenciaId_fkey"
      FOREIGN KEY ("conferenciaId") REFERENCES "recebimento_conferencia" ("id")
      ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "recebimento_inspecao_avaliacao_chave"
ON "recebimento_inspecao_avaliacao"("conferenciaId", "idItemDocumento");

CREATE INDEX "recebimento_inspecao_avaliacao_conferencia_idx"
ON "recebimento_inspecao_avaliacao"("conferenciaId");
