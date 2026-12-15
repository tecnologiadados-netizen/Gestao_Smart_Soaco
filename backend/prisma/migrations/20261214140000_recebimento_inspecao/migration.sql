CREATE TABLE "recebimento_inspecao_resultado" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "conferenciaId" INTEGER NOT NULL,
    "idItemDocumento" INTEGER NOT NULL,
    "idProduto" INTEGER NOT NULL,
    "idCaracteristicaNomus" INTEGER NOT NULL,
    "nomeCaracteristica" TEXT NOT NULL,
    "valorEncontrado" TEXT,
    "conforme" BOOLEAN,
    "respondidoPorLogin" TEXT,
    "respondidoEm" DATETIME,
    CONSTRAINT "recebimento_inspecao_resultado_conferenciaId_fkey"
      FOREIGN KEY ("conferenciaId") REFERENCES "recebimento_conferencia" ("id")
      ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "recebimento_inspecao_resultado_chave"
ON "recebimento_inspecao_resultado"("conferenciaId", "idItemDocumento", "idCaracteristicaNomus");

CREATE INDEX "recebimento_inspecao_resultado_conferencia_idx"
ON "recebimento_inspecao_resultado"("conferenciaId");
