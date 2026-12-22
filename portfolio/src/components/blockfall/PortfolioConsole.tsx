"use client";

import { Silkscreen, VT323 } from "next/font/google";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Cartridge, { type CartridgeHandle } from "./Cartridge";
import TerminalIntro from "./TerminalIntro";
import styles from "./console.module.css";
import { buildLevels, type ConsoleArea, type ConsoleExperience, type ConsoleLabels, type Level } from "./levels";
import {
  drawBoot,
  drawGame,
  drawMenu,
  drawOff,
  drawOverview,
  drawTitle,
  LEVEL_HIT,
  overviewLayout,
  overviewNeighbour,
  overviewScroll,
  type OverviewHit,
  type OverviewItem,
  type Geometry,
  type MenuHit,
  TITLE_HITS,
  inRect,
  isLight,
  pieceAt,
  pieceRect,
  type Rect,
  SCREEN_H,
  SCREEN_W,
  setScreenLabels,
  T,
} from "./render";
import { type Layout, solveLayout } from "./solver";

/** A level inside the current run, with its board and where it starts on the scroll timeline */
type Stage = { level: Level; layout: Layout; start: number };

const pixelFont = Silkscreen({ weight: ["400", "700"], subsets: ["latin"], variable: "--font-pixel" });
const textFont = VT323({ weight: "400", subsets: ["latin"], variable: "--font-pixel-text" });

const CARD_PHOTO = "/card/card_sticker.webp"; // the cartridge label
const PERSPECTIVE = 1100; // px, same as .stage in the CSS
const GAP_U = 3; // depth of the screen, in console units (--gap)

/** LCD dot matrix: faint gaps between the 144 x 176 cells, drawn on whole device pixels.
 *  As a CSS background the cell is a fractional number of pixels (e.g. 5.37): each tile is
 *  rounded differently and at some window sizes lines double up. Here every line starts on the
 *  same device pixel where the nearest-neighbour scaling of the game canvas starts a new cell.
 *  `rect` is the screen as it appears (after the 3D perspective), so the grid lands 1:1. */
function drawLcdGrid(grid: HTMLCanvasElement, rect: DOMRect) {
  const dpr = window.devicePixelRatio || 1;
  const w = Math.round(rect.width * dpr);
  const h = Math.round(rect.height * dpr);
  if (w <= 0 || h <= 0 || (grid.width === w && grid.height === h)) return;
  grid.width = w;
  grid.height = h;
  const g = grid.getContext("2d")!;
  g.fillStyle = "rgb(255 255 255 / 0.11)";
  const cw = w / SCREEN_W;
  const ch = h / SCREEN_H;
  const lw = Math.max(1, Math.round(cw * 0.13));
  const lh = Math.max(1, Math.round(ch * 0.13));
  for (let i = 0; i < SCREEN_W; i++) g.fillRect(Math.round(i * cw), 0, lw, h);
  for (let j = 0; j < SCREEN_H; j++) g.fillRect(0, Math.round(j * ch), w, lh);
}
const SEGMENT_VH = 1.6; // scroll length of one experience, in viewport heights
const ZOOM_FILL = 0.55; // the zoomed piece covers this share of the viewport

type Mode = "off" | "boot" | "title" | "menu" | "levels" | "game";

const OFF_TOP = 0.6; // with no cartridge, the console's top edge sits at this share of the viewport
const LIFT_TIME = 0.9; // s, rise to the centre after the cartridge goes in
type Button = "up" | "down" | "left" | "right" | "a" | "b" | "start" | "select";

const EDGE_LAYERS = 14; // slices that make the thickness of the shell
const EDGE_STEP_U = 0.45; // depth of each slice, in console units
/** Zoom wheel: the part of the console that fills the page when zoomed in (console units) */
const VIEW_FRAME = { w: 100, h: 122, cy: 61 }; // from the top edge down to the logo, centred on the screen
const DEVICE_CENTER_Y = 82; // the console is 164 units tall, centred in the page
const VIEW_SNAP_MS = 180; // after the last wheel step it snaps to the nearest position
const VIEW_WHEEL = 0.004; // zoom per pixel of wheel
const TILT_IDLE_MS = 1500; // the console straightens up when the pointer stops (rotated 3D layers render blurry)

/** Outline of the shell and of the screen window, in console units (viewBox 0 0 100 164) */
const SHELL_PATH = "M6 0 H94 Q100 0 100 6 V150 Q100 164 86 164 H14 Q0 164 0 150 V6 Q0 0 6 0 Z";
const WINDOW_PATH = "M10.8 11 H89.2 Q90 11 90 11.8 V107.98 Q90 108.78 89.2 108.78 H10.8 Q10 108.78 10 107.98 V11.8 Q10 11 10.8 11 Z";

/** will-change only while moving: at rest the browser repaints the console at full resolution */
function setWillChange(el: HTMLElement, rest: boolean) {
  const value = rest ? "auto" : "transform";
  if (el.style.willChange !== value) el.style.willChange = value;
}

/** Only touches the style when the value really changes, so a console at rest stays sharp */
function setTransform(el: HTMLElement, value: string) {
  if (el.dataset.transform !== value) {
    el.dataset.transform = value;
    el.style.transform = value;
  }
}

const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** Zoom amount (0..1) of the piece that just landed, from the scroll fraction of its segment */
function scrollZoom(f: number) {
  if (f < T.dropEnd) return 0;
  if (f < T.zoomInEnd) return ease((f - T.dropEnd) / (T.zoomInEnd - T.dropEnd));
  if (f < T.holdEnd) return 1;
  if (f < T.zoomOutEnd) return 1 - ease((f - T.holdEnd) / (T.zoomOutEnd - T.holdEnd));
  return 0;
}

