ALTER TABLE "usuario" ADD COLUMN "matricula" TEXT;
ALTER TABLE "usuario" ADD COLUMN "setor" TEXT;
CREATE INDEX "usuario_matricula_idx" ON "usuario"("matricula");
