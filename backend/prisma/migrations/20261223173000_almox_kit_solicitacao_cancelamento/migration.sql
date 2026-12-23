-- Cancelamento da solicitação de kits.
ALTER TABLE "almox_kit_solicitacao" ADD COLUMN "cancelada_em" DATETIME;
ALTER TABLE "almox_kit_solicitacao" ADD COLUMN "cancelada_por_id" INTEGER;
ALTER TABLE "almox_kit_solicitacao" ADD COLUMN "cancelada_por_nome" TEXT;
ALTER TABLE "almox_kit_solicitacao" ADD COLUMN "motivo_cancelamento" TEXT;