export default function PortfolioConsole({
  experiences,
  areas,
  owner,
  labels,
}: {
  experiences: ConsoleExperience[];
  /** the levels, in order (db: Area) */
  areas: ConsoleArea[];
  owner: string;
  labels: ConsoleLabels;
}) {
  const levels = useMemo(() => buildLevels(experiences, areas), [experiences, areas]);
  // the screen draws its texts in the page language
  useEffect(() => setScreenLabels(labels.screen), [labels]);
  const menuText = useRef(labels.screen);
  useEffect(() => {
    menuText.current = labels.screen;
  }, [labels]);

  // Every page load starts with the console off, waiting for the cartridge
  const [mode, setMode] = useState<Mode>("off");
  const [inserted, setInserted] = useState(false);
  const [entered, setEntered] = useState(false); // the terminal intro has "loaded" the page
  const [away, setAway] = useState(false); // language selection: console and cartridge leave the screen
  const cartRef = useRef<CartridgeHandle>(null);
  const [menuSel, setMenuSel] = useState(0);
  const [levelSel, setLevelSel] = useState(0);
  /** levels being played: every area in a row (Start) or a single one */
  const [run, setRun] = useState<number[]>([]);
  const [viewportH, setViewportH] = useState(800);
  const [detail, setDetail] = useState<{ stage: number; index: number; manual: boolean } | null>(null);

  const stages: Stage[] = useMemo(() => {
    const out: Stage[] = [];
    for (const k of run) {
      const prev = out[out.length - 1];
      // one segment per experience, plus one for the clear / level up
      const start = prev ? prev.start + prev.level.items.length + 1 : 0;
      out.push({ level: levels[k], layout: solveLayout(levels[k].items.map((e) => e.id)), start });
    }
    return out;
  }, [run, levels]);
  // every block of the run, flattened, for the overview
  const ov = useMemo(() => {
    const items: OverviewItem[] = [];
    const first: number[] = [];
    stages.forEach((st, group) => {
      first.push(items.length);
      st.layout.placements.forEach((p, index) => {
        const e = st.level.items[index];
        items.push({
          shape: p.shape, color: e.color, title: e.title, level: st.level.number, levelName: st.level.short,
          group, index, count: st.level.items.length,
        });
      });
    });
    return { items, first, layout: overviewLayout(items) };
  }, [stages]);
  const total = stages.reduce((a, st) => a + st.level.items.length + 1, 0);
  const segment = viewportH * SEGMENT_VH;

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gridRef = useRef<HTMLCanvasElement>(null);
  const deviceRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const wheelRef = useRef<HTMLButtonElement>(null);
  const glassRef = useRef<HTMLDivElement>(null);

  // Mutable state read by the animation loop (no re-render per frame)
  const live = useRef({
    mode: "title" as Mode,
    menuSel: 0,
    levelSel: 0,
    stages: [] as Stage[],
    total: 0,
    stage: 0,
    segment: 1,
    progress: 0,
    geo: null as Geometry | null,
    menuHit: { items: [], hints: [] } as MenuHit,
    manual: null as { stage: number; index: number; target: number; value: number; rect: Rect } | null,
    zoomRect: null as Rect | null,
    restCanvas: null as DOMRect | null,
    tilt: { x: 0, y: 0, tx: 0, ty: 0, lastMove: 0 },
    snap: { x: 0, y: 0 }, // shift that puts the console on whole device pixels
    stillSince: 0,
    prevLift: NaN,
    measured: false, // snap and canvas position read for this rest (reading them forces a layout)
    gridFor: "", // zoomed transform the LCD grid was last drawn for
    /** zoom wheel: value 0 (whole console) … 1 (the screen fills the page), target, last wheel step */
    view: { value: 0, target: 0, wheelAt: 0, turn: NaN },
    shownDetail: "",
    shownManual: false,
    reduced: false,
    lift: -1, // px the console is pushed down (no cartridge yet); -1 = not measured yet
    approach: 0,
    approachSmooth: 0,
    liftFrom: 0,
    liftStart: 0, // time the rise started (0 = not yet)
    bootStart: 0,
    booted: false,
    entered: false,
    away: false,
    pointer: null as { x: number; y: number } | null, // mouse over the screen, in screen pixels
    /** overview of every block (Select / tap on the level): selection, waiting for confirmation, list scroll */
    overview: null as { sel: number; armed: boolean; scroll: number; follow: boolean } | null,
    ovItems: [] as OverviewItem[],
    ovLayout: overviewLayout([]),
    ovFirst: [] as number[], // flat index of the first block of each stage
    ovHit: { cells: [], confirm: null, close: { x: 0, y: 0, w: 0, h: 0 } } as OverviewHit,
  });

  const getSlot = useCallback(() => {
    const device = deviceRef.current;
    if (!device) return null;
    const r = device.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height * 0.012, width: device.offsetWidth };
  }, []);
  const onApproach = useCallback((p: number) => {
    live.current.approach = p;
  }, []);
  /** End of the terminal intro: the console rises from the bottom, the cartridge drops in */
  const onLoaded = useCallback(() => {
    live.current.entered = true;
    setEntered(true);
  }, []);

  /** Power switch: screen off, cartridge out, console back down, name back */
  const powerOff = useCallback(() => {
    const s = live.current;
    if (!s.booted) return;
    Object.assign(s, { booted: false, liftStart: 0, manual: null, overview: null, approach: 0, approachSmooth: 0 });
    Object.assign(s.view, { target: 0, wheelAt: 0 });
    window.scrollTo({ top: 0 });
    setMode("off");
    setInserted(false);
    cartRef.current?.eject();
  }, []);

  /** Zoom wheel, clicked: glides to the other position */
  const toggleView = useCallback(() => {
    const s = live.current;
    if (!s.booted) return;
    Object.assign(s.view, { target: s.view.target >= 0.5 ? 0 : 1, wheelAt: 0 });
  }, []);

  // Zoom wheel, mouse wheel over it: gradual zoom (and no page scroll), snapping when it stops.
  // A gesture that starts on the wheel stays on it until the scrolling stops (wheelAt is
  // cleared by the snap), even though the zoom moves the wheel out from under the pointer.
  useEffect(() => {
    const el = wheelRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const s = live.current;
      const v = s.view;
      const onWheelButton = e.target instanceof Node && el.contains(e.target);
      if (!onWheelButton && !v.wheelAt) return; // not ours: the page scrolls as usual
      e.preventDefault();
      e.stopPropagation();
      if (!s.booted) return;
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      v.target = Math.max(0, Math.min(1, v.target - dy * VIEW_WHEEL)); // wheel up = closer, like a map
      v.wheelAt = performance.now();
    };
    window.addEventListener("wheel", onWheel, { passive: false, capture: true });
    return () => window.removeEventListener("wheel", onWheel, { capture: true });
  }, []);

  /** Language selection: the console slides down and the cartridge floats up, both come back after */
  const onLanguage = useCallback((open: boolean) => {
    live.current.away = open;
    setAway(open);
  }, []);

  const onInserted = useCallback(() => {
    const s = live.current;
    s.liftFrom = s.lift;
    s.liftStart = performance.now();
    setInserted(true);
  }, []);

  useEffect(() => {
    Object.assign(live.current, {
      mode, menuSel, levelSel, stages, total, segment, ovItems: ov.items, ovLayout: ov.layout, ovFirst: ov.first,
    });
  }, [mode, menuSel, levelSel, stages, total, segment, ov]);

  useEffect(() => {
    const onResize = () => {
      setViewportH(window.innerHeight);
      live.current.measured = false;
    };
    onResize();
    live.current.reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Entering or leaving a level starts from the top of the page
  useEffect(() => {
    window.scrollTo({ top: 0 });
    live.current.progress = 0;
    live.current.overview = null;
  }, [mode, run]);

  /* ---------- Navigation ---------- */
  const play = useCallback((levelIndexes: number[]) => {
    setRun(levelIndexes);
    setMode("game");
  }, []);
  const startLevel = useCallback((index: number) => play([index]), [play]);

  /** Menu: 0 = Start (every area in a row, levelling up), 1 = Levels (a single area) */
  const chooseMenu = useCallback(
    (i: number) => {
      if (i === 0) return play(levels.map((_, k) => k));
      setLevelSel(0);
      setMode("levels");
    },
    [play, levels],
  );

  const openPiece = useCallback((index: number, rect: Rect) => {
    const s = live.current;
    s.manual = { stage: s.stage, index, target: 1, value: s.manual?.value ?? 0, rect };
  }, []);

  const closeManual = useCallback(() => {
    if (live.current.manual) live.current.manual.target = 0;
  }, []);

  /** Overview: opens on the block being played */
  const openOverview = useCallback(() => {
    const s = live.current;
    const st = s.stages[s.stage];
    if (!st || !s.ovItems.length) return;
    const local = Math.floor(s.progress - st.start);
    const sel = s.ovFirst[s.stage] + Math.max(0, Math.min(st.layout.placements.length - 1, local));
    s.manual = null;
    s.overview = { sel, armed: false, scroll: overviewScroll(s.ovLayout, sel), follow: true };
  }, []);

  /** Jumps to the moment the chosen block appears at the top of the well */
  const confirmOverview = useCallback((k: number) => {
    const s = live.current;
    const item = s.ovItems[k];
    const st = item && s.stages[item.group];
    s.overview = null;
    if (!st) return;
    window.scrollTo({ top: (st.start + item.index + 0.02) * s.segment, behavior: "instant" });
  }, []);

  /** Click / tap on a block: the first one selects it, the second confirms */
  const pickOverview = useCallback(
    (k: number) => {
      const o = live.current.overview;
      if (!o) return;
      if (o.sel === k && o.armed) confirmOverview(k);
      else Object.assign(o, { sel: k, armed: true, follow: false });
    },
    [confirmOverview],
  );

  const press = useCallback(
    (b: Button) => {
      const s = live.current;
      if (s.mode === "off") {
        if ((b === "a" || b === "start") && s.entered) cartRef.current?.insert();
        return;
      }
      if (s.mode === "boot") return;
      if (s.mode === "title") {
        if ((b === "a" || b === "start") && levels.length) setMode("menu");
        return;
      }
      if (s.mode === "menu") {
        if (b === "up" || b === "down") setMenuSel((v) => (v + 1) % 2);
        else if (b === "a" || b === "start") chooseMenu(s.menuSel);
        else if (b === "b") setMode("title");
        return;
      }
      if (s.mode === "levels") {
        if (b === "up") setLevelSel((v) => (v - 1 + levels.length) % levels.length);
        else if (b === "down") setLevelSel((v) => (v + 1) % levels.length);
        else if (b === "a" || b === "start") startLevel(s.levelSel);
        else if (b === "b") setMode("menu");
        return;
      }
      // game
      if (s.overview) {
        const o = s.overview;
        const n = s.ovItems.length;
        if (b === "b" || b === "select") s.overview = null;
        else if (b === "a" || b === "start") confirmOverview(o.sel);
        else {
          if (b === "left") o.sel = (o.sel - 1 + n) % n;
          else if (b === "right") o.sel = (o.sel + 1) % n;
          else o.sel = overviewNeighbour(s.ovLayout, o.sel, b === "up" ? -1 : 1);
          o.armed = true;
          o.follow = true;
        }
        return;
      }
      if (b === "select") return openOverview();
      if (s.manual && s.manual.target === 1) {
        if (b === "b" || b === "a") closeManual();
        return;
      }
      const finished = s.total > 0 && s.progress >= s.total - 0.4;
      if (b === "b" || ((b === "a" || b === "start") && finished)) setMode("menu");
      else if (b === "down" || b === "right") window.scrollBy({ top: s.segment, behavior: "smooth" });
      else if (b === "up" || b === "left") window.scrollBy({ top: -s.segment, behavior: "smooth" });
    },
    [levels, startLevel, chooseMenu, closeManual, openOverview, confirmOverview],
  );

  useEffect(() => {
    const keys: Record<string, Button> = {
      ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right",
      Enter: "start", " ": "a", x: "a", X: "a", k: "a", z: "b", Z: "b", j: "b", Escape: "b", Backspace: "b", Shift: "select",
    };
    const onKey = (e: KeyboardEvent) => {
      const b = keys[e.key];
      if (!b) return;
      if (live.current.mode !== "game" || b === "a" || b === "b" || b === "start") e.preventDefault();
      if (live.current.mode === "game" && (b === "up" || b === "down" || b === "left" || b === "right")) e.preventDefault();
      press(b);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [press]);

  // Overview: the wheel moves the selection in reading order (left to right, then the row below) instead of scrolling the page
  useEffect(() => {
    let acc = 0;
    let lastStep = 0;
    const onWheel = (e: WheelEvent) => {
      if (!live.current.overview) {
        acc = 0;
        return;
      }
      e.preventDefault();
      acc += e.deltaY;
      const now = performance.now();
      // a trackpad sends many small events: one step per gesture chunk
      if (Math.abs(acc) < 40 || now - lastStep < 220) return;
      const o = live.current.overview;
      const sel = Math.max(0, Math.min(live.current.ovItems.length - 1, o.sel + Math.sign(acc)));
      Object.assign(o, { sel, armed: true, follow: true });
      acc = 0;
      lastStep = now;
    };
    window.addEventListener("wheel", onWheel, { passive: false });
    return () => window.removeEventListener("wheel", onWheel);
  }, []);

  /* ---------- Clicks on the screen ---------- */
  /** What a click at this screen pixel would do, or null if nothing is there.
      Used for clicks and for the hand cursor, so the two always agree. */
  const hitTest = (px: number, py: number): (() => void) | null => {
    const s = live.current;
    if (s.mode === "title") return TITLE_HITS.some((r) => inRect(r, px, py)) ? () => press("a") : null;
    if (s.mode === "menu" || s.mode === "levels") {
      const hint = s.menuHit.hints.find((h) => inRect(h.rect, px, py));
      if (hint) return () => press(hint.button);
      const i = s.menuHit.items.findIndex((rect) => inRect(rect, px, py));
      if (i < 0) return null;
      return s.mode === "menu" ? () => chooseMenu(i) : () => startLevel(i);
    }
    if (s.mode === "game" && s.overview) {
      const cell = s.ovHit.cells.find((c) => inRect(c.rect, px, py));
      if (cell) return () => pickOverview(cell.item);
      const confirm = s.ovHit.confirm;
      if (confirm && inRect(confirm, px, py)) return () => press("a");
      if (inRect(s.ovHit.close, px, py)) return () => press("b");
      return null;
    }
    if (s.mode !== "game" || s.manual) return null;
    const layout = s.stages[s.stage]?.layout;
    if (!s.geo || !layout) return null;
    const geo = s.geo;
    const k = pieceAt(geo, layout, px, py);
    if (k !== null) return () => openPiece(k, pieceRect(geo, layout.placements[k]));
    if (geo.next !== null && inRect(geo.nextBox, px, py)) return () => openPiece(geo.next!, geo.nextBox);
    if (inRect(LEVEL_HIT, px, py)) return openOverview;
    // game over screen ("A MENU"): a tap anywhere is A
    if (s.total > 0 && s.progress >= s.total - 0.4) return () => press("a");
    return null;
  };
  const hitRef = useRef(hitTest);
  useEffect(() => {
    hitRef.current = hitTest;
  });

  const toScreen = (e: React.PointerEvent | React.MouseEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * SCREEN_W, y: ((e.clientY - r.top) / r.height) * SCREEN_H };
  };
  const onCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const p = toScreen(e);
    hitTest(p.x, p.y)?.();
  };
  // the hand cursor only over things that react; re-checked every frame (pieces move while scrolling)
  const onCanvasPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const s = live.current;
    s.pointer = e.pointerType === "mouse" ? toScreen(e) : null;
    // overview: hovering a block selects it (a click then asks for confirmation)
    if (s.overview && s.pointer) {
      const p = s.pointer;
      const cell = s.ovHit.cells.find((c) => inRect(c.rect, p.x, p.y));
      if (cell && cell.item !== s.overview.sel) Object.assign(s.overview, { sel: cell.item, armed: false, follow: false });
    }
  };

  /* ---------- Animation loop: draw the screen, move the console ---------- */
  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingEnabled = false;
    let raf = 0;
    let last = performance.now();

    const frame = (now: number) => {
      const s = live.current;
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const t = now / 1000;

      let zoom = 0;
      let zoomKey = "";
      let manual = false;

      // Before the cartridge: the console waits low on the page, rising as the cartridge gets close
      const device = deviceRef.current!;
      const vh = window.innerHeight;
      const lowLift = Math.max(0, vh * OFF_TOP - (vh - device.offsetHeight) / 2);
      const below = vh - (vh - device.offsetHeight) / 2 + 40; // completely under the bottom edge
      if (s.lift < 0) s.lift = s.reduced ? lowLift : below; // first frame: out of sight
      if (s.booted) s.lift = 0;
      else if (s.liftStart) {
        const k = s.reduced ? 1 : Math.min(1, (now - s.liftStart) / 1000 / LIFT_TIME);
        s.lift = s.liftFrom * (1 - ease(k));
        if (k >= 1) {
          s.booted = true;
          s.bootStart = now;
          setMode(s.reduced ? "title" : "boot");
        }
      } else {
        s.approachSmooth += (s.approach - s.approachSmooth) * 0.08;
        // eased, so after a power off the console glides back down
        const target = (s.entered && !s.away) || s.reduced ? lowLift * (1 - 0.25 * s.approachSmooth) : below;
        s.lift += (target - s.lift) * (s.reduced ? 1 : 0.1);
      }

      if (s.mode === "off") {
        drawOff(ctx);
      } else if (s.mode === "boot") {
        if (drawBoot(ctx, (now - s.bootStart) / 1000, owner) && s.mode === "boot") {
          s.mode = "title";
          setMode("title");
        }
      } else if (s.mode === "title") {
        drawTitle(ctx, t, owner, !experiences.length);
      } else if (s.mode === "menu") {
        const m = menuText.current;
        s.menuHit = drawMenu(ctx, t, m.menu, [{ label: m.start }, { label: m.levels }], s.menuSel, [
          { label: m.ok, button: "a" },
          { label: m.back, button: "b" },
        ]);
      } else if (s.mode === "levels") {
        const m = menuText.current;
        s.menuHit = drawMenu(
          ctx, t, m.levels,
          levels.map((l) => ({ label: `${l.number} ${l.short}`, detail: String(l.items.length) })),
          s.levelSel, [
            { label: m.play, button: "a" },
            { label: m.back, button: "b" },
          ],
        );
      } else if (s.stages.length) {
        s.progress = Math.max(0, Math.min(s.total, window.scrollY / s.segment));
        // the stage being played, and the progress inside it
        let k = s.stages.length - 1;
        while (k > 0 && s.progress < s.stages[k].start) k--;
        s.stage = k;
        const { level, layout, start } = s.stages[k];
        const N = layout.placements.length;
        const local = Math.min(N + 1, s.progress - start);
        const i = Math.floor(local);
        const f = local - i;

        // manual zoom (click on a piece) animates over time; otherwise the scroll drives it
        if (s.manual) {
          s.manual.value += Math.sign(s.manual.target - s.manual.value) * dt * 1.8;
          s.manual.value = Math.max(0, Math.min(1, s.manual.value));
          if ((s.manual.target === 0 && s.manual.value === 0) || s.manual.stage !== k) s.manual = null;
        }
        const scrollFocus = i < N && f >= T.dropEnd ? i : null;
        const following = s.stages[k + 1]?.level;
        if (s.overview) {
          const o = s.overview;
          // the list follows the d-pad; with the mouse it stays still, so the block under the pointer doesn't move away
          const want = o.follow ? overviewScroll(s.ovLayout, o.sel) : o.scroll;
          o.scroll = Math.abs(want - o.scroll) < 0.5 ? want : o.scroll + (want - o.scroll) * 0.35;
          s.ovHit = drawOverview(ctx, t, s.ovItems, s.ovLayout, o.sel, o.armed, o.scroll);
        } else s.geo = drawGame(ctx, {
          layout,
          colors: level.items.map((e) => e.color),
          levelNumber: level.number,
          levelName: level.name,
          levelShort: level.short,
          nextLevel: following ? { number: following.number, name: following.name } : null,
          progress: local,
          t,
          focus: s.manual?.index ?? scrollFocus,
        });
        if (s.overview) {
          // nothing zooms while choosing
        } else if (s.manual) {
          zoom = ease(s.manual.value);
          zoomKey = `${k}:${s.manual.index}`;
          s.zoomRect = s.manual.rect;
          manual = true;
        } else if (scrollFocus !== null && s.geo) {
          zoom = scrollZoom(f);
          zoomKey = `${k}:${scrollFocus}`;
          s.zoomRect = pieceRect(s.geo, layout.placements[scrollFocus]);
        }
      }

      // Zoom wheel: follows the mouse wheel closely, then snaps; a click glides between the two positions
      const v = s.view;
      if (v.wheelAt && now - v.wheelAt > VIEW_SNAP_MS) {
        v.target = v.target >= 0.5 ? 1 : 0;
        v.wheelAt = 0;
      }
      if (s.reduced) v.value = Math.round(v.target);
      else {
        v.value += (v.target - v.value) * (1 - Math.exp(-dt * (v.wheelAt ? 20 : 6)));
        if (Math.abs(v.target - v.value) < 0.002) v.value = v.target;
      }
      // the wheel turns with the zoom
      if (v.turn !== v.value) {
        v.turn = v.value;
        wheelRef.current?.style.setProperty("--turn", v.value.toFixed(3));
      }

      applyTransform(zoom);

      // overview open: the page stays still, like on the start screen (the wheel moves the selection instead)
      const root = document.documentElement;
      const lock = s.overview ? "hidden" : "";
      if (root.style.overflow !== lock) {
        root.style.overflow = lock;
        root.style.scrollbarGutter = lock ? "stable" : ""; // no jump when the scrollbar goes away
      }

      const cursor = s.pointer && hitRef.current(s.pointer.x, s.pointer.y) ? "pointer" : "default";
      if (canvas.style.cursor !== cursor) canvas.style.cursor = cursor;

      // Experience page: fades in at the end of the zoom
      const overlay = overlayRef.current!;
      const opacity = Math.max(0, Math.min(1, (zoom - 0.7) / 0.3));
      // only touch the DOM when something changes: even an equal write makes the browser re-check styles
      const op = String(opacity);
      if (overlay.style.opacity !== op) overlay.style.opacity = op;
      const open = String(opacity > 0.5);
      if (overlay.dataset.open !== open) overlay.dataset.open = open;
      const shown = opacity > 0 ? zoomKey : "";
      if (shown !== s.shownDetail || manual !== s.shownManual) {
        s.shownDetail = shown;
        s.shownManual = manual;
        const [stage, index] = shown.split(":").map(Number);
        setDetail(shown ? { stage, index, manual } : null);
      }

      raf = requestAnimationFrame(frame);
    };

    /** Moves the console towards the viewer so the target piece fills the screen */
    const applyTransform = (zoom: number) => {
      const s = live.current;
      const device = deviceRef.current!;
      const tilt = s.tilt;
      const now = performance.now();
      if (now - tilt.lastMove > TILT_IDLE_MS) tilt.tx = tilt.ty = 0;
      // ease towards the target, then stop exactly on it: a transform that keeps changing by tiny
      // amounts is treated by the browser as an animation and kept at low resolution (blurry)
      tilt.x = Math.abs(tilt.tx - tilt.x) < 0.02 ? tilt.tx : tilt.x + (tilt.tx - tilt.x) * 0.08;
      tilt.y = Math.abs(tilt.ty - tilt.y) < 0.02 ? tilt.ty : tilt.y + (tilt.ty - tilt.y) * 0.08;
      const view = s.view.value; // zoom wheel: 0 = whole console, 1 = the screen fills the page
      const piece = s.reduced || !s.zoomRect ? 0 : zoom; // zoom into a piece (its page)
      const lean = 1 - Math.max(piece, view); // no tilt while zoomed
      const tiltCss = s.reduced ? "" : ` rotateX(${(tilt.x * lean).toFixed(2)}deg) rotateY(${(tilt.y * lean).toFixed(2)}deg)`;
      const lift = Math.round(s.lift);
      // the glare on the cover glass moves with the tilt (written only when it changes)
      const glass = glassRef.current;
      if (glass) {
        const gx = s.reduced ? "0" : ((tilt.y * lean) / 5).toFixed(3);
        const gy = s.reduced ? "0" : ((-tilt.x * lean) / 4).toFixed(3);
        if (glass.dataset.g !== `${gx},${gy}`) {
          glass.dataset.g = `${gx},${gy}`;
          glass.style.setProperty("--gx", gx);
          glass.style.setProperty("--gy", gy);
        }
      }

      if (piece <= 0.0005 && view <= 0.0005) {
        // Centred in the page, the console often starts at a fraction of a pixel, and the browser
        // then smooths all its text. Shift it onto whole device pixels.
        const still = tilt.x === 0 && tilt.y === 0 && lift === s.prevLift;
        s.prevLift = lift;
        if (!still) s.stillSince = 0;
        else if (!s.stillSince) s.stillSince = now;
        // measured once each time the console has settled (the last tilted frame is gone), not on every frame
        if (!still) s.measured = false;
        else if (!s.measured && now - s.stillSince > 100) {
          s.measured = true;
          const r = device.getBoundingClientRect();
          const dpr = window.devicePixelRatio || 1;
          const bx = r.left - s.snap.x;
          const by = r.top - lift - s.snap.y;
          s.snap.x = +(Math.round(bx * dpr) / dpr - bx).toFixed(3);
          s.snap.y = +(Math.round(by * dpr) / dpr - by).toFixed(3);
          s.restCanvas = canvas.getBoundingClientRect();
          s.gridFor = "";
          drawLcdGrid(gridRef.current!, s.restCanvas);
        }
        // at rest: a plain 2D shift and no will-change, so the browser repaints at full resolution
        setTransform(
          device,
          still ? `translate(${s.snap.x}px, ${s.snap.y + lift}px)` : `translate3d(${s.snap.x}px, ${s.snap.y + lift}px, 0)${tiltCss}`,
        );
        setWillChange(device, still && now - s.stillSince > 250);
        return;
      }
      s.prevLift = NaN;
      s.measured = false;

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const u = device.offsetWidth / 100;

      // Wheel zoom: the console moves towards the viewer (true 3D, like the piece zoom) until the
      // screen and its frame fill the page; the face is at depth 0, so magnification = P / (P - depth)
      const kView = Math.min((0.96 * vh) / (VIEW_FRAME.h * u), (0.96 * vw) / (VIEW_FRAME.w * u));
      let x = s.snap.x;
      let y = s.snap.y + lift + (DEVICE_CENTER_Y - VIEW_FRAME.cy) * u * view;
      let z = (PERSPECTIVE - PERSPECTIVE / kView) * view;

      // Piece zoom (its experience page), from wherever the wheel left the console
      if (piece > 0 && s.zoomRect) {
        const rest = s.restCanvas ?? canvas.getBoundingClientRect();
        const gap = GAP_U * u;
        const m0 = PERSPECTIVE / (PERSPECTIVE + gap); // the screen looks smaller: it's deeper
        const r = s.zoomRect;
        const sx = rest.left + ((r.x + r.w / 2) / SCREEN_W) * rest.width;
        const sy = rest.top + ((r.y + r.h / 2) / SCREEN_H) * rest.height;
        const size = Math.max((r.w / SCREEN_W) * rest.width, (r.h / SCREEN_H) * rest.height);
        const k = (ZOOM_FILL * Math.min(vw, vh)) / size;
        const M = m0 * k; // magnification needed on the screen plane
        const depth = PERSPECTIVE + gap - PERSPECTIVE / M;
        x += (-(sx - vw / 2) / m0 - x) * piece;
        y += (-(sy - vh / 2) / m0 - y) * piece;
        z += (depth - z) * piece;
      }
      const value = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, ${z.toFixed(2)}px)${tiltCss}`;
      // once the zoom has settled, drop will-change: the browser repaints the text sharp at the new size
      if (device.dataset.transform !== value) s.stillSince = 0;
      else if (!s.stillSince) s.stillSince = now;
      setTransform(device, value);
      setWillChange(device, s.stillSince > 0 && now - s.stillSince > 250);
      // zoom settled: redraw the grid at the size the screen now has on the page
      if (s.stillSince > 0 && now - s.stillSince > 250 && s.gridFor !== value) {
        s.gridFor = value;
        drawLcdGrid(gridRef.current!, canvas.getBoundingClientRect());
      }
    };

    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      document.documentElement.style.overflow = "";
      document.documentElement.style.scrollbarGutter = "";
    };
  }, [owner, experiences.length, levels]);

  const onPointerMove = (e: React.PointerEvent) => {
    const tilt = live.current.tilt;
    // small angles: the more a surface is rotated in 3D, the softer Chrome renders it
    tilt.ty = (e.clientX / window.innerWidth - 0.5) * 10;
    tilt.tx = -(e.clientY / window.innerHeight - 0.5) * 8;
    tilt.lastMove = performance.now();
  };

  const detailLevel = detail ? stages[detail.stage]?.level : undefined;
  const shown = detail && detailLevel ? detailLevel.items[detail.index] : null;
  const fg = shown ? (isLight(shown.color) ? "#000" : "#fff") : undefined;
  const height = mode === "game" && total ? total * segment + viewportH : undefined;

  return (
    <div className={`${styles.root} ${pixelFont.variable} ${textFont.variable}`} style={{ height: height ?? "100svh" }}>
      <Cartridge
        ref={cartRef}
        getSlot={getSlot}
        onApproach={onApproach}
        onInserted={onInserted}
        photo={CARD_PHOTO}
        owner={owner}
        label={labels.aria.cartridge}
        hidden={inserted}
        active={entered}
        away={away}
      />
      <div className={styles.backdrop} data-on={inserted} aria-hidden>
        <span className={styles.grid} />
        <span className={styles.pulse} />
        <span className={styles.pulse} />
      </div>
      <div className={styles.stage} onPointerMove={onPointerMove}>
        <TerminalIntro owner={owner} inserted={inserted} onLoaded={onLoaded} onLanguage={onLanguage} />
        <div ref={deviceRef} className={styles.device}>
          <Edges />
          <div className={styles.lcd}>
            <canvas
              ref={canvasRef}
              className={styles.canvas}
              width={SCREEN_W}
              height={SCREEN_H}
              onClick={onCanvasClick}
              onPointerMove={onCanvasPointer}
              onPointerLeave={() => (live.current.pointer = null)}
              aria-label={labels.aria.screen}
            />
            <canvas ref={gridRef} className={styles.lcdGrid} width={0} height={0} aria-hidden />
            <div className={styles.lcdTexture} aria-hidden />
            <div className={styles.lcdShade} aria-hidden />
          </div>
          <div className={`${styles.wall} ${styles.wallTop}`} />
          <div className={`${styles.wall} ${styles.wallBottom}`} />
          <div className={`${styles.wall} ${styles.wallLeft}`} />
          <div className={`${styles.wall} ${styles.wallRight}`} />

          <button
            type="button"
            className={styles.power}
            data-on={mode !== "off"}
            onClick={powerOff}
            aria-label={labels.aria.power}
            tabIndex={mode === "off" ? -1 : 0}
          >
            <span>OFF</span>
          </button>
          <button
            ref={wheelRef}
            type="button"
            className={styles.volume}
            onClick={toggleView}
            aria-label={labels.aria.zoom}
            tabIndex={mode === "off" ? -1 : 0}
          />
          <Face powered={mode !== "off"} />
          <div ref={glassRef} className={styles.glass} />

          <div className={styles.dpad}>
            <DpadShape />
            <button type="button" aria-label={labels.aria.up} className={`${styles.dpadHit} ${styles.up}`} onClick={() => press("up")} />
            <button type="button" aria-label={labels.aria.down} className={`${styles.dpadHit} ${styles.down}`} onClick={() => press("down")} />
            <button type="button" aria-label={labels.aria.left} className={`${styles.dpadHit} ${styles.left}`} onClick={() => press("left")} />
            <button type="button" aria-label={labels.aria.right} className={`${styles.dpadHit} ${styles.right}`} onClick={() => press("right")} />
          </div>
          <button type="button" aria-label="A" className={`${styles.control} ${styles.round} ${styles.btnA}`} onClick={() => press("a")} />
          <button type="button" aria-label="B" className={`${styles.control} ${styles.round} ${styles.btnB}`} onClick={() => press("b")} />
          <button type="button" aria-label="Select" className={`${styles.control} ${styles.pill} ${styles.btnSelect}`} onClick={() => press("select")} />
          <button type="button" aria-label="Start" className={`${styles.control} ${styles.pill} ${styles.btnStart}`} onClick={() => press("start")} />
        </div>
      </div>

      <div
        ref={overlayRef}
        className={styles.detail}
        style={{ background: shown?.color, color: fg }}
        onClick={(e) => detail?.manual && e.target === e.currentTarget && closeManual()}
        aria-hidden={!shown}
      >
        {shown && (
          <article className={styles.page}>
            <div className={styles.pageArea}>
              {labels.page.level} {detailLevel!.number} · {detailLevel!.name} · {detail!.index + 1}/{detailLevel!.items.length}
            </div>
            <h2 className={styles.pageTitle}>{shown.title}</h2>
            <div className={styles.pageMeta}>
              {[shown.role, shown.organization, shown.period].filter(Boolean).join(" · ")}
            </div>
            {shown.summary && <p className={styles.pageSummary}>{shown.summary}</p>}
            {shown.sections.map((s, k) => (
              <section key={k} className={styles.pageSection}>
                {s.title && <h3>{s.title}</h3>}
                <p>{s.content}</p>
              </section>
            ))}
            {detail!.manual ? (
              <button type="button" className={styles.close} onClick={closeManual}>
                {labels.page.close}
              </button>
            ) : (
              <div className={styles.pageHint}>{labels.page.keepScrolling}</div>
            )}
          </article>
        )}
      </div>
    </div>
  );
}

/** The plastic front of the console, with the screen window cut out. Coordinates in console units. */
function Face({ powered }: { powered: boolean }) {
  // Outer shell and bezel are drawn with the window as a hole (even-odd fill)
  const win = WINDOW_PATH;
  const shell = SHELL_PATH;
  // Bezel with the big rounded bottom-right corner
  const bezel = "M9 5 H91 Q95 5 95 9 V101 Q95 115 81 115 H10 Q5 115 5 110 V9 Q5 5 9 5 Z";
  return (
    <svg className={styles.face} viewBox="0 0 100 164" preserveAspectRatio="none" aria-hidden>
      <defs>
        {/* rounded front edge: light from the top left, shade at the bottom right */}
        <linearGradient id="nk-bevel" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.9" />
          <stop offset="0.45" stopColor="#fff" stopOpacity="0.15" />
          <stop offset="0.7" stopColor="#000" stopOpacity="0.08" />
          <stop offset="1" stopColor="#000" stopOpacity="0.35" />
        </linearGradient>
        <linearGradient id="nk-hole" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8e8a83" />
          <stop offset="0.45" stopColor="#b3afa8" />
          <stop offset="1" stopColor="#dedbd5" />
        </linearGradient>
        <clipPath id="nk-shell-clip">
          <path d={SHELL_PATH} />
        </clipPath>
        <linearGradient id="nk-shell" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--shell-light)" />
          <stop offset="0.5" stopColor="var(--shell)" />
          <stop offset="1" stopColor="var(--shell-dark)" />
        </linearGradient>
      </defs>
      <path d={shell + win} fill="url(#nk-shell)" fillRule="evenodd" />
      <path d={shell} fill="none" stroke="url(#nk-bevel)" strokeWidth="1.6" clipPath="url(#nk-shell-clip)" />
      <path d={bezel + win} fill="var(--bezel)" fillRule="evenodd" />
      {/* Two-colour stripes across the top of the bezel */}
      {/* OFF ◂ ON marking by the power switch */}
      <text x="31" y="3.1" className={styles.logoSmall} textAnchor="start">
        ◂ OFF·ON
      </text>
      <path d="M12 7.6 H88" stroke="var(--stripe)" strokeWidth="0.45" />
      <path d="M12 8.8 H88" stroke="var(--ink)" strokeWidth="0.45" />
      {/* power LED, on the bezel below the screen */}
      <circle cx="12" cy="111.9" r="0.75" fill={powered ? "#ff3b3b" : "#5b4a4e"} />
      {powered && <circle cx="12" cy="111.9" r="1.8" fill="#ff3b3b" opacity="0.25" />}
      {/* next to the zoom wheel on the right edge */}
      <text transform="translate(97.6 23.5) rotate(90)" className={styles.logoSmall} textAnchor="middle">
        ZOOM
      </text>
      <text x="13.6" y="112.7" className={styles.logoSmall} style={{ fill: "#d8d6dc" }}>
        PWR
      </text>
      <text x="7" y="120.2" className={styles.logo} textAnchor="start">
        GAMEFOLIO
      </text>
      {/* cross-shaped recess around the d-pad */}
      <path d={CROSS_PATH} transform="translate(11 122)" fill="url(#nk-hole)" stroke="url(#nk-hole)" strokeWidth="2.2" strokeLinejoin="round" />
      {/* recesses the buttons sit in: shaded at the top, lit at the bottom */}
      <circle cx="83" cy="129" r="7" fill="url(#nk-hole)" />
      <circle cx="67" cy="137" r="7" fill="url(#nk-hole)" />
      {[39, 57].map((cx) => (
        <rect key={cx} x={cx - 6.9} y="151.6" width="13.8" height="4.6" rx="2.3" fill="url(#nk-hole)" transform={`rotate(-25 ${cx} 153.9)`} />
      ))}
      <text x="39" y="161" className={styles.label} textAnchor="middle" transform="rotate(-25 39 161)">
        SELECT
      </text>
      <text x="57" y="161" className={styles.label} textAnchor="middle" transform="rotate(-25 57 161)">
        START
      </text>
      <text x="83" y="140.2" className={styles.labelBig} textAnchor="middle">
        A
      </text>
      <text x="67" y="148.2" className={styles.labelBig} textAnchor="middle">
        B
      </text>
      {[0, 1, 2, 3, 4].map((k) => (
        <rect key={k} x={78 + k * 3} y="146" width="1.2" height="12" rx="0.6" fill="var(--shell-dark)" transform={`rotate(-20 ${78 + k * 3} 152)`} />
      ))}
    </svg>
  );
}

/** The thickness of the console: slices of the shell outline stacked behind the face, darker towards the back */
function Edges() {
  return (
    <>
      {Array.from({ length: EDGE_LAYERS }, (_, k) => (
        <svg
          key={k}
          className={styles.edge}
          viewBox="0 0 100 164"
          preserveAspectRatio="none"
          aria-hidden
          style={{ transform: `translateZ(calc(var(--u) * ${(-(k + 1) * EDGE_STEP_U).toFixed(2)}))` }}
        >
          <path
            d={SHELL_PATH + WINDOW_PATH}
            fill={`color-mix(in srgb, var(--shell-dark), #000 ${Math.round(8 + (k / EDGE_LAYERS) * 26)}%)`}
            fillRule="evenodd"
          />
        </svg>
      ))}
      <div className={styles.shadow} style={{ transform: `translateZ(calc(var(--u) * ${(-(EDGE_LAYERS + 1) * EDGE_STEP_U).toFixed(2)}))` }} />
    </>
  );
}

