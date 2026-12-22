-- PDV: guarda condição e tipo escolhidos no balcão para gravar o pedido só depois da nota.
ALTER TABLE "pdv_venda" ADD COLUMN "id_condicao_pagamento" INTEGER;
ALTER TABLE "pdv_venda" ADD COLUMN "id_tipo_movimentacao" INTEGER;
