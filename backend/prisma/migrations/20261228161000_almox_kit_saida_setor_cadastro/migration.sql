-- Destino da saída passa a ser o setor do cadastro, sem id de setor de produção do Nomus.
PRAGMA foreign_keys=OFF;

CREATE TABLE "new_almox_kit_saida" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "numero" INTEGER NOT NULL,
    "id_produto_kit" INTEGER NOT NULL,
    "codigo_kit" TEXT NOT NULL,
    "descricao_kit" TEXT NOT NULL,
    "quantidade" REAL NOT NULL,
    "quantidade_estornada" REAL NOT NULL DEFAULT 0,
    "id_setor_destino" INTEGER,
    "nome_setor_destino" TEXT NOT NULL,
    "usuario_id" INTEGER,
    "responsavel_nome" TEXT NOT NULL,
    "observacao" TEXT,
    "estornada" BOOLEAN NOT NULL DEFAULT false,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "solicitacao_item_id" INTEGER
);

INSERT INTO "new_almox_kit_saida" (
    "id",
    "numero",
    "id_produto_kit",
    "codigo_kit",
    "descricao_kit",
    "quantidade",
    "quantidade_estornada",
    "id_setor_destino",
    "nome_setor_destino",
    "usuario_id",
    "responsavel_nome",
    "observacao",
    "estornada",
    "created_at",
    "solicitacao_item_id"
)
SELECT
    "id",
    "numero",
    "id_produto_kit",
    "codigo_kit",
    "descricao_kit",
    "quantidade",
    "quantidade_estornada",
    "id_setor_destino",
    "nome_setor_destino",
    "usuario_id",
    "responsavel_nome",
    "observacao",
    "estornada",
    "created_at",
    "solicitacao_item_id"
FROM "almox_kit_saida";

DROP TABLE "almox_kit_saida";
ALTER TABLE "new_almox_kit_saida" RENAME TO "almox_kit_saida";

CREATE UNIQUE INDEX "almox_kit_saida_numero_key" ON "almox_kit_saida"("numero");
CREATE INDEX "almox_kit_saida_created_at_idx" ON "almox_kit_saida"("created_at");
CREATE INDEX "almox_kit_saida_id_produto_kit_created_at_idx" ON "almox_kit_saida"("id_produto_kit", "created_at");
CREATE INDEX "almox_kit_saida_solicitacao_item_id_idx" ON "almox_kit_saida"("solicitacao_item_id");

PRAGMA foreign_keys=ON;
