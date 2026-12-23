-- Setor de produção que requisitou os kits; vira o destino fixo da saída.
ALTER TABLE "almox_kit_solicitacao" ADD COLUMN "id_setor_requisitante" INTEGER;
ALTER TABLE "almox_kit_solicitacao" ADD COLUMN "nome_setor_requisitante" TEXT;
