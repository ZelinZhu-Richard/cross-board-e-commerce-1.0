-- An offer says what its production days count from, which designs go with it, and carries every translation of its words.
ALTER TABLE "QuoteRevision" ADD COLUMN "leadTimeFrom" TEXT NOT NULL DEFAULT 'FIRST_PAYMENT',
ADD COLUMN "designVersionIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "translations" JSONB NOT NULL DEFAULT '{}';

-- Note translations move into the new column. The old one stays, unused, so that the previous version keeps running during an update.
UPDATE "QuoteRevision" r SET "translations" = (
  SELECT jsonb_object_agg(t.key, jsonb_build_object(r."note", jsonb_build_object('text', t.value, 'issues', NULL))) FROM jsonb_each_text(r."noteTranslations") t
) WHERE r."note" IS NOT NULL AND r."noteTranslations" <> '{}'::jsonb;

-- Until now every line of a quote about a product became that product on the order, without the offer saying so. Now the offer says it.
UPDATE "QuoteRevision" r SET "items" = (
  SELECT jsonb_agg(i.value || jsonb_build_object('productId', c."productId") ORDER BY i.ordinality) FROM jsonb_array_elements(r."items") WITH ORDINALITY i
) FROM "Quote" q JOIN "Conversation" c ON c.id = q."conversationId"
WHERE r."quoteId" = q.id AND c."productId" IS NOT NULL AND jsonb_array_length(r."items") > 0;

-- An order can have several designs. The old column stays, unused.
CREATE TABLE "OrderDesign" (
    "orderId" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "addedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderDesign_pkey" PRIMARY KEY ("orderId","versionId")
);
CREATE INDEX "OrderDesign_versionId_idx" ON "OrderDesign"("versionId");
ALTER TABLE "OrderDesign" ADD CONSTRAINT "OrderDesign_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OrderDesign" ADD CONSTRAINT "OrderDesign_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "DesignVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;
INSERT INTO "OrderDesign" ("orderId", "versionId", "createdAt") SELECT "id", "designVersionId", "createdAt" FROM "Order" WHERE "designVersionId" IS NOT NULL;

-- Until when an unpaid order from the cart keeps its goods. Orders already placed keep the 48 hours they were promised.
-- Only demo companies trading with each other keep theirs for good.
ALTER TABLE "Order" ADD COLUMN "payBy" TIMESTAMP(3);
UPDATE "Order" o SET "payBy" = o."createdAt" + INTERVAL '48 hours' FROM "Organization" s
WHERE s.id = o."supplierOrgId" AND o."quoteId" IS NULL AND NOT (o."isDemo" AND s."isDemo");

CREATE INDEX "Order_conversationId_idx" ON "Order"("conversationId");
CREATE INDEX "Order_status_payBy_idx" ON "Order"("status", "payBy");
CREATE INDEX "OrderItem_productId_idx" ON "OrderItem"("productId");
CREATE INDEX "OrderItem_variantId_idx" ON "OrderItem"("variantId");

-- The demo offers. The tote order's note counts its 25 days from the approved sample, and now the terms do too.
UPDATE "QuoteRevision" SET "leadTimeFrom" = 'SAMPLE_APPROVAL' WHERE "id" = 'demo_revision_tote_3';
UPDATE "QuoteRevision" r SET "translations" = jsonb_set(r."translations", '{zh}', COALESCE(r."translations"->'zh', '{}'::jsonb) || jsonb_build_object(p.en, jsonb_build_object('text', p.zh, 'issues', NULL)))
FROM (VALUES ('Nansha', '南沙'), ('Portland', '波特兰'), ('Xiamen', '厦门'), ('Ningbo', '宁波')) AS p(en, zh)
WHERE r."id" LIKE 'demo\_revision\_%' AND r."incotermPlace" = p.en;
