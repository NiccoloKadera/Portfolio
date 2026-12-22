import { prisma } from "../../src/lib/prisma";

// Deletes only the test data created by setUpBase (isSeed = true).
// Sections, gallery links and attachments of those experiences go with them (onDelete: Cascade).
export async function cleanSeed() {
  const experiences = await prisma.experience.deleteMany({ where: { isSeed: true } });
  const organizations = await prisma.organization.deleteMany({ where: { isSeed: true } });
  return { experiences: experiences.count, organizations: organizations.count };
}
