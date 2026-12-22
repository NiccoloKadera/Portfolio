// Copies the data of the old Django site (app FileSito) into this database.
// Experiences, organizations (ex associations) and attachments, in English (…En) and Italian (…It).
// Before the copy it removes the experiences a previous import made with the old field layout.
// Contact messages are not copied (they were tests), logos come later from the admin.
//
// Usage: OLD_DATABASE_URL="postgres://user:password@host/db?sslmode=verify-full" yarn importDjango
// Writes into the database of DATABASE_URL. Safe to run again: experiences are matched by slug,
// organizations by name, and the sections / attachments of an imported experience are rebuilt.
import "dotenv/config";
import { Client } from "pg";
import type { AttachmentType, DatePrecision, ExperienceType } from "../src/generated/prisma/client";
import { areaSlugOf } from "../src/components/blockfall/levels";
import { prisma } from "../src/lib/prisma";

const TYPES: Record<string, ExperienceType> = {
  WE: "WORK",
  OCWE: "SIDE_WORK", // out of context working experience
  EE: "EDUCATION",
  SAEC: "STUDY_ABROAD", // study abroad / English certifications
  CC: "CERTIFICATION",
  H: "HACKATHON",
  P: "PROJECT",
  SPUB: "PUBLICATION",
};
// display_date_type: how the old site printed the dates
const PRECISION: Record<number, DatePrecision> = { 0: "DAY", 1: "MONTH", 2: "YEAR" };

type OldExperience = {
  id: number;
  type: string;
  title_it: string | null;
  title_en: string | null;
  title: string;
  position_it: string | null;
  position_en: string | null;
  description_it: string | null;
  description_en: string | null;
  custom_html_it: string | null;
  custom_html_en: string | null;
  from_date: Date | null;
  to_date: Date | null;
  display_to_date: boolean;
  not_ended: boolean;
  display_date_type: number;
  index_to_display: number;
  show_on_portfolio_page: boolean;
  show_on_cv_page: boolean;
  association_id: number | null;
};
type OldAssociation = { id: number; name: string; link: string | null };
type OldAttachment = {
  id: number;
  experience_id: number;
  type: string;
  name_it: string | null;
  name_en: string | null;
  name: string;
  url: string | null;
  custom_html: string | null;
};

const clean = (s: string | null | undefined) => {
  const t = (s ?? "").replace(/\r\n?/g, "\n").trim();
  return t || null;
};

const slugify = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);

const decodeEntities = (s: string) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ");

/** The few tags the old custom HTML used, as Markdown: links, coloured labels (bold), paragraphs */
function htmlToMarkdown(html: string | null) {
  if (!html) return null;
  const md = html
    .replace(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href: string, text: string) => `[${text.trim()}](${decodeEntities(href)})`)
    // coloured labels ("Chapter 1:", "FRCCS 2024:") start a new paragraph, in bold
    .replace(/\s*<span\b[^>]*>([\s\S]*?)<\/span>\s*/gi, (_, text: string) => `\n\n**${text.trim()}** `)
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>\s*<p[^>]*>/gi, "\n\n")
    .replace(/<\/?[^>]+>/g, "");
  return clean(decodeEntities(md).replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n"));
}

/** Old attachment → new one: iframes become embeds, links to .pdf files PDFs, the rest links */
function convertAttachment(a: OldAttachment): { type: AttachmentType; url: string | null } {
  const iframe = a.custom_html?.match(/<iframe\b[^>]*src="([^"]+)"/i);
  if (iframe) return { type: "EMBED", url: decodeEntities(iframe[1]) };
  const url = clean(a.url);
  if (url && /\.pdf$|\/pdf$/i.test(url)) return { type: "PDF", url };
  return { type: "LINK", url };
}

