-- Rename Better Auth's "name" to "firstName" (keeps existing data)
ALTER TABLE "user" RENAME COLUMN "name" TO "firstName";

-- Add lastName and the username plugin fields
ALTER TABLE "user" ADD COLUMN "lastName" TEXT,
ADD COLUMN "username" TEXT,
ADD COLUMN "displayUsername" TEXT;

CREATE UNIQUE INDEX "user_username_key" ON "user"("username");
