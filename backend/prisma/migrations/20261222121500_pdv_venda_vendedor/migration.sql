-- PDV: guarda o vendedor escolhido no balcão para o pedido e o documento de saída.
ALTER TABLE "pdv_venda" ADD COLUMN "id_pessoa_vendedor" INTEGER;
