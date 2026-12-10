-- TIMESTAMP(3) no SQLite impede o Prisma de ler a conferência.
-- A coluna ainda não tem valor gravado; recria como DATETIME.
ALTER TABLE "recebimento_conferencia" DROP COLUMN "rncAnexadoEm";
ALTER TABLE "recebimento_conferencia" ADD COLUMN "rncAnexadoEm" DATETIME;
