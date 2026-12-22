import { Suspense } from "react";
import { getMessages, setRequestLocale } from "next-intl/server";
import PortfolioConsole from "@/components/blockfall/PortfolioConsole";
import { areaSlugOf, colorFor, type ConsoleArea, type ConsoleExperience, type ConsoleLabels, formatPeriod } from "@/components/blockfall/levels";
import type { Locale } from "@/i18n/routing";
import { prisma } from "@/lib/prisma";

const OWNER = "Niccolò Kadera";

export default async function Home({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);

  return (
    <main className="bg-background text-foreground">
      <Suspense fallback={null}>
        <Portfolio locale={locale as Locale} />
      </Suspense>
    </main>
  );
}

/** Published experiences, oldest first: the most recent one is the piece that closes the level */
async function Portfolio({ locale }: { locale: Locale }) {
  const [areaRows, rows, messages] = await Promise.all([
    prisma.area.findMany({ orderBy: [{ sortOrder: "asc" }, { nameEn: "asc" }] }),
    prisma.experience.findMany({
      where: { published: true, showInPortfolio: true },
      orderBy: [{ startDate: "asc" }, { sortOrder: "asc" }],
      include: { organization: true, sections: { orderBy: { sortOrder: "asc" } } },
    }),
    getMessages({ locale }),
  ]);
  const labels: ConsoleLabels = messages.console;
  const it = locale === "it";
  // English is the default; in Italian the …It text, or the English one when it's missing
  const pick = <T extends string | null>(english: T, italian: string | null) => (it && italian ? italian : english);

  // the levels: every area in its sortOrder; an experience without an area goes to the default one of its type
  const areas: ConsoleArea[] = areaRows.map((a) => ({
    id: a.id,
    name: pick(a.nameEn, a.nameIt),
    short: (it ? a.shortIt || a.nameIt : null) || a.shortEn || a.nameEn,
  }));
  const areaBySlug = new Map(areaRows.map((a) => [a.slug, a.id]));

  const experiences: ConsoleExperience[] = rows.map((e) => ({
    id: e.id,
    slug: e.slug,
    title: pick(e.titleEn, e.titleIt),
    role: pick(e.roleEn, e.roleIt),
    organization: e.organization?.name ?? null,
    period: formatPeriod(e, locale, labels.present),
    summary: pick(e.summaryEn, e.summaryIt),
    color: colorFor(e.id, e.color),
    area: e.areaId ?? areaBySlug.get(areaSlugOf(e.type)) ?? "",
    sections: e.sections.map((s) => ({ title: pick(s.titleEn, s.titleIt), content: pick(s.contentEn, s.contentIt) })),
  }));

  return <PortfolioConsole experiences={experiences} areas={areas} owner={OWNER} labels={labels} />;
}
