-- AlterTable
ALTER TABLE "OrderItem" ADD COLUMN "imageIsAi" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "OrderEvent" ADD COLUMN "noteLocale" TEXT,
ADD COLUMN "noteOrgId" TEXT,
ADD COLUMN "noteTranslations" JSONB NOT NULL DEFAULT '{}';

-- Orders made before this column existed: the label is known as long as the picture is still on the same product or is an upload. Another product may flag the same address wrongly.
UPDATE "OrderItem" i SET "imageIsAi" = true WHERE i."imageUrl" IS NOT NULL AND (
  EXISTS (SELECT 1 FROM "ProductImage" p WHERE p."productId" = i."productId" AND p."url" = i."imageUrl" AND p."isAi")
  OR EXISTS (SELECT 1 FROM "FileAsset" f WHERE '/api/files/' || f."id" = i."imageUrl" AND f."isAi"));

-- The language of notes written before, by the same rule of thumb as detectLocale. They are not translated afterwards.
UPDATE "OrderEvent" SET "noteLocale" = CASE WHEN "note" ~ '[一-鿿]' THEN 'zh' WHEN "note" ~ '[A-Za-z]' THEN 'en' END WHERE "note" IS NOT NULL;
