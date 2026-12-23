-- Congela no link da evidência a leitura referente da divergência.
ALTER TABLE "double_checkin_espelho_link" ADD COLUMN "linhasJson" TEXT;
ALTER TABLE "double_checkin_espelho_link" ADD COLUMN "semVinculo" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "double_checkin_espelho_link" ADD COLUMN "ordemLeitura" INTEGER;
ALTER TABLE "double_checkin_espelho_link" ADD COLUMN "congeladoEm" DATETIME;
