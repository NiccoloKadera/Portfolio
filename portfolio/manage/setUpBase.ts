// Test data: creates N published experiences with lorem ipsum text, organizations and sections.
// Usage: yarn setUpBase [N]   (default 10)
// Everything is marked isSeed = true: `yarn setUpClean` removes exactly that.
// Running it again replaces the previous test data.
import "dotenv/config";
import type { ExperienceType } from "../src/generated/prisma/client";
import { prisma } from "../src/lib/prisma";
import { int, paragraph, pick, rng, sentence, title } from "./lib/lorem";
import { cleanSeed } from "./lib/seed";

const TYPES: ExperienceType[] = [
  "WORK", "WORK", "WORK", "SIDE_WORK", "EDUCATION", "EDUCATION", "STUDY_ABROAD",
  "PROJECT", "PROJECT", "HACKATHON", "CERTIFICATION", "PUBLICATION", "OTHER",
];
const ROLES = ["Developer", "Designer", "Researcher", "Student", "Intern", "Founder", "Engineer", "Consultant"];
const COLORS = [
  "#ff5a5f", "#ffb400", "#00a699", "#7b61ff", "#ff7a45", "#2ec4b6", "#e71d36", "#3a86ff",
  "#8ac926", "#ff006e", "#fb5607", "#06d6a0", "#118ab2", "#ef476f", "#ffd166", "#9b5de5",
];

async function main() {
  const n = Number(process.argv[2] ?? 10);
  if (!Number.isInteger(n) || n < 1 || n > 200) throw new Error("N must be an integer between 1 and 200.");

  const removed = await cleanSeed();
  if (removed.experiences) console.log(`Replaced previous test data (${removed.experiences} experiences).`);

  const r = rng(42); // fixed seed: same N, same data
  const orgCount = Math.max(2, Math.ceil(n / 3));
  const orgs = [];
  for (let i = 0; i < orgCount; i++) {
    const name = title(r, 1, 3);
    orgs.push(
      await prisma.organization.create({
        data: { name, website: `https://example.com/${name.toLowerCase().replace(/\s+/g, "-")}`, isSeed: true },
      }),
    );
  }

  // Chronological: experience 1 is the oldest, experience N the most recent (ongoing, started before today).
  // Durations and overlaps are chosen first, then the timeline is laid out backwards from today.
  const durations = Array.from({ length: n }, () => int(r, 3, 30));
  const overlaps = Array.from({ length: n }, () => int(r, 0, 4));
  const totalMonths = durations.reduce((a, m, i) => a + m - (i < n - 1 ? Math.min(overlaps[i], m - 1) : 0), 0);
  const now = new Date();
  let start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - totalMonths + 1, 1));
  for (let i = 0; i < n; i++) {
    const type = pick(r, TYPES);
    const months = durations[i];
    const end = new Date(start);
    end.setUTCMonth(end.getUTCMonth() + months);
    const isLast = i === n - 1;
    const name = title(r);

    await prisma.experience.create({
      data: {
        slug: `seed-${String(i + 1).padStart(3, "0")}-${name.toLowerCase().replace(/\s+/g, "-")}`,
        type,
        titleEn: name, // lorem ipsum: the same text in both languages
        titleIt: name,
        roleEn: type === "EDUCATION" || type === "STUDY_ABROAD" ? "Student" : pick(r, ROLES),
        summaryEn: sentence(r),
        color: COLORS[i % COLORS.length],
        organizationId: pick(r, orgs).id,
        startDate: start,
        endDate: isLast ? null : end,
        isOngoing: isLast,
        published: true,
        sortOrder: i,
        isSeed: true,
        sections: {
          create: Array.from({ length: int(r, 1, 3) }, (_, s) => ({
            titleEn: title(r),
            contentEn: paragraph(r),
            sortOrder: s,
          })),
        },
      },
    });

    start = new Date(end);
    start.setUTCMonth(start.getUTCMonth() - Math.min(overlaps[i], months - 1)); // some overlap
  }

  console.log(`Created ${n} test experiences and ${orgCount} organizations (lorem ipsum).`);
  console.log("Open http://localhost:3000 to see them, /admin to edit them. Remove them with `yarn setUpClean`.");
}

main()
  .catch((err) => {
    console.error(`Error: ${err instanceof Error ? err.message : err}`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
