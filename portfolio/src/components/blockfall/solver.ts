// Deterministic layout: given the experiences in order, finds the board and one piece per
// experience such that every piece can drop straight down in that order, no holes are ever
// left, and the last piece completes the board exactly (all lines clear at the end).
//
// How: we fill the well bottom-up. Because a piece may never cover an empty cell, every
// column is always a solid stack, so the state is just the column heights. Each piece must
// cover the first empty cell (lowest row, leftmost column); a depth-first search with
// memoization tries shapes/rotations in an order derived from the experience id, so the
// same input always gives the same result.

import { type Cell, SHAPES, SHAPES_BY_SIZE, type ShapeId } from "./pieces";

export type Placement = {
  shape: ShapeId;
  /** final rotation (quarter-turns clockwise from the spawn orientation) */
  rotation: number;
  /** final position of the shape's bottom-left corner */
  x: number;
  y: number;
  /** absolute cells on the board */
  cells: Cell[];
  /** column heights before this piece landed */
  heightsBefore: number[];
};

export type Layout = { width: number; height: number; placements: Placement[] };

const MIN_WIDTH = 4;
const MAX_WIDTH = 10;
const NODE_BUDGET = 60_000;

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const rotate = <T,>(items: T[], k: number) => items.map((_, i) => items[(i + k) % items.length]);

type Board = { width: number; sizes: number[] };

/** Candidate boards, best first. Uses 4-cell pieces only, unless the area doesn't divide the width. */
function candidateBoards(n: number): Board[] {
  const area = 4 * n;
  // The well is about 0.87x as wide as it is tall, including 4 rows of headroom:
  // W = 0.87 * (area / W + 4)  =>  W^2 - 3.5 W - 0.87 area = 0
  const ideal = (3.5 + Math.sqrt(12.25 + 3.48 * area)) / 2;
  const minWidth = n < 3 ? MIN_WIDTH : 6;
  const out: (Board & { score: number })[] = [];

  for (let width = minWidth; width <= MAX_WIDTH; width++) {
    const r = area % width;
    for (const d of r === 0 ? [0] : [width - r, -r]) {
      if (Math.abs(d) > n || (area + d) / width < 1) continue;
      // spread the changed pieces evenly along the sequence
      const sizes = Array<number>(n).fill(4);
      for (let j = 0; j < Math.abs(d); j++) sizes[Math.floor(((j + 0.5) * n) / Math.abs(d))] += Math.sign(d);
      out.push({ width, sizes, score: Math.abs(d) * 2 + Math.abs(width - ideal) });
    }
  }
  return out.sort((a, b) => a.score - b.score || b.width - a.width);
}

function trySolve(ids: string[], { width, sizes }: Board): Layout | null {
  const n = ids.length;
  const height = sizes.reduce((a, b) => a + b, 0) / width;
  const heights = Array<number>(width).fill(0);
  const placements: Placement[] = [];
  const failed = new Set<string>();
  let nodes = 0;

  const dfs = (i: number, prevShape: ShapeId | null): boolean => {
    if (i === n) return true;
    if (++nodes > NODE_BUDGET) return false;
    const key = `${i}|${heights.join(",")}`;
    if (failed.has(key)) return false;

    const minH = Math.min(...heights);
    const tx = heights.indexOf(minH);
    const h = hash(ids[i]);

    // deterministic variety: start from a different shape per experience, avoid repeating the previous one
    let shapes = rotate(SHAPES_BY_SIZE[sizes[i]], h % SHAPES_BY_SIZE[sizes[i]].length);
    if (prevShape && shapes.includes(prevShape)) shapes = [...shapes.filter((s) => s !== prevShape), prevShape];

    for (const id of shapes) {
      for (const rotation of rotate([0, 1, 2, 3], (h >>> 3) % 4)) {
        const cells = SHAPES[id].rotations[rotation];
        if (rotation > 0 && SHAPES[id].rotations.slice(0, rotation).some((c) => same(c, cells))) continue;

        // the shape's first cell (lowest row, leftmost) goes on the first empty cell of the board
        const ox = tx - cells[0][0];
        const oy = minH - cells[0][1];

        // each column of the piece must be contiguous and sit exactly on that column's stack
        const cols = new Map<number, number[]>();
        for (const [cx, cy] of cells) (cols.get(cx) ?? cols.set(cx, []).get(cx)!).push(cy);
        let ok = true;
        for (const [cx, ys] of cols) {
          const col = ox + cx;
          ys.sort((a, b) => a - b);
          if (col < 0 || col >= width) ok = false;
          else if (oy + ys[0] !== heights[col]) ok = false;
          else if (ys[ys.length - 1] - ys[0] !== ys.length - 1) ok = false;
          else if (oy + ys[ys.length - 1] >= height) ok = false;
          if (!ok) break;
        }
        if (!ok) continue;

        const before = [...heights];
        for (const [cx, ys] of cols) heights[ox + cx] = oy + ys[ys.length - 1] + 1;
        placements.push({
          shape: id,
          rotation,
          x: ox,
          y: oy,
          cells: cells.map(([cx, cy]) => [ox + cx, oy + cy] as const),
          heightsBefore: before,
        });
        if (dfs(i + 1, id)) return true;
        placements.pop();
        heights.splice(0, width, ...before);
      }
    }
    failed.add(key);
    return false;
  };

  return dfs(0, null) ? { width, height, placements } : null;
}

const same = (a: Cell[], b: Cell[]) => a.length === b.length && a.every((c, i) => c[0] === b[i][0] && c[1] === b[i][1]);

/** One entry per experience id, in the order they should fall (oldest first). */
export function solveLayout(ids: string[]): Layout {
  if (ids.length === 0) return { width: 6, height: 0, placements: [] };
  for (const board of candidateBoards(ids.length)) {
    const layout = trySolve(ids, board);
    if (layout) return layout;
  }
  throw new Error(`No layout found for ${ids.length} pieces`);
}
