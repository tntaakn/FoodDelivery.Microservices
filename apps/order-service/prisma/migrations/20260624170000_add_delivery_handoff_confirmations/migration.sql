-- Track the two-sided pickup handoff before an order can enter DELIVERING.
ALTER TABLE "Order"
ADD COLUMN "restaurantHandoffConfirmedAt" TIMESTAMP(3),
ADD COLUMN "shipperPickupConfirmedAt" TIMESTAMP(3);
