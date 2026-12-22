// Everything on the console screen is drawn here, pixel by pixel, on a small canvas
// (SCREEN_W x SCREEN_H) that CSS scales up without smoothing.

import { SHAPES, type ShapeId, shapeHeight, shapeWidth } from "./pieces";
import type { Layout, Placement } from "./solver";

export const SCREEN_W = 144;
export const SCREEN_H = 176;

export const PAL = {
  // Muted pea-green LCD, four shades
  bg: "#a9b97a",
  grid: "#a1b172",
  well: "#98a96a",
  frame: "#4a5d36",
  text: "#1d2b17",
  dim: "#4a5d36",
  accent: "#1d2b17",
};

/* ---------- Scroll timeline of one experience (fractions of its segment) ---------- */
export const T = {
  dropEnd: 0.5, // the piece has landed
  zoomInEnd: 0.64, // fully zoomed into the piece
  holdEnd: 0.86, // its page stays open until here
  zoomOutEnd: 0.98, // back to the console
};

type Ctx = CanvasRenderingContext2D;

/* ---------- Text shown on the screen, in the page language (set by the console component) ---------- */
export type ScreenLabels = {
  pressStart: string;
  startEnter: string;
  noExperiences: string;
  block: string;
  level: string;
  scroll: string;
  levelUp: string;
  complete: string;
  toMenu: string;
  confirm: string;
  close: string;
};
const L: ScreenLabels = {
  pressStart: "PREMI START",
  startEnter: "START / INVIO",
  noExperiences: "NESSUNA ESPERIENZA",
  block: "BLOCCO",
  level: "LIVELLO",
  scroll: "SCORRI v",
  levelUp: "LEVEL UP!",
  complete: "COMPLETATO!",
  toMenu: "A MENU",
  confirm: "A O CLICK PER CONFERMARE",
  close: "B CHIUDI",
};
export function setScreenLabels(labels: ScreenLabels) {
  for (const k of Object.keys(L) as (keyof ScreenLabels)[]) L[k] = labels[k];
}
export type Rect = { x: number; y: number; w: number; h: number };

/* ---------- Colours ---------- */
function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
/** amt > 0 mixes towards white, < 0 towards black */
export function shade(hex: string, amt: number) {
  const [r, g, b] = rgb(hex);
  const t = amt > 0 ? 255 : 0;
  const a = Math.abs(amt);
  const c = (v: number) => Math.round(v + (t - v) * a);
  return `rgb(${c(r)},${c(g)},${c(b)})`;
}
export function isLight(hex: string) {
  const [r, g, b] = rgb(hex);
  return 0.299 * r + 0.587 * g + 0.114 * b > 150;
}

