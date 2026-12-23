-- Saída de kit em estoque para setor Nomus.
CREATE TABLE "almox_kit_saida" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "numero" INTEGER NOT NULL,
    "id_produto_kit" INTEGER NOT NULL,
    "codigo_kit" TEXT NOT NULL,
    "descricao_kit" TEXT NOT NULL,
    "quantidade" REAL NOT NULL,
    "quantidade_estornada" REAL NOT NULL DEFAULT 0,
    "id_setor_destino" INTEGER NOT NULL,
    "nome_setor_destino" TEXT NOT NULL,
    "usuario_id" INTEGER,
    "responsavel_nome" TEXT NOT NULL,
    "observacao" TEXT,
    "estornada" BOOLEAN NOT NULL DEFAULT false,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX "almox_kit_saida_numero_key" ON "almox_kit_saida"("numero");
CREATE INDEX "almox_kit_saida_created_at_idx" ON "almox_kit_saida"("created_at");
CREATE INDEX "almox_kit_saida_id_produto_kit_created_at_idx" ON "almox_kit_saida"("id_produto_kit", "created_at");
