-- Sistemas externos da tela Início (cards com link e prévia do login).
CREATE TABLE "sistema_externo" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "nome" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "descricao" TEXT,
    "ordem" INTEGER NOT NULL DEFAULT 0,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "preview_path" TEXT,
    "preview_atualizado_em" DATETIME,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL
);

CREATE INDEX "sistema_externo_ativo_ordem_idx" ON "sistema_externo"("ativo", "ordem");