/* ---------- 5-row bitmap font: glyphs are 3 pixels wide (M, N, W are wider) ---------- */
const FONT: Record<string, string> = {
  A: ".#.|#.#|###|#.#|#.#", B: "##.|#.#|##.|#.#|##.", C: ".##|#..|#..|#..|.##", D: "##.|#.#|#.#|#.#|##.",
  E: "###|#..|##.|#..|###", F: "###|#..|##.|#..|#..", G: ".##|#..|#.#|#.#|.##", H: "#.#|#.#|###|#.#|#.#",
  I: "###|.#.|.#.|.#.|###", J: "..#|..#|..#|#.#|.#.", K: "#.#|#.#|##.|#.#|#.#", L: "#..|#..|#..|#..|###",
  M: "#...#|##.##|#.#.#|#...#|#...#", N: "#..#|##.#|#.##|#..#|#..#", O: ".#.|#.#|#.#|#.#|.#.", P: "##.|#.#|##.|#..|#..",
  Q: ".#.|#.#|#.#|##.|.##", R: "##.|#.#|##.|#.#|#.#", S: ".##|#..|.#.|..#|##.", T: "###|.#.|.#.|.#.|.#.",
  U: "#.#|#.#|#.#|#.#|###", V: "#.#|#.#|#.#|#.#|.#.", W: "#...#|#...#|#.#.#|##.##|#...#", X: "#.#|#.#|.#.|#.#|#.#",
  Y: "#.#|#.#|.#.|.#.|.#.", Z: "###|..#|.#.|#..|###", 0: "###|#.#|#.#|#.#|###", 1: ".#.|##.|.#.|.#.|###",
  2: "##.|..#|.#.|#..|###", 3: "##.|..#|.#.|..#|##.", 4: "#.#|#.#|###|..#|..#", 5: "###|#..|##.|..#|##.",
  6: ".##|#..|###|#.#|###", 7: "###|..#|.#.|.#.|.#.", 8: "###|#.#|###|#.#|###", 9: "###|#.#|###|..#|##.",
  " ": "...|...|...|...|...", ".": "...|...|...|...|.#.", ",": "...|...|...|.#.|#..", ":": "...|.#.|...|.#.|...",
  "-": "...|...|###|...|...", "–": "...|...|###|...|...", "_": "...|...|...|...|###", "/": "..#|..#|.#.|#..|#..",
  "!": ".#.|.#.|.#.|...|.#.", "?": "##.|..#|.#.|...|.#.", "'": ".#.|.#.|...|...|...", ">": "#..|.#.|..#|.#.|#..",
  "<": "..#|.#.|#..|.#.|..#", "(": ".#.|#..|#..|#..|.#.", ")": ".#.|..#|..#|..#|.#.", "+": "...|.#.|###|.#.|...",
  "&": ".#.|#.#|.#.|#.#|.##", "%": "#.#|..#|.#.|#..|#.#", "·": "...|...|.#.|...|...", v: "...|...|#.#|#.#|.#.",
  "^": ".#.|#.#|...|...|...",
};
type Glyph = { width: number; px: [number, number][] };
const GLYPHS = new Map<string, Glyph>();
for (const [ch, def] of Object.entries(FONT)) {
  const rows = def.split("|");
  const px: [number, number][] = [];
  rows.forEach((row, y) => [...row].forEach((c, x) => c === "#" && px.push([x, y])));
  GLYPHS.set(ch, { width: rows[0].length, px });
}
const glyph = (ch: string) => GLYPHS.get(ch) ?? GLYPHS.get("?")!;


export const normalizeText = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();

export const textWidth = (s: string, scale = 1) => {
  const text = normalizeText(s);
  if (!text) return 0;
  let w = -1; // no spacing after the last glyph
  for (const ch of text) w += glyph(ch).width + 1;
  return w * scale;
};

export function drawText(
  ctx: Ctx,
  s: string,
  x: number,
  y: number,
  color: string,
  scale = 1,
  align: "left" | "center" | "right" = "left",
) {
  const text = normalizeText(s);
  let cx = align === "left" ? x : align === "center" ? x - Math.floor(textWidth(text, scale) / 2) : x - textWidth(text, scale);
  ctx.fillStyle = color;
  for (const ch of text) {
    const g = glyph(ch);
    for (const [gx, gy] of g.px) ctx.fillRect(cx + gx * scale, y + gy * scale, scale, scale);
    cx += (g.width + 1) * scale;
  }
}

/** Splits text into lines of at most maxChars (about 4px each), cutting with ".." if it doesn't fit in maxLines */
export function wrapText(s: string, maxChars: number, maxLines: number) {
  const fits = (t: string) => textWidth(t) <= maxChars * 4 - 1;
  const words = normalizeText(s).split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (let w of words) {
    while (!fits(w)) {
      if (line) {
        lines.push(line);
        line = "";
      }
      let k = maxChars;
      while (k > 1 && !fits(w.slice(0, k))) k--;
      lines.push(w.slice(0, k));
      w = w.slice(k);
    }
    if (!line) line = w;
    else if (fits(line + " " + w)) line += " " + w;
    else {
      lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] = lines[maxLines - 1].slice(0, maxChars - 2) + "..";
  }
  return lines;
}

/* ---------- Primitives ---------- */
/** Plain background: the LCD texture (pixel grid, uneven light, grain) is an overlay in CSS */
function background(ctx: Ctx) {
  ctx.fillStyle = PAL.bg;
  ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
}

/** One cell of a piece, with a bevel computed from its colour */
export function drawBlock(ctx: Ctx, x: number, y: number, cs: number, color: string, flash = false) {
  if (flash) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(x, y, cs, cs);
    return;
  }
  ctx.fillStyle = color;
  ctx.fillRect(x, y, cs, cs);
  if (cs < 4) return;
  ctx.fillStyle = shade(color, 0.45);
  ctx.fillRect(x, y, cs - 1, 1);
  ctx.fillRect(x, y, 1, cs - 1);
  ctx.fillStyle = shade(color, -0.45);
  ctx.fillRect(x + 1, y + cs - 1, cs - 1, 1);
  ctx.fillRect(x + cs - 1, y + 1, 1, cs - 1);
  if (cs >= 6) {
    ctx.fillStyle = shade(color, 0.8);
    ctx.fillRect(x + 1, y + 1, 1, 1);
  }
}

