-- AlterTable
ALTER TABLE "QuoteRevision" ADD COLUMN "specVersion" INTEGER NOT NULL DEFAULT 0;

-- Offers made before this column existed get the sheet that was current when they were made.
UPDATE "QuoteRevision" r SET "specVersion" = COALESCE((
  SELECT MAX(s."version") FROM "SpecRevision" s JOIN "Quote" q ON q."conversationId" = s."conversationId"
  WHERE q."id" = r."quoteId" AND s."createdAt" <= r."createdAt"), 0);
