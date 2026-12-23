-- Número sequencial do apontamento, começando em 1 e exibido como 01.
ALTER TABLE "almox_kit_producao" ADD COLUMN "numero" INTEGER;
UPDATE "almox_kit_producao" SET "numero" = "id" WHERE "numero" IS NULL;
CREATE UNIQUE INDEX "almox_kit_producao_numero_key" ON "almox_kit_producao"("numero");