function frame(ctx: Ctx, r: Rect, color = PAL.frame) {
  ctx.fillStyle = color;
  ctx.fillRect(r.x - 1, r.y - 1, r.w + 2, 1);
  ctx.fillRect(r.x - 1, r.y + r.h, r.w + 2, 1);
  ctx.fillRect(r.x - 1, r.y, 1, r.h);
  ctx.fillRect(r.x + r.w, r.y, 1, r.h);
}

const blink = (t: number, hz = 1.2) => Math.floor(t * hz * 2) % 2 === 0;

/* ---------- Power off / boot ---------- */
/** Screen with no power: just the bare LCD */
export function drawOff(ctx: Ctx) {
  background(ctx);
}

/** Boot sequence, t in seconds since power on. Returns true when it's over. */
export function drawBoot(ctx: Ctx, t: number, owner: string): boolean {
  background(ctx);
  // Power on: a dark line across the middle of the LCD, flickering, then gone
  if (t < 0.55) {
    const w = Math.round(SCREEN_W * Math.min(1, t / 0.12));
    const flicker = t > 0.3 && Math.floor(t * 30) % 2 === 0;
    ctx.fillStyle = flicker ? PAL.dim : PAL.text;
    ctx.fillRect(Math.floor((SCREEN_W - w) / 2), SCREEN_H / 2 - 1, w, t > 0.2 && t < 0.4 ? 2 : 1);
    return false;
  }
  if (t > 0.8) {
    const y = Math.round(-12 + 90 * Math.min(1, (t - 0.8) / 1.1));
    drawText(ctx, "GAMEFOLIO", SCREEN_W / 2, y, PAL.text, 2, "center");
  }
  if (t > 2.1) drawText(ctx, owner, SCREEN_W / 2, 100, PAL.dim, 1, "center");
  return t > 3;
}

/* ---------- Title ---------- */
const DECO: ShapeId[] = ["T", "L", "S", "O", "I", "J", "Z", "T"];
const DECO_COLORS = ["#ff5a5f", "#ffb400", "#00a699", "#7b61ff", "#3a86ff", "#ff7a45", "#8ac926", "#ef476f"];

/** Clickable lines of the title screen: "PREMI START" and "START / INVIO" */
export const TITLE_HITS: Rect[] = [
  { x: 28, y: 110, w: SCREEN_W - 56, h: 17 },
  { x: 28, y: 154, w: SCREEN_W - 56, h: 17 },
];

export function drawTitle(ctx: Ctx, t: number, owner: string, empty: boolean) {
  background(ctx);
  ctx.globalAlpha = 0.28;
  DECO.forEach((id, k) => {
    const cells = SHAPES[id].rotations[k % 4];
    const speed = 10 + ((k * 7) % 9);
    const y0 = ((t * speed + k * 41) % (SCREEN_H + 40)) - 30;
    const x0 = 4 + k * 18;
    for (const [cx, cy] of cells) drawBlock(ctx, x0 + cx * 5, Math.floor(y0 - cy * 5), 5, DECO_COLORS[k]);
  });
  ctx.globalAlpha = 1;

  ctx.fillStyle = PAL.bg;
  ctx.fillRect(10, 40, SCREEN_W - 20, 44);
  frame(ctx, { x: 10, y: 40, w: SCREEN_W - 20, h: 44 }, PAL.accent);
  drawText(ctx, "PORTFOLIO", SCREEN_W / 2, 50, PAL.accent, 2, "center");
  drawText(ctx, owner, SCREEN_W / 2, 70, PAL.text, 1, "center");

  if (empty) {
    drawText(ctx, L.noExperiences, SCREEN_W / 2, 112, PAL.text, 1, "center");
    drawText(ctx, "YARN SETUPBASE", SCREEN_W / 2, 122, PAL.dim, 1, "center");
  } else if (blink(t)) {
    drawText(ctx, L.pressStart, SCREEN_W / 2, 116, PAL.text, 1, "center");
  }
  drawText(ctx, L.startEnter, SCREEN_W / 2, 160, PAL.dim, 1, "center");
}

