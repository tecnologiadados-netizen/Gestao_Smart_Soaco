-- PDV: tipo de emissão fiscal por empresa (nfce | nfe | ambas).
ALTER TABLE "pdv_empresa_config" ADD COLUMN "tipo_emissao_fiscal" TEXT NOT NULL DEFAULT 'ambas';
