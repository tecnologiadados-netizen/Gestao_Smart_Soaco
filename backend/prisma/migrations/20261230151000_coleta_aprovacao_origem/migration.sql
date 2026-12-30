-- Origem da decisão da aprovação da coleta (IP, aparelho/navegador e hostname quando houver).
ALTER TABLE "coleta_precos_aprovacao_link" ADD COLUMN "ipDecisao" TEXT;
ALTER TABLE "coleta_precos_aprovacao_link" ADD COLUMN "userAgentDecisao" TEXT;
ALTER TABLE "coleta_precos_aprovacao_link" ADD COLUMN "origemDecisao" TEXT;
ALTER TABLE "coleta_precos_aprovacao_link" ADD COLUMN "hostnameDecisao" TEXT;
ALTER TABLE "coleta_precos_aprovacao_link" ADD COLUMN "loginDecisao" TEXT;
