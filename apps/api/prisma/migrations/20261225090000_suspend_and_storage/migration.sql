-- AlterTable
ALTER TABLE "Organization" ADD COLUMN "suspendedAt" TIMESTAMP(3),
ADD COLUMN "suspendReason" TEXT;

-- AlterTable
ALTER TABLE "SupplierProfile" ADD COLUMN "aiImageUrls" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateIndex
CREATE INDEX "FileAsset_orgId_size_idx" ON "FileAsset"("orgId", "size");

-- CreateIndex
CREATE INDEX "FileAsset_messageId_createdAt_idx" ON "FileAsset"("messageId", "createdAt");

-- CreateIndex
CREATE INDEX "ProductImage_url_idx" ON "ProductImage"("url");
