ALTER TABLE "recebimento_conferencia" ADD COLUMN "rncRegistroId" INTEGER;
ALTER TABLE "recebimento_conferencia" ADD COLUMN "rncNumero" TEXT;
ALTER TABLE "recebimento_conferencia" ADD COLUMN "rncVinculadoEm" DATETIME;
ALTER TABLE "recebimento_conferencia" ADD COLUMN "rncVinculadoPorLogin" TEXT;

ALTER TABLE "recebimento_conferencia_ciclo" ADD COLUMN "rncRegistroId" INTEGER;
ALTER TABLE "recebimento_conferencia_ciclo" ADD COLUMN "rncNumero" TEXT;
ALTER TABLE "recebimento_conferencia_ciclo" ADD COLUMN "rncVinculadoEm" DATETIME;
ALTER TABLE "recebimento_conferencia_ciclo" ADD COLUMN "rncVinculadoPorLogin" TEXT;