/* ---------- Menus ---------- */
export type MenuItem = { label: string; detail?: string };

/** A hint at the bottom of a menu ("A OK"): tapping it works like pressing that button */
export type Hint = { label: string; button: "a" | "b" };
export type MenuHit = { items: Rect[]; hints: { rect: Rect; button: Hint["button"] }[] };

/** Returns the clickable areas: each item, and each hint */
export function drawMenu(ctx: Ctx, t: number, heading: string, items: MenuItem[], sel: number, hints: Hint[]): MenuHit {
  background(ctx);
  drawText(ctx, heading, SCREEN_W / 2, 14, PAL.accent, 1, "center");
  ctx.fillStyle = PAL.frame;
  ctx.fillRect(12, 24, SCREEN_W - 24, 1);

  const rects: Rect[] = [];
  items.forEach((item, i) => {
    const y = 38 + i * 16;
    const active = i === sel;
    if (active) {
      ctx.fillStyle = PAL.frame;
      ctx.fillRect(10, y - 4, SCREEN_W - 20, 13);
      if (blink(t, 2)) drawText(ctx, ">", 14, y, PAL.bg);
    }
    drawText(ctx, item.label, 22, y, active ? PAL.bg : PAL.dim);
    if (item.detail) drawText(ctx, item.detail, SCREEN_W - 14, y, active ? PAL.bg : PAL.dim, 1, "right");
    rects.push({ x: 10, y: y - 4, w: SCREEN_W - 20, h: 13 });
  });
  // hints, centred as a group, each one a touch target
  const GAP = 14;
  const widths = hints.map((h) => textWidth(h.label));
  let x = Math.round(SCREEN_W / 2 - (widths.reduce((a, w) => a + w, 0) + GAP * (hints.length - 1)) / 2);
  const hintRects = hints.map((h, k) => {
    drawText(ctx, h.label, x, 160, PAL.dim);
    const rect = { x: x - 5, y: 154, w: widths[k] + 10, h: 17 };
    x += widths[k] + GAP;
    return { rect, button: h.button };
  });
  return { items: rects, hints: hintRects };
}

/* ---------- Game ---------- */
export type GameView = {
  layout: Layout;
  colors: string[];
  /** level number (1-based) and area name */
  levelNumber: number;
  levelName: string;
  /** shorter area name for the status bar */
  levelShort: string;
  /** the level after this one, when playing every area in a row */
  nextLevel: { number: number; name: string } | null;
  /** 0..N: index of the experience + fraction of its segment; N..N+1: clear + level up */
  progress: number;
  t: number;
  /** piece highlighted (zoom target) */
  focus: number | null;
};

export type Geometry = {
  bx: number; // left of the board
  bottom: number; // bottom edge of the board
  cs: number; // cell size
  cam: number; // first row shown
  rows: number; // rows shown
  width: number;
  landed: number; // pieces on the board
  next: number | null; // index of the next piece
  nextBox: Rect;
};

/** The well fills the screen below the status bar */
const WELL = { x: 4, y: 17, w: 136, h: 155 };
const NEXT_BOX = { x: 56, y: 2, w: 27, h: 13 };
const HEADROOM = 4; // empty rows above the goal line, where pieces appear

type Pose = { rotation: number; x: number; y: number };

/** Where a piece is along its fall: appear at the top of the well, rotate, slide, drop.
    Moves in whole cells, like the real thing. `topRow` is the first row above the well. */
export function poseAt(layout: Layout, p: Placement, s: number, topRow: number): Pose {
  const rots = SHAPES[p.shape].rotations;
  const spawnX0 = Math.floor((layout.width - shapeWidth(rots[0])) / 2);
  const xAt = (k: number) => Math.max(0, Math.min(spawnX0, layout.width - shapeWidth(rots[k])));
  const tallest = Math.max(...rots.map(shapeHeight));
  const spawnY = Math.max(Math.max(...p.heightsBefore) + 1, topRow - tallest);
  const xr = xAt(p.rotation);
  const shift = p.x - xr;
  const drop = spawnY - p.y;
  const ticks = 1 + p.rotation + Math.abs(shift) + drop;
  const tick = Math.min(ticks, Math.floor(Math.max(0, s) * (ticks + 1)));

  if (tick <= 1 + p.rotation) {
    const r = Math.max(0, tick - 1);
    return { rotation: r, x: xAt(r), y: spawnY };
  }
  if (tick <= 1 + p.rotation + Math.abs(shift)) {
    return { rotation: p.rotation, x: xr + Math.sign(shift) * (tick - 1 - p.rotation), y: spawnY };
  }
  return { rotation: p.rotation, x: p.x, y: spawnY - (tick - 1 - p.rotation - Math.abs(shift)) };
}

