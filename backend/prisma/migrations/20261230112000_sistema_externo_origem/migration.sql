-- Classificação interno/externo dos sistemas de rotina.
ALTER TABLE "sistema_externo" ADD COLUMN "origem" TEXT NOT NULL DEFAULT 'interno';

UPDATE "sistema_externo"
SET "origem" = 'externo'
WHERE lower("nome") LIKE '%nomus%'
   OR lower("url") LIKE '%nomus%';
