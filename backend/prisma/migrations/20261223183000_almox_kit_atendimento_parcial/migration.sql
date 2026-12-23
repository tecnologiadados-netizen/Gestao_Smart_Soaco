ALTER TABLE "almox_kit_saida" ADD COLUMN "solicitacao_item_id" INTEGER;

UPDATE "almox_kit_saida"
SET "solicitacao_item_id" = (
  SELECT "id"
  FROM "almox_kit_solicitacao_item"
  WHERE "almox_kit_solicitacao_item"."saida_id" = "almox_kit_saida"."id"
)
WHERE EXISTS (
  SELECT 1
  FROM "almox_kit_solicitacao_item"
  WHERE "almox_kit_solicitacao_item"."saida_id" = "almox_kit_saida"."id"
);

CREATE INDEX "almox_kit_saida_solicitacao_item_id_idx"
ON "almox_kit_saida"("solicitacao_item_id");
