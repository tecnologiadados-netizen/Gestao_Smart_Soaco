ALTER TABLE "sgq_avaliacao_fornecedor" ADD COLUMN "idDocumentoEstoque" INTEGER;
ALTER TABLE "sgq_avaliacao_fornecedor" ADD COLUMN "origem" TEXT;
CREATE INDEX "sgq_avaliacao_fornecedor_idDocumentoEstoque_idx" ON "sgq_avaliacao_fornecedor"("idDocumentoEstoque");

ALTER TABLE "recebimento_conferencia" ADD COLUMN "rncNomeArquivo" TEXT;
ALTER TABLE "recebimento_conferencia" ADD COLUMN "rncCaminhoArquivo" TEXT;
ALTER TABLE "recebimento_conferencia" ADD COLUMN "rncMimeType" TEXT;
ALTER TABLE "recebimento_conferencia" ADD COLUMN "rncAnexadoEm" DATETIME;
ALTER TABLE "recebimento_conferencia" ADD COLUMN "rncAnexadoPorLogin" TEXT;
