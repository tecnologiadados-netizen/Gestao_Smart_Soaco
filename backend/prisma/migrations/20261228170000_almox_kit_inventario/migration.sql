-- Setor 45 é o ALMOXARIFADO KITS - GESTÃO SMART. O saldo anterior não pertence a esse setor.
ALTER TABLE "almox_kit_saldo_nomus" ADD COLUMN "id_movimento_inventario" INTEGER;
ALTER TABLE "almox_kit_saldo_nomus" ADD COLUMN "inventario_em" DATETIME;
ALTER TABLE "almox_kit_saldo_nomus" ADD COLUMN "saldo_inventario" REAL;

CREATE TABLE "almox_kit_estorno" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "tipo" TEXT NOT NULL,
    "registro_id" INTEGER NOT NULL,
    "quantidade" REAL NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "almox_kit_estorno_tipo_registro_id_idx" ON "almox_kit_estorno"("tipo", "registro_id");

DELETE FROM "almox_kit_saldo_nomus";
DELETE FROM "config" WHERE "key" = 'almox_kits.corte_em';
