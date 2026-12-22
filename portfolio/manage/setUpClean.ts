// Removes the test data created by `yarn setUpBase` (records with isSeed = true). Your real data is untouched.
// Usage: yarn setUpClean
import "dotenv/config";
import { prisma } from "../src/lib/prisma";
import { cleanSeed } from "./lib/seed";

cleanSeed()
  .then(({ experiences, organizations }) =>
    console.log(`Removed ${experiences} test experiences and ${organizations} test organizations.`),
  )
  .catch((err) => {
    console.error(`Error: ${err instanceof Error ? err.message : err}`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
