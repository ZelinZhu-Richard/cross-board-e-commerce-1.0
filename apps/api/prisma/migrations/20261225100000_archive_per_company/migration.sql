-- Each company archives for itself. The old column stays, unused, so that the previous version keeps running during an update.
ALTER TABLE "Conversation" ADD COLUMN "buyerArchivedAt" TIMESTAMP(3), ADD COLUMN "supplierArchivedAt" TIMESTAMP(3);

-- Until now one click put a chat away for both companies. Those stay put away for both.
UPDATE "Conversation" SET "buyerArchivedAt" = "archivedAt", "supplierArchivedAt" = "archivedAt" WHERE "archivedAt" IS NOT NULL;
