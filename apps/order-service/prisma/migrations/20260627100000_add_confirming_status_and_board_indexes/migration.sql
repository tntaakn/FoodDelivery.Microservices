-- New lifecycle state: an order that is placed/paid but still needs the
-- restaurant to accept it before it starts being prepared (COOKING). COD and
-- paid-VNPay orders both land here first; the restaurant confirm moves it on.
ALTER TYPE "OrderStatus" ADD VALUE 'CONFIRMING' BEFORE 'COOKING';

-- Board queries are "WHERE <owner> ORDER BY createdAt DESC LIMIT n". With the
-- large evaluation dataset, these composite indexes keep each board query
-- bounded instead of scanning every order for the owner.
CREATE INDEX "Order_customerId_createdAt_idx" ON "Order"("customerId", "createdAt");
CREATE INDEX "Order_restaurantId_createdAt_idx" ON "Order"("restaurantId", "createdAt");
CREATE INDEX "Order_assignedShipperId_createdAt_idx" ON "Order"("assignedShipperId", "createdAt");
