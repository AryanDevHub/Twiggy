-- Stage 4: Group Ordering Tables (additive, non-destructive)
CREATE TABLE IF NOT EXISTS "GroupOrder" (
  "id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "hostUserId" TEXT NOT NULL,
  "restaurantId" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'OPEN',
  "placedOrderId" TEXT,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "GroupOrder_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "GroupOrder_hostUserId_fkey" FOREIGN KEY ("hostUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "GroupOrder_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "GroupOrder_code_key" ON "GroupOrder"("code");
CREATE INDEX IF NOT EXISTS "GroupOrder_hostUserId_idx" ON "GroupOrder"("hostUserId");
CREATE INDEX IF NOT EXISTS "GroupOrder_restaurantId_idx" ON "GroupOrder"("restaurantId");
CREATE INDEX IF NOT EXISTS "GroupOrder_status_expiresAt_idx" ON "GroupOrder"("status", "expiresAt");

CREATE TABLE IF NOT EXISTS "GroupOrderParticipant" (
  "id" TEXT NOT NULL,
  "groupOrderId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "displayName" TEXT NOT NULL,
  "diet" TEXT NOT NULL,
  "allergens" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "GroupOrderParticipant_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "GroupOrderParticipant_groupOrderId_fkey" FOREIGN KEY ("groupOrderId") REFERENCES "GroupOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "GroupOrderParticipant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "GroupOrderParticipant_groupOrderId_userId_key" ON "GroupOrderParticipant"("groupOrderId", "userId");

CREATE TABLE IF NOT EXISTS "GroupOrderItem" (
  "id" TEXT NOT NULL,
  "groupOrderId" TEXT NOT NULL,
  "participantId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "dishId" TEXT NOT NULL,
  "quantity" INTEGER NOT NULL DEFAULT 1,
  "specialInstructions" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "GroupOrderItem_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "GroupOrderItem_groupOrderId_fkey" FOREIGN KEY ("groupOrderId") REFERENCES "GroupOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "GroupOrderParticipant_participantId_fkey" FOREIGN KEY ("participantId") REFERENCES "GroupOrderParticipant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "GroupOrderItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "GroupOrderItem_dishId_fkey" FOREIGN KEY ("dishId") REFERENCES "Dish"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "GroupOrderItem_groupOrderId_idx" ON "GroupOrderItem"("groupOrderId");
CREATE INDEX IF NOT EXISTS "GroupOrderItem_userId_idx" ON "GroupOrderItem"("userId");
