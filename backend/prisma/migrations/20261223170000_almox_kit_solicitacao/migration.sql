-- Solicitações internas de kits e vínculo com a saída.
CREATE TABLE "almox_kit_solicitacao" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "numero" INTEGER NOT NULL,
    "usuario_id" INTEGER,
    "solicitante_nome" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pendente',
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atendida_em" DATETIME
);

CREATE UNIQUE INDEX "almox_kit_solicitacao_numero_key" ON "almox_kit_solicitacao"("numero");
CREATE INDEX "almox_kit_solicitacao_created_at_idx" ON "almox_kit_solicitacao"("created_at");
CREATE INDEX "almox_kit_solicitacao_status_created_at_idx" ON "almox_kit_solicitacao"("status", "created_at");

CREATE TABLE "almox_kit_solicitacao_item" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "solicitacao_id" INTEGER NOT NULL,
    "id_produto_kit" INTEGER NOT NULL,
    "codigo_kit" TEXT NOT NULL,
    "descricao_kit" TEXT NOT NULL,
    "quantidade" REAL NOT NULL,
    "finalidade" TEXT NOT NULL,
    "atendido" BOOLEAN NOT NULL DEFAULT false,
    "saida_id" INTEGER,
    CONSTRAINT "almox_kit_solicitacao_item_solicitacao_id_fkey" FOREIGN KEY ("solicitacao_id") REFERENCES "almox_kit_solicitacao" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "almox_kit_solicitacao_item_saida_id_fkey" FOREIGN KEY ("saida_id") REFERENCES "almox_kit_saida" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "almox_kit_solicitacao_item_saida_id_key" ON "almox_kit_solicitacao_item"("saida_id");
CREATE INDEX "almox_kit_solicitacao_item_solicitacao_id_idx" ON "almox_kit_solicitacao_item"("solicitacao_id");
CREATE INDEX "almox_kit_solicitacao_item_id_produto_kit_idx" ON "almox_kit_solicitacao_item"("id_produto_kit");
