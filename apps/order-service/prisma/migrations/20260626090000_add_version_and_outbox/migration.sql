-- Optimistic-concurrency token so the Order aggregate can own its own mutations
-- (shipper assignment, two-sided handoff, timeout cancellation) instead of raw
-- conditional updateMany calls.
ALTER TABLE "Order" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 0;

-- The timeout sweep scans PENDING orders by age.
CREATE INDEX "Order_status_createdAt_idx" ON "Order"("status", "createdAt");

-- Transactional Outbox: integration events are written here in the same
-- transaction as the Order change, then a relay publishes them with confirms.
CREATE TYPE "OutboxStatus" AS ENUM ('PENDING', 'PUBLISHED', 'FAILED');

CREATE TABLE "OutboxMessage" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "eventName" TEXT NOT NULL,
    "queue" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "OutboxStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "availableAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OutboxMessage_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "OutboxMessage_status_availableAt_idx" ON "OutboxMessage"("status", "availableAt");