/** Outline of the d-pad, 26 x 26 console units */
const CROSS_PATH =
  "M9 1 Q9 0 10 0 H16 Q17 0 17 1 V9 H25 Q26 9 26 10 V16 Q26 17 25 17 H17 V25 Q17 26 16 26 H10 Q9 26 9 25 V17 H1 Q0 17 0 16 V10 Q0 9 1 9 H9 Z";

/** The d-pad: one moulded cross (two separate bars drift apart when the console tilts).
    Thickness below, a glossy rim on the top edges, embossed arrows and a concave centre. */
function DpadShape() {
  const arrows = [
    { d: "M13 2.6 L15 5.4 H11 Z" }, // up
    { d: "M13 23.4 L15 20.6 H11 Z" }, // down
    { d: "M2.6 13 L5.4 11 V15 Z" }, // left
    { d: "M23.4 13 L20.6 11 V15 Z" }, // right
  ];
  return (
    <svg className={styles.dpadShape} viewBox="0 -0.5 26 27.5" aria-hidden>
      <defs>
        {/* top face: lighter in the middle of each arm, darker towards the edges */}
        <radialGradient id="nk-dpad-face" cx="0.45" cy="0.4" r="0.75">
          <stop offset="0" stopColor="#3b3b42" />
          <stop offset="0.6" stopColor="#2a2a30" />
          <stop offset="1" stopColor="#1c1c20" />
        </radialGradient>
        <linearGradient id="nk-dpad-rim" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.38" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0.06" />
          <stop offset="1" stopColor="#000" stopOpacity="0.5" />
        </linearGradient>
        {/* the pivot dimple is concave: shaded at the top, lit at the bottom */}
        <linearGradient id="nk-dpad-dimple" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0e0e10" />
          <stop offset="1" stopColor="#3a3a41" />
        </linearGradient>
        <clipPath id="nk-dpad-clip">
          <path d={CROSS_PATH} />
        </clipPath>
      </defs>
      {/* soft shadow on the plastic, then the side of the cross */}
      <path d={CROSS_PATH} transform="translate(0.4 1.6)" fill="#000" opacity="0.28" />
      <path d={CROSS_PATH} transform="translate(0 1.1)" fill="#0b0b0d" />
      <path d={CROSS_PATH} fill="url(#nk-dpad-face)" />
      {/* rounded top edge */}
      <path d={CROSS_PATH} fill="none" stroke="url(#nk-dpad-rim)" strokeWidth="1.1" clipPath="url(#nk-dpad-clip)" />
      {/* faint grooves where the arms meet the centre */}
      <path d="M9 9 L11 11 M17 9 L15 11 M9 17 L11 15 M17 17 L15 15" stroke="#000" strokeOpacity="0.35" strokeWidth="0.3" />
      {/* embossed arrows: a dark edge below, a light edge above */}
      {arrows.map((a) => (
        <g key={a.d}>
          <path d={a.d} fill="#fff" opacity="0.1" transform="translate(0 -0.25)" />
          <path d={a.d} fill="#18181b" />
        </g>
      ))}
      <circle cx="13" cy="13" r="2.4" fill="url(#nk-dpad-dimple)" />
      <circle cx="13" cy="13" r="2.4" fill="none" stroke="#000" strokeOpacity="0.4" strokeWidth="0.25" />
    </svg>
  );
}
