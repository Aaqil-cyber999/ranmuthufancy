// One-off additive schema migration for production hardening.
// Safe & idempotent: only creates the RefreshToken table and adds two nullable
// audit columns to StockMovement. Run: node -r ts-node/register prisma/apply-hardening-migration.ts
import { PrismaClient } from '@prisma/client';
import dotenv from 'dotenv';
import path from 'path';
dotenv.config({ path: path.join(__dirname, '..', '.env') });

const prisma = new PrismaClient();

async function main() {
  console.log('Applying additive hardening migration...');

  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "RefreshToken" (
      "id" TEXT NOT NULL,
      "tokenHash" TEXT NOT NULL,
      "userId" TEXT NOT NULL,
      "userAgent" TEXT,
      "ipAddress" TEXT,
      "expiresAt" TIMESTAMP(3) NOT NULL,
      "revokedAt" TIMESTAMP(3),
      "replacedByTokenId" TEXT,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "RefreshToken_pkey" PRIMARY KEY ("id"),
      CONSTRAINT "RefreshToken_tokenHash_key" UNIQUE ("tokenHash"),
      CONSTRAINT "RefreshToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
    )
  `);
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "RefreshToken_userId_idx" ON "RefreshToken" ("userId")`);
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "RefreshToken_expiresAt_idx" ON "RefreshToken" ("expiresAt")`);

  await prisma.$executeRawUnsafe(`ALTER TABLE "StockMovement" ADD COLUMN IF NOT EXISTS "prevQuantity" INTEGER`);
  await prisma.$executeRawUnsafe(`ALTER TABLE "StockMovement" ADD COLUMN IF NOT EXISTS "newQuantity" INTEGER`);

  // Atomic return availability: tracks how much of each sale line has been returned
  // so concurrent returns can be serialized by a conditional UPDATE on the row.
  await prisma.$executeRawUnsafe(`ALTER TABLE "SaleItem" ADD COLUMN IF NOT EXISTS "returnedQty" INTEGER NOT NULL DEFAULT 0`);
  // Backfill returnedQty from the historical returns for existing sales.
  await prisma.$executeRawUnsafe(`
    UPDATE "SaleItem" si
    SET "returnedQty" = COALESCE((
      SELECT SUM(ri.quantity)
      FROM "ReturnItem" ri
      INNER JOIN "Return" r ON r.id = ri."returnId"
      WHERE r."saleId" = si."saleId" AND ri."productId" = si."productId"
    ), 0)
  `);

  console.log('Done.');
}

main()
  .catch((e) => {
    console.error('Migration failed:', e.message);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