/** Brick wall, used where the board is narrower than the well */
function bricks(ctx: Ctx, r: Rect) {
  if (r.w <= 0) return;
  ctx.fillStyle = PAL.bg;
  ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.fillStyle = PAL.grid;
  for (let y = r.y + r.h - 4, k = 0; y >= r.y; y -= 4, k++) {
    ctx.fillRect(r.x, y, r.w, 1);
    for (let x = r.x + (k % 2 ? 3 : 0); x < r.x + r.w; x += 6) ctx.fillRect(x, y, 1, 4);
  }
}

/** Framed box with centred lines of text, in the middle of the well */
function banner(ctx: Ctx, input: { text: string; color: string; scale?: number }[], at = 0.38) {
  // text too wide for the screen goes on more lines, split between words
  const maxW = SCREEN_W - 24;
  const lines = input.flatMap((l) => {
    const scale = l.scale ?? 1;
    if (textWidth(l.text, scale) <= maxW) return [l];
    const out: string[] = [];
    for (const word of l.text.split(/\s+/)) {
      const last = out.length - 1;
      if (last >= 0 && textWidth(`${out[last]} ${word}`, scale) <= maxW) out[last] += ` ${word}`;
      else out.push(word);
    }
    return out.map((text) => ({ ...l, text }));
  });
  const h = lines.reduce((a, l) => a + 5 * (l.scale ?? 1) + 5, 9);
  const w = Math.max(...lines.map((l) => textWidth(l.text, l.scale ?? 1))) + 16;
  // centred at `at` of the well, but always inside it (long names wrap on several lines)
  const y = Math.max(WELL.y + 2, Math.min(WELL.y + WELL.h - h - 2, WELL.y + Math.floor(WELL.h * at - h / 2)));
  const r = { x: Math.floor(SCREEN_W / 2 - w / 2), y, w, h };
  ctx.fillStyle = PAL.bg;
  ctx.fillRect(r.x, r.y, r.w, r.h);
  frame(ctx, r, PAL.accent);
  let ly = r.y + 7;
  for (const l of lines) {
    drawText(ctx, l.text, SCREEN_W / 2, ly, l.color, l.scale ?? 1, "center");
    ly += 5 * (l.scale ?? 1) + 5;
  }
}

