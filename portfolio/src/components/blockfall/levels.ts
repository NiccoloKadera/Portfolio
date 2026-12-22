// Experience data used by the console, and how experiences are grouped into levels.

/** An area of the portfolio (db: Area), already in the page language; the list is in level order */
export type ConsoleArea = { id: string; name: string; short: string };

export type ConsoleExperience = {
  id: string;
  slug: string;
  title: string;
  role: string | null;
  organization: string | null;
  period: string;
  summary: string | null;
  color: string;
  /** id of its ConsoleArea */
  area: string;
  sections: { title: string | null; content: string }[];
};

/** Every text of the console in the page language (messages/<locale>.json, "console") */
export type ConsoleLabels = {
  screen: {
    pressStart: string;
    startEnter: string;
    noExperiences: string;
    menu: string;
    start: string;
    levels: string;
    ok: string;
    back: string;
    play: string;
    block: string;
    level: string;
    scroll: string;
    levelUp: string;
    complete: string;
    toMenu: string;
    confirm: string;
    close: string;
  };
  page: { level: string; close: string; keepScrolling: string };
  aria: {
    screen: string;
    power: string;
    zoom: string;
    up: string;
    down: string;
    left: string;
    right: string;
    cartridge: string;
  };
  present: string;
};

/** One level per area; `number` is its position in the full run (1 = first area).
 *  name: full area name (banners, pages); short: fits the narrow spots of the screen (status bar, menus) */
export type Level = { id: string; number: number; name: string; short: string; items: ConsoleExperience[] };

/** Default area (Area.slug) of an ExperienceType, for experiences without an area: also used by the imports */
export function areaSlugOf(type: string): string {
  switch (type) {
    case "WORK":
      return "work";
    case "SIDE_WORK": // "other work experience" on the old site: a level of its own
      return "sideWork";
    case "EDUCATION":
    case "AWAY_FROM_HOME_EDUCATION":
      return "education";
    case "STUDY_ABROAD": // "study abroad experiences and certifications" on the old site: language schools, Erasmus, KET/PET/TOEIC
      return "studyAbroad";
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

/** One level per area that has experiences, in the order of the areas (Area.sortOrder); experiences keep their order */
export function buildLevels(all: ConsoleExperience[], areas: ConsoleArea[]): Level[] {
  const levels: Level[] = [];
  for (const area of areas) {
    const items = all.filter((e) => e.area === area.id);
    if (items.length) levels.push({ ...area, number: levels.length + 1, items });
  }
  return levels;
}

type Dated = {
  startDate: Date | null;
  endDate: Date | null;
  isOngoing: boolean;
  showEndDate: boolean;
  datePrecision: "DAY" | "MONTH" | "YEAR";
};

/** "Set 2021 – Dic 2021", "2019", "24 nov 2023 – oggi"…: as precise as the experience says, in the page language */
export function formatPeriod(e: Dated, locale: string, present: string) {
  if (!e.startDate) return "";
  const options: Intl.DateTimeFormatOptions =
    e.datePrecision === "YEAR"
      ? { year: "numeric", timeZone: "UTC" }
      : e.datePrecision === "DAY"
        ? { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }
        : { month: "short", year: "numeric", timeZone: "UTC" };
  const fmt = new Intl.DateTimeFormat(locale, options);
  const from = fmt.format(e.startDate);
  if (e.isOngoing || !e.endDate) return `${from} – ${present}`;
  const to = fmt.format(e.endDate);
  if (!e.showEndDate || to === from) return from;
  return `${from} – ${to}`;
}

const FALLBACK_COLORS = ["#ff5a5f", "#ffb400", "#00a699", "#7b61ff", "#ff7a45", "#2ec4b6", "#3a86ff", "#8ac926"];

/** The experience colour, or a stable one derived from its id */
export function colorFor(id: string, color: string | null) {
  if (color && /^#[0-9a-f]{6}$/i.test(color)) return color;
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return FALLBACK_COLORS[h % FALLBACK_COLORS.length];
}
