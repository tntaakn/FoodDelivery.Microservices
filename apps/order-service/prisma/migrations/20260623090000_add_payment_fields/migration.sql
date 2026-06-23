-- Add payment metadata to orders.
CREATE TYPE "PaymentMethod" AS ENUM ('COD', 'VNPAY');

ALTER TABLE "Order"
ADD COLUMN "paymentMethod" "PaymentMethod" NOT NULL DEFAULT 'COD',
ADD COLUMN "paymentUrl" TEXT;