export function drawGame(ctx: Ctx, g: GameView): Geometry {
  const { layout, colors, progress, t } = g;
  const { width: W, height: H, placements } = layout;
  const N = placements.length;
  background(ctx);

  const i = Math.min(Math.floor(progress), N);
  const f = progress - i;
  const finished = progress >= N;
  const landed = finished ? N : f >= T.dropEnd ? i + 1 : i;
  const active = !finished && f < T.dropEnd ? i : null;

  // Column heights after the landed pieces; completed rows = the lowest column
  const heights = landed === 0 ? Array<number>(W).fill(0) : landed < N ? placements[landed].heightsBefore : Array<number>(W).fill(H);
  const stackTop = Math.max(...heights);
  const lines = Math.min(...heights);

  // Cells as big as the well allows; the camera only moves on very tall boards
  const totalRows = H + HEADROOM;
  const cs = Math.max(4, Math.min(20, Math.floor(Math.min(WELL.w / W, WELL.h / totalRows))));
  const rows = Math.floor(WELL.h / cs);
  // pieces appear at the very top of the well (or of the whole board, on very tall ones)
  const activePose = active !== null ? poseAt(layout, placements[active], f / T.dropEnd, Math.max(rows, totalRows)) : null;
  let focusTop = stackTop + 1;
  if (activePose) focusTop = activePose.y + shapeHeight(SHAPES[placements[active!].shape].rotations[activePose.rotation]);
  const cam = totalRows <= rows ? 0 : Math.max(0, Math.min(totalRows - rows, focusTop + 3 - rows));

  // The well fills the screen; the board sits at its bottom, centred, with brick walls at the sides
  const bx = WELL.x + Math.floor((WELL.w - W * cs) / 2);
  const bottom = WELL.y + WELL.h;
  ctx.fillStyle = PAL.well;
  ctx.fillRect(WELL.x, WELL.y, WELL.w, WELL.h);
  bricks(ctx, { x: WELL.x, y: WELL.y, w: bx - WELL.x, h: WELL.h });
  bricks(ctx, { x: bx + W * cs, y: WELL.y, w: WELL.x + WELL.w - (bx + W * cs), h: WELL.h });
  frame(ctx, WELL);

  const cellY = (row: number) => bottom - (row - cam + 1) * cs;
  const visible = (row: number) => row >= cam && row < cam + rows;

  // Goal line: when the stack reaches it, every line clears (hidden once the level is done)
  if (progress < N + 0.35 && (visible(H) || visible(H - 1))) {
    const y = bottom - (H - cam) * cs;
    ctx.fillStyle = PAL.accent;
    for (let x = bx; x < bx + W * cs; x += 4) ctx.fillRect(x, y, 2, 1);
  }

  // Final clear: flash every row, then wipe them bottom-up
  const clearT = finished ? Math.min(1, progress - N) : 0;
  const flashAll = finished && clearT < 0.3 && Math.floor(clearT * 20) % 2 === 0;
  const wiped = finished && clearT >= 0.3 ? Math.floor(Math.min(1, (clearT - 0.3) / 0.25) * H) : 0;

  for (let k = 0; k < landed; k++) {
    const p = placements[k];
    const justLanded = k === i && f >= T.dropEnd && f < T.dropEnd + 0.04;
    const focused = g.focus === k && blink(t, 3);
    for (const [cx, cy] of p.cells) {
      if (!visible(cy) || cy < wiped) continue;
      drawBlock(ctx, bx + cx * cs, cellY(cy), cs, colors[k], flashAll || justLanded || focused);
    }
  }

  // Completed rows glow until the end
  if (!finished) {
    for (let row = 0; row < lines; row++) {
      if (!visible(row)) continue;
      const phase = Math.floor(t * 8 + row) % (W + 6);
      ctx.fillStyle = "rgba(255,255,255,0.35)";
      if (phase < W) ctx.fillRect(bx + phase * cs, cellY(row), cs, 1);
    }
  }

  if (activePose && active !== null) {
    const cells = SHAPES[placements[active].shape].rotations[activePose.rotation];
    for (const [cx, cy] of cells) {
      const row = activePose.y + cy;
      if (visible(row)) drawBlock(ctx, bx + (activePose.x + cx) * cs, cellY(row), cs, colors[active]);
    }
  }

  // Status bar: block on the left, next piece in the middle, level on the right
  const current = Math.min(active ?? Math.max(0, landed - 1), N - 1);
  const next = active !== null ? (active + 1 < N ? active + 1 : null) : landed < N ? landed : null;
  drawText(ctx, L.block, 4, 2, PAL.dim);
  drawText(ctx, `${Math.min(current + 1, N)}/${N}`, 4, 9, PAL.text);
  drawText(ctx, `${L.level} ${g.levelNumber}`, SCREEN_W - 4, 2, PAL.dim, 1, "right");
  drawText(ctx, g.levelShort, SCREEN_W - 4, 9, PAL.text, 1, "right");

  const nextBox = NEXT_BOX;
  ctx.fillStyle = PAL.well;
  ctx.fillRect(nextBox.x, nextBox.y, nextBox.w, nextBox.h);
  frame(ctx, nextBox);
  if (next !== null) {
    const cells = SHAPES[placements[next].shape].rotations[0];
    const ncs = 3;
    const ox = nextBox.x + Math.floor((nextBox.w - shapeWidth(cells) * ncs) / 2);
    const oy = nextBox.y + Math.floor((nextBox.h + shapeHeight(cells) * ncs) / 2);
    for (const [cx, cy] of cells) drawBlock(ctx, ox + cx * ncs, oy - (cy + 1) * ncs, ncs, colors[next]);
  }

  // Level intro, level up, game complete
  if (progress < 0.3) {
    banner(ctx, [
      { text: `${L.level} ${g.levelNumber}`, color: PAL.dim },
      { text: g.levelName, color: PAL.text, scale: 2 },
      { text: blink(t, 0.8) ? L.scroll : "", color: PAL.dim },
    ], 0.72); // low in the empty well: pieces now fall from the top
  } else if (finished && clearT >= 0.55) {
    if (g.nextLevel) {
      banner(ctx, [
        { text: blink(t, 2.5) ? L.levelUp : "", color: PAL.accent, scale: 2 },
        { text: `${L.level} ${g.nextLevel.number}`, color: PAL.dim },
        { text: g.nextLevel.name, color: PAL.text },
      ]);
    } else {
      banner(ctx, [
        { text: L.complete, color: PAL.accent, scale: 2 },
        { text: `${L.level} ${g.levelNumber} · ${g.levelName}`, color: PAL.dim },
        { text: blink(t) ? L.toMenu : "", color: PAL.text },
      ]);
    }
  }

  return { bx, bottom, cs, cam, rows, width: W, landed, next, nextBox };
}

