// Experience data used by the console, and how experiences are grouped into levels.

export type AreaId = "work" | "education" | "projects" | "certifications" | "other";

export type ConsoleExperience = {
  id: string;
  slug: string;
  title: string;
  role: string | null;
  organization: string | null;
  period: string;
  summary: string | null;
  color: string;
  area: AreaId;
  sections: { title: string | null; content: string }[];
};

/** One level per area; `number` is its position in the full run (1 = first area) */
export type Level = { id: AreaId; number: number; name: string; items: ConsoleExperience[] };

export const AREA_NAMES: Record<AreaId, string> = {
  work: "Lavoro",
  education: "Studi",
  projects: "Progetti",
  certifications: "Certificazioni",
  other: "Altro",
};

/** Maps the Prisma ExperienceType to a level of the console */
export function areaOf(type: string): AreaId {
  switch (type) {
    case "WORK":
    case "SIDE_WORK":
      return "work";
    case "EDUCATION":
    case "STUDY_ABROAD":
    case "AWAY_FROM_HOME_EDUCATION":
      return "education";
    case "PROJECT":
    case "HACKATHON":
      return "projects";
    case "CERTIFICATION":
    case "PUBLICATION":
      return "certifications";
    default:
      return "other";
  }
}

/** One level per area that has experiences, in a fixed area order; experiences keep their order */
export function buildLevels(all: ConsoleExperience[]): Level[] {
  const levels: Level[] = [];
  for (const id of Object.keys(AREA_NAMES) as AreaId[]) {
    const items = all.filter((e) => e.area === id);
    if (items.length) levels.push({ id, number: levels.length + 1, name: AREA_NAMES[id], items });
  }
  return levels;
}

const MONTHS = ["Gen", "Feb", "Mar", "Apr", "Mag", "Giu", "Lug", "Ago", "Set", "Ott", "Nov", "Dic"];
const fmt = (d: Date) => `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;

export function formatPeriod(start: Date | null, end: Date | null, ongoing: boolean) {
  if (!start) return "";
  if (ongoing || !end) return `${fmt(start)} – oggi`;
  return `${fmt(start)} – ${fmt(end)}`;
}

const FALLBACK_COLORS = ["#ff5a5f", "#ffb400", "#00a699", "#7b61ff", "#ff7a45", "#2ec4b6", "#3a86ff", "#8ac926"];

/** The experience colour, or a stable one derived from its id */
export function colorFor(id: string, color: string | null) {
  if (color && /^#[0-9a-f]{6}$/i.test(color)) return color;
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return FALLBACK_COLORS[h % FALLBACK_COLORS.length];
}
