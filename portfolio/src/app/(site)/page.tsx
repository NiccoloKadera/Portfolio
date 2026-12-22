import type { Metadata } from "next";
import { Suspense } from "react";
import PortfolioConsole from "@/components/blockfall/PortfolioConsole";
import { areaOf, colorFor, type ConsoleExperience, formatPeriod } from "@/components/blockfall/levels";
import { prisma } from "@/lib/prisma";

export const metadata: Metadata = {
  title: "Niccolò Kadera – Portfolio",
  description: "Portfolio di Niccolò Kadera",
};

const OWNER = "Niccolò Kadera";

export default function Home() {
  return (
    <main className="bg-background text-foreground">
      <Suspense fallback={null}>
        <Portfolio />
      </Suspense>
    </main>
  );
}

/** Published experiences, oldest first: the most recent one is the piece that closes the level */
async function Portfolio() {
  const rows = await prisma.experience.findMany({
    where: { published: true, showInPortfolio: true },
    orderBy: [{ startDate: "asc" }, { sortOrder: "asc" }],
    include: { organization: true, sections: { orderBy: { sortOrder: "asc" } } },
  });

  const experiences: ConsoleExperience[] = rows.map((e) => ({
    id: e.id,
    slug: e.slug,
    title: e.title,
    role: e.role,
    organization: e.organization?.name ?? null,
    period: formatPeriod(e.startDate, e.endDate, e.isOngoing),
    summary: e.summary,
    color: colorFor(e.id, e.color),
    area: areaOf(e.type),
    sections: e.sections.map((s) => ({ title: s.title, content: s.content })),
  }));

  return <PortfolioConsole experiences={experiences} owner={OWNER} />;
}