/** Canvas rectangle covered by a piece on the board */
export function pieceRect(geo: Geometry, p: Placement): Rect {
  const xs = p.cells.map((c) => c[0]);
  const ys = p.cells.map((c) => c[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  return {
    x: geo.bx + minX * geo.cs,
    y: geo.bottom - (maxY - geo.cam + 1) * geo.cs,
    w: (maxX - minX + 1) * geo.cs,
    h: (maxY - minY + 1) * geo.cs,
  };
}

/** Index of the landed piece under a canvas point, if any */
export function pieceAt(geo: Geometry, layout: Layout, px: number, py: number): number | null {
  const col = Math.floor((px - geo.bx) / geo.cs);
  const row = geo.cam + Math.floor((geo.bottom - py) / geo.cs);
  if (col < 0 || col >= geo.width || row < geo.cam || row >= geo.cam + geo.rows) return null;
  for (let k = 0; k < geo.landed; k++) if (layout.placements[k].cells.some((c) => c[0] === col && c[1] === row)) return k;
  return null;
}

export const inRect = (r: Rect, x: number, y: number) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;

/* ---------- Overview: every block of the run, small, to jump to one ---------- */
/** Tap target of "LIVELLO n / NAME" in the game status bar: opens the overview */
export const LEVEL_HIT: Rect = { x: 86, y: 0, w: SCREEN_W - 86, h: 16 };

export type OverviewItem = {
  shape: ShapeId;
  color: string;
  title: string;
  level: number;
  levelName: string;
  /** stage of the run and index of the piece inside it */
  group: number;
  index: number;
  count: number;
};
export type OverviewLayout = {
  cells: { x: number; y: number; level: number }[]; // content coordinates (y = 0 at the top); level = header index
  headers: { y: number; text: string }[];
  height: number;
};
export type OverviewHit = { cells: { rect: Rect; item: number }[]; confirm: Rect | null; close: Rect };

const OV = { top: 28, bottom: 155, x: 6, cell: 22, cols: 6, header: 10, groupGap: 4, cs: 4 };
const OV_VISIBLE = OV.bottom - OV.top;

/** Where each block sits in the list: grouped by level, OV.cols per row */
export function overviewLayout(items: OverviewItem[]): OverviewLayout {
  const cells: OverviewLayout["cells"] = [];
  const headers: OverviewLayout["headers"] = [];
  let y = 0;
  let col = 0;
  let group = -1;
  for (const it of items) {
    if (it.group !== group) {
      if (group !== -1) y += (col > 0 ? OV.cell : 0) + OV.groupGap;
      headers.push({ y, text: `${L.level} ${it.level} ${it.levelName}` });
      y += OV.header;
      col = 0;
      group = it.group;
    }
    cells.push({ x: OV.x + col * OV.cell, y, level: headers.length - 1 });
    if (++col === OV.cols) {
      col = 0;
      y += OV.cell;
    }
  }
  return { cells, headers, height: y + (col > 0 ? OV.cell : 0) };
}

/** Scroll of the list: it only moves by whole levels, with the selected block's level at the top */
export function overviewScroll(lay: OverviewLayout, sel: number) {
  const c = lay.cells[sel];
  if (!c) return 0;
  return lay.headers[c.level].y;
}

/** Up / down (dir -1 / 1): the previous / next level, on the block nearest in its first row */
export function overviewNeighbour(lay: OverviewLayout, sel: number, dir: -1 | 1) {
  const c = lay.cells[sel];
  const level = Math.max(0, Math.min(lay.headers.length - 1, c.level + dir));
  if (level === c.level) return sel;
  let best = sel;
  let bestDx = Infinity;
  let firstY = Infinity;
  lay.cells.forEach((o, k) => {
    if (o.level !== level || o.y > firstY) return;
    const dx = Math.abs(o.x - c.x);
    if (o.y < firstY || dx < bestDx) {
      firstY = o.y;
      bestDx = dx;
      best = k;
    }
  });
  return best;
}

export function drawOverview(
  ctx: Ctx,
  t: number,
  items: OverviewItem[],
  lay: OverviewLayout,
  sel: number,
  armed: boolean,
  scroll: number,
): OverviewHit {
  background(ctx);
  const it = items[sel];

  // the selected block: name on top, where it is below
  if (it) {
    const lines = wrapText(it.title, 34, 2);
    lines.forEach((line, k) => drawText(ctx, line, SCREEN_W / 2, 2 + k * 7, PAL.text, 1, "center"));
    drawText(ctx, `${L.level} ${it.level} · ${it.index + 1}/${it.count}`, SCREEN_W / 2, 17, PAL.dim, 1, "center");
  }
  ctx.fillStyle = PAL.frame;
  ctx.fillRect(4, 24, SCREEN_W - 8, 1);
  ctx.fillRect(4, OV.bottom + 2, SCREEN_W - 8, 1);

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, OV.top - 2, SCREEN_W, OV_VISIBLE + 3);
  ctx.clip();
  const top = OV.top - Math.round(scroll);
  for (const h of lay.headers) drawText(ctx, h.text, OV.x, top + h.y, PAL.dim);

  const hits: OverviewHit["cells"] = [];
  items.forEach((item, k) => {
    const c = lay.cells[k];
    const rect = { x: c.x, y: top + c.y, w: OV.cell, h: OV.cell };
    if (rect.y + rect.h < OV.top - 2 || rect.y > OV.bottom) return;
    const inner = { x: rect.x + 1, y: rect.y + 1, w: rect.w - 2, h: rect.h - 2 };
    if (k === sel) {
      ctx.fillStyle = PAL.well;
      ctx.fillRect(inner.x, inner.y, inner.w, inner.h);
      // armed (waiting for confirmation): blinking frame
      if (!armed || blink(t, 2.5)) frame(ctx, inner, PAL.accent);
    }
    const cells = SHAPES[item.shape].rotations[0];
    const cs = Math.min(OV.cs, Math.floor(18 / Math.max(shapeWidth(cells), shapeHeight(cells))));
    const ox = rect.x + Math.floor((OV.cell - shapeWidth(cells) * cs) / 2);
    const oy = rect.y + Math.floor((OV.cell - shapeHeight(cells) * cs) / 2);
    for (const [cx, cy] of cells) drawBlock(ctx, ox + cx * cs, oy + cy * cs, cs, item.color);
    // only the visible part reacts to taps
    const y0 = Math.max(rect.y, OV.top - 2);
    const y1 = Math.min(rect.y + rect.h, OV.bottom);
    if (y1 > y0) hits.push({ rect: { x: rect.x, y: y0, w: rect.w, h: y1 - y0 }, item: k });
  });
  ctx.restore();

  // little arrows when the list goes on above / below
  ctx.fillStyle = PAL.dim;
  const arrow = (y: number, up: boolean) => {
    for (let r = 0; r < 3; r++) ctx.fillRect(SCREEN_W - 8 - r, up ? y + r : y - r, 1 + r * 2, 1);
  };
  if (scroll > 0.5) arrow(OV.top - 1, true);
  if (scroll + OV_VISIBLE < lay.height - 0.5) arrow(OV.bottom, false);

  // bottom hint: confirm once a block is picked, otherwise how to close
  const y = OV.bottom + 6;
  let confirm: Rect | null = null;
  let close: Rect;
  if (armed) {
    const label = L.confirm;
    const w = textWidth(label);
    if (blink(t, 1.5)) drawText(ctx, label, SCREEN_W / 2, y, PAL.text, 1, "center");
    confirm = { x: Math.floor(SCREEN_W / 2 - w / 2) - 5, y: y - 5, w: w + 10, h: 17 };
    close = { x: 0, y: 0, w: 0, h: 0 };
  } else {
    const label = L.close;
    const w = textWidth(label);
    drawText(ctx, label, SCREEN_W / 2, y, PAL.dim, 1, "center");
    close = { x: Math.floor(SCREEN_W / 2 - w / 2) - 5, y: y - 5, w: w + 10, h: 17 };
  }
  return { cells: hits, confirm, close };
}
