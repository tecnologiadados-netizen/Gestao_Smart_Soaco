-- Contexto do chamado no Otimiza: etapas percorridas e formulário.
CREATE TABLE "otimiza_chamado_contexto" (
    "numero" INTEGER NOT NULL PRIMARY KEY,
    "status" TEXT,
    "payloadJson" TEXT NOT NULL,
    "consultadoEm" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
