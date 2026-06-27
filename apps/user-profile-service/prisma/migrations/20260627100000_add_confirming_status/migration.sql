-- Mirror the order-service lifecycle: a placed/paid order now waits in CONFIRMING
-- for the restaurant to accept it before COOKING. The order snapshot stores this
-- status, so the read-model enum must carry the value too.
ALTER TYPE "OrderStatus" ADD VALUE 'CONFIRMING' BEFORE 'COOKING';
