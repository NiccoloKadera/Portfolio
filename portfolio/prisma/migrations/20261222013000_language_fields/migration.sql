-- One field per language (…En / …It) instead of an unnamed Italian field plus …En.
-- English becomes the default language: its fields are required, the Italian ones optional.
-- Columns are renamed, not dropped, so no data is lost.

-- experience
ALTER TABLE "experience" RENAME COLUMN "title" TO "titleIt";
ALTER TABLE "experience" RENAME COLUMN "role" TO "roleIt";
ALTER TABLE "experience" RENAME COLUMN "summary" TO "summaryIt";
ALTER TABLE "experience" RENAME COLUMN "description" TO "descriptionIt";
UPDATE "experience" SET "titleEn" = "titleIt" WHERE "titleEn" IS NULL;
ALTER TABLE "experience" ALTER COLUMN "titleEn" SET NOT NULL;
ALTER TABLE "experience" ALTER COLUMN "titleIt" DROP NOT NULL;

-- experience_section
ALTER TABLE "experience_section" RENAME COLUMN "title" TO "titleIt";
ALTER TABLE "experience_section" RENAME COLUMN "content" TO "contentIt";
UPDATE "experience_section" SET "contentEn" = "contentIt" WHERE "contentEn" IS NULL;
ALTER TABLE "experience_section" ALTER COLUMN "contentEn" SET NOT NULL;
ALTER TABLE "experience_section" ALTER COLUMN "contentIt" DROP NOT NULL;

-- experience_attachment
ALTER TABLE "experience_attachment" RENAME COLUMN "name" TO "nameIt";
UPDATE "experience_attachment" SET "nameEn" = "nameIt" WHERE "nameEn" IS NULL;
ALTER TABLE "experience_attachment" ALTER COLUMN "nameEn" SET NOT NULL;
ALTER TABLE "experience_attachment" ALTER COLUMN "nameIt" DROP NOT NULL;

-- language
ALTER TABLE "language" RENAME COLUMN "name" TO "nameIt";
UPDATE "language" SET "nameEn" = "nameIt" WHERE "nameEn" IS NULL;
ALTER TABLE "language" ALTER COLUMN "nameEn" SET NOT NULL;
ALTER TABLE "language" ALTER COLUMN "nameIt" DROP NOT NULL;

-- language_certificate
ALTER TABLE "language_certificate" RENAME COLUMN "title" TO "titleIt";
ALTER TABLE "language_certificate" RENAME COLUMN "description" TO "descriptionIt";
UPDATE "language_certificate" SET "titleEn" = "titleIt" WHERE "titleEn" IS NULL;
ALTER TABLE "language_certificate" ALTER COLUMN "titleEn" SET NOT NULL;
ALTER TABLE "language_certificate" ALTER COLUMN "titleIt" DROP NOT NULL;
