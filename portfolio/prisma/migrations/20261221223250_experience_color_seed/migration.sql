-- Block colour for the portfolio
ALTER TABLE "experience" ADD COLUMN "color" TEXT;

-- Marks test data created by `yarn setUpBase` (removed by `yarn setUpClean`)
ALTER TABLE "experience" ADD COLUMN "isSeed" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "organization" ADD COLUMN "isSeed" BOOLEAN NOT NULL DEFAULT false;

-- The photo contact form is no longer needed
ALTER TABLE "contact_message" DROP COLUMN "photoId";
