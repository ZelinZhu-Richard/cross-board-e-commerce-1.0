-- Fast "contains" search over products and messages, in any script.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX "ProductTranslation_title_trgm" ON "ProductTranslation" USING gin (title gin_trgm_ops);
CREATE INDEX "Message_text_trgm" ON "Message" USING gin (text gin_trgm_ops);
CREATE INDEX "MessageTranslation_text_trgm" ON "MessageTranslation" USING gin (text gin_trgm_ops);
ALTER TABLE "PriceTier" ADD CONSTRAINT "PriceTier_positive" CHECK ("minQty" > 0 AND "unitPrice" > 0);
ALTER TABLE "ProductVariant" ADD CONSTRAINT "ProductVariant_stock_not_negative" CHECK (stock >= 0);
ALTER TABLE "CartItem" ADD CONSTRAINT "CartItem_quantity_positive" CHECK (quantity > 0);
