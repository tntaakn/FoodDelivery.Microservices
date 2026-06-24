-- Add shipper assignment metadata used by the restaurant and shipper boards.
ALTER TABLE "Order"
ADD COLUMN "assignedShipperId" TEXT,
ADD COLUMN "assignedShipperName" TEXT;

CREATE INDEX "Order_restaurantId_idx" ON "Order"("restaurantId");
CREATE INDEX "Order_assignedShipperId_idx" ON "Order"("assignedShipperId");
