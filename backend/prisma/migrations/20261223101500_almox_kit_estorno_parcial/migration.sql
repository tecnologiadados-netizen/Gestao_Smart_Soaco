-- Estorno parcial: a quantidade apontada permanece e o estorno acumula à parte.
ALTER TABLE "almox_kit_producao" ADD COLUMN "quantidade_estornada" REAL NOT NULL DEFAULT 0;
UPDATE "almox_kit_producao" SET "quantidade_estornada" = "quantidade" WHERE "estornada" = 1;
