-- AlterTable
ALTER TABLE "experience" ADD COLUMN     "areaId" TEXT;

-- CreateTable
CREATE TABLE "area" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "nameIt" TEXT,
    "shortEn" TEXT,
    "shortIt" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "area_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "area_slug_key" ON "area"("slug");

-- CreateIndex
CREATE INDEX "area_sortOrder_idx" ON "area"("sortOrder");

-- CreateIndex
CREATE INDEX "experience_areaId_idx" ON "experience"("areaId");

-- AddForeignKey
ALTER TABLE "experience" ADD CONSTRAINT "experience_areaId_fkey" FOREIGN KEY ("areaId") REFERENCES "area"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- The areas of the old site, in the order of the portfolio levels (10, 20…: room to insert between)
INSERT INTO "area" ("id", "slug", "nameEn", "nameIt", "shortEn", "shortIt", "sortOrder", "updatedAt") VALUES
  ('area_work', 'work', 'Work experience', 'Esperienze lavorative', 'Work', 'Lavoro', 10, CURRENT_TIMESTAMP),
  ('area_education', 'education', 'Education', 'Studi', NULL, NULL, 20, CURRENT_TIMESTAMP),
  ('area_study_abroad', 'studyAbroad', 'Study abroad and certifications', 'Esperienze di studio all''estero e certificazioni', 'Abroad', 'Estero', 30, CURRENT_TIMESTAMP),
  ('area_projects', 'projects', 'Projects', 'Progetti', NULL, NULL, 40, CURRENT_TIMESTAMP),
  ('area_certifications', 'certifications', 'Certifications', 'Certificazioni', NULL, NULL, 50, CURRENT_TIMESTAMP),
  ('area_other', 'other', 'Other', 'Altro', NULL, NULL, 60, CURRENT_TIMESTAMP),
  ('area_side_work', 'sideWork', 'Other work experience', 'Altre esperienze lavorative', 'Other work', 'Altro lavoro', 70, CURRENT_TIMESTAMP);

-- Each experience goes to the area of its type
UPDATE "experience" SET "areaId" = CASE "type"
  WHEN 'WORK' THEN 'area_work'
  WHEN 'SIDE_WORK' THEN 'area_side_work'
  WHEN 'EDUCATION' THEN 'area_education'
  WHEN 'AWAY_FROM_HOME_EDUCATION' THEN 'area_education'
  WHEN 'STUDY_ABROAD' THEN 'area_study_abroad'
  WHEN 'PROJECT' THEN 'area_projects'
  WHEN 'HACKATHON' THEN 'area_projects'
  WHEN 'CERTIFICATION' THEN 'area_certifications'
  WHEN 'PUBLICATION' THEN 'area_certifications'
  ELSE 'area_other'
END;