async function main() {
  const source = process.env.OLD_DATABASE_URL;
  if (!source) throw new Error("Set OLD_DATABASE_URL to the old Django database.");
  const old = new Client({ connectionString: source });
  await old.connect();
  await old.query("SET default_transaction_read_only = on"); // never write to the old database

  const { rows: associations } = await old.query<OldAssociation>(`SELECT id, name, link FROM "FileSito_association" ORDER BY id`);
  const { rows: experiences } = await old.query<OldExperience>(`SELECT * FROM "FileSito_experience" ORDER BY id`);
  const { rows: attachments } = await old.query<OldAttachment>(`SELECT * FROM "FileSito_experience_attachment" ORDER BY id`);
  await old.end();

  // Organizations, matched by name
  const orgIds = new Map<number, string>();
  for (const a of associations) {
    const name = a.name.trim();
    const existing = await prisma.organization.findFirst({ where: { name } });
    const org = existing
      ? await prisma.organization.update({ where: { id: existing.id }, data: { website: clean(a.link) } })
      : await prisma.organization.create({ data: { name, website: clean(a.link) } });
    orgIds.set(a.id, org.id);
  }

  // Areas (levels of the portfolio) by slug: a new experience goes to the default area of its type
  const areaIds = new Map((await prisma.area.findMany()).map((a) => [a.slug, a.id]));

  // Experiences, matched by slug (the year tells apart experiences with the same title)
  const slugs = new Set<string>();
  const oldSlugs = new Set<string>();
  let replaced = 0;
  let sectionCount = 0;
  let attachmentCount = 0;
  for (const e of experiences) {
    // the slug comes from the English title (English is the default language)
    const titleEn = clean(e.title_en) ?? clean(e.title_it) ?? e.title;
    const year = e.from_date ? `-${e.from_date.getFullYear()}` : "";
    let slug = slugify(titleEn);
    if (slugs.has(slug)) slug += year;
    slugs.add(slug);
    // the first import used the Italian title for the slug: that copy is replaced by this one
    let oldSlug = slugify(clean(e.title_it) ?? e.title);
    if (oldSlugs.has(oldSlug)) oldSlug += year;
    oldSlugs.add(oldSlug);
    if (oldSlug !== slug) replaced += (await prisma.experience.deleteMany({ where: { slug: oldSlug, isSeed: false } })).count;

    const type = TYPES[e.type];
    if (!type) throw new Error(`Unknown experience type "${e.type}" (id ${e.id})`);
    const ongoing = e.not_ended;
    const data = {
      type,
      titleEn,
      titleIt: clean(e.title_it),
      roleEn: clean(e.position_en) ?? clean(e.position_it),
      roleIt: clean(e.position_it),
      descriptionEn: clean(e.description_en) ?? clean(e.description_it),
      descriptionIt: clean(e.description_it),
      organizationId: e.association_id ? (orgIds.get(e.association_id) ?? null) : null,
      startDate: e.from_date,
      endDate: ongoing ? null : e.to_date,
      isOngoing: ongoing,
      datePrecision: PRECISION[e.display_date_type] ?? "MONTH",
      showEndDate: e.display_to_date,
      sortOrder: e.index_to_display,
      showInPortfolio: e.show_on_portfolio_page,
      showInCv: e.show_on_cv_page,
      published: true,
    };

    // Sections: the description (also the PDF text), then the old custom page
    const sections = [
      { contentEn: data.descriptionEn, contentIt: data.descriptionIt },
      {
        contentEn: htmlToMarkdown(e.custom_html_en) ?? htmlToMarkdown(e.custom_html_it),
        contentIt: htmlToMarkdown(e.custom_html_it),
      },
    ]
      .filter((s): s is { contentEn: string; contentIt: string | null } => !!s.contentEn)
      .map((s, k) => ({ ...s, sortOrder: k }));

    const files = attachments
      .filter((a) => a.experience_id === e.id)
      .map((a, k) => ({
        ...convertAttachment(a),
        nameEn: clean(a.name_en) ?? clean(a.name_it) ?? a.name,
        nameIt: clean(a.name_it),
        sortOrder: k,
      }));

    await prisma.$transaction(async (tx) => {
      // the area is set only on creation: a re-import keeps the area chosen in the admin
      const areaId = areaIds.get(areaSlugOf(type)) ?? null;
      const exp = await tx.experience.upsert({ where: { slug }, create: { slug, areaId, ...data }, update: data });
      await tx.experienceSection.deleteMany({ where: { experienceId: exp.id } });
      await tx.experienceAttachment.deleteMany({ where: { experienceId: exp.id } });
      if (sections.length) await tx.experienceSection.createMany({ data: sections.map((s) => ({ ...s, experienceId: exp.id })) });
      if (files.length) await tx.experienceAttachment.createMany({ data: files.map((f) => ({ ...f, experienceId: exp.id })) });
    });
    sectionCount += sections.length;
    attachmentCount += files.length;
  }

  console.log(
    `Imported ${associations.length} organizations, ${experiences.length} experiences, ${sectionCount} sections, ${attachmentCount} attachments` +
      (replaced ? ` (replaced ${replaced} from the previous import).` : "."),
  );
}

main()
  .catch((err) => {
    console.error(`Error: ${err instanceof Error ? err.message : err}`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
