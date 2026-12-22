-- AlterTable
ALTER TABLE "experience" ADD COLUMN     "description" TEXT,
ADD COLUMN     "descriptionEn" TEXT,
ADD COLUMN     "roleEn" TEXT,
ADD COLUMN     "summaryEn" TEXT,
ADD COLUMN     "titleEn" TEXT;

-- AlterTable
ALTER TABLE "experience_attachment" ADD COLUMN     "nameEn" TEXT;

-- AlterTable
ALTER TABLE "experience_section" ADD COLUMN     "contentEn" TEXT,
ADD COLUMN     "titleEn" TEXT;

-- AlterTable
ALTER TABLE "language" ADD COLUMN     "nameEn" TEXT;

-- AlterTable
ALTER TABLE "language_certificate" ADD COLUMN     "descriptionEn" TEXT,
ADD COLUMN     "titleEn" TEXT;
