-- Orientação do financeiro: gerar ou não contas a pagar, por nota, até a conferência.
CREATE TABLE "double_checkin_tarefa" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "criadoPorId" INTEGER NOT NULL,
    "criadoPorLogin" TEXT NOT NULL,
    "criadoPorNome" TEXT,
    "criadoEm" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "enviadoEm" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "double_checkin_tarefa_criadoEm_idx" ON "double_checkin_tarefa"("criadoEm");

CREATE TABLE "double_checkin_tarefa_item" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "tarefaId" INTEGER NOT NULL,
    "numeroNf" TEXT NOT NULL,
    "numeroNfNorm" TEXT NOT NULL,
    "gerarContasPagar" BOOLEAN NOT NULL,
    "observacao" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pendente',
    "idDocumentoEstoque" INTEGER,
    "concluidoEm" DATETIME,
    "concluidoPorId" INTEGER,
    "concluidoPorLogin" TEXT,
    CONSTRAINT "double_checkin_tarefa_item_tarefaId_fkey"
      FOREIGN KEY ("tarefaId") REFERENCES "double_checkin_tarefa" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "double_checkin_tarefa_item_numeroNfNorm_status_idx"
ON "double_checkin_tarefa_item"("numeroNfNorm", "status");

CREATE INDEX "double_checkin_tarefa_item_tarefaId_idx"
ON "double_checkin_tarefa_item"("tarefaId");

CREATE TABLE "double_checkin_tarefa_destinatario" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "tarefaId" INTEGER NOT NULL,
    "usuarioId" INTEGER NOT NULL,
    "nome" TEXT,
    "email" TEXT NOT NULL,
    CONSTRAINT "double_checkin_tarefa_destinatario_tarefaId_fkey"
      FOREIGN KEY ("tarefaId") REFERENCES "double_checkin_tarefa" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "double_checkin_tarefa_destinatario_tarefaId_idx"
ON "double_checkin_tarefa_destinatario"("tarefaId");
