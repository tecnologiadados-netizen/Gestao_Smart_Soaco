-- AlterTable
ALTER TABLE "sycro_order_history" ADD COLUMN "reply_to_history_id" INTEGER;

-- CreateIndex
CREATE INDEX "sycro_order_history_reply_to_history_id_idx" ON "sycro_order_history"("reply_to_history_id");
