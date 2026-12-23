-- Almoxarifado de kits: corte do saldo Nomus e baixas de produção no Gestão.
CREATE TABLE "almox_kit_saldo_nomus" (
    "id_produto" INTEGER NOT NULL PRIMARY KEY,
    "codigo" TEXT NOT NULL,
    "descricao" TEXT NOT NULL,
    "saldo_inicial" REAL NOT NULL,
    "ultimo_saldo_nomus" REAL NOT NULL,
    "entradas_apos_corte" REAL NOT NULL DEFAULT 0,
    "updated_at" DATETIME NOT NULL
);

CREATE TABLE "almox_kit_producao" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "id_produto_kit" INTEGER NOT NULL,
    "codigo_kit" TEXT NOT NULL,
    "descricao_kit" TEXT NOT NULL,
    "quantidade" REAL NOT NULL,
    "usuario_id" INTEGER,
    "responsavel_nome" TEXT NOT NULL,
    "observacao" TEXT,
    "estornada" BOOLEAN NOT NULL DEFAULT false,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "almox_kit_producao_item" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "producao_id" INTEGER NOT NULL,
    "id_produto_componente" INTEGER NOT NULL,
    "codigo" TEXT NOT NULL,
    "descricao" TEXT NOT NULL,
    "qtde_por_kit" REAL NOT NULL,
    "quantidade" REAL NOT NULL,
    CONSTRAINT "almox_kit_producao_item_producao_id_fkey" FOREIGN KEY ("producao_id") REFERENCES "almox_kit_producao" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "almox_kit_producao_created_at_idx" ON "almox_kit_producao"("created_at");
CREATE INDEX "almox_kit_producao_id_produto_kit_created_at_idx" ON "almox_kit_producao"("id_produto_kit", "created_at");
CREATE INDEX "almox_kit_producao_item_producao_id_idx" ON "almox_kit_producao_item"("producao_id");
CREATE INDEX "almox_kit_producao_item_id_produto_componente_idx" ON "almox_kit_producao_item"("id_produto_componente");
