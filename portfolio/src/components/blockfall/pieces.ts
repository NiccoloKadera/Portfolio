// Piece shapes. Coordinates are [x, y] with y going UP (row 0 = bottom of the well).
// The 7 classic 4-cell pieces, plus a few 3- and 5-cell ones that the solver uses
// only when needed to close the board perfectly.

export type Cell = readonly [x: number, y: number];

export type ShapeId = "I" | "O" | "T" | "S" | "Z" | "J" | "L" | "I3" | "V3" | "P" | "L5" | "U";

export type Shape = {
  id: ShapeId;
  size: number;
  /** rotations[r] = the shape turned r quarter-turns clockwise, normalized and sorted (by y, then x) */
  rotations: Cell[][];
};

const BASE: Record<ShapeId, Cell[]> = {
  I: [[0, 0], [1, 0], [2, 0], [3, 0]],
  O: [[0, 0], [1, 0], [0, 1], [1, 1]],
  T: [[0, 0], [1, 0], [2, 0], [1, 1]],
  S: [[0, 0], [1, 0], [1, 1], [2, 1]],
  Z: [[1, 0], [2, 0], [0, 1], [1, 1]],
  J: [[0, 0], [1, 0], [2, 0], [0, 1]],
  L: [[0, 0], [1, 0], [2, 0], [2, 1]],
  I3: [[0, 0], [1, 0], [2, 0]],
  V3: [[0, 0], [1, 0], [0, 1]],
  P: [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2]],
  L5: [[0, 0], [1, 0], [2, 0], [3, 0], [0, 1]],
  U: [[0, 0], [2, 0], [0, 1], [1, 1], [2, 1]],
};

function normalize(cells: Cell[]): Cell[] {
  const minX = Math.min(...cells.map((c) => c[0]));
  const minY = Math.min(...cells.map((c) => c[1]));
  return cells
    .map(([x, y]) => [x - minX, y - minY] as const)
    .sort((a, b) => a[1] - b[1] || a[0] - b[0]);
}

const rotateCW = (cells: Cell[]): Cell[] => cells.map(([x, y]) => [y, -x] as const);

export const SHAPES = Object.fromEntries(
  (Object.keys(BASE) as ShapeId[]).map((id) => {
    const rotations: Cell[][] = [normalize(BASE[id])];
    for (let r = 1; r < 4; r++) rotations.push(normalize(rotateCW(rotations[r - 1])));
    return [id, { id, size: BASE[id].length, rotations }];
  }),
) as Record<ShapeId, Shape>;

/** Shapes by number of cells, in default preference order */
export const SHAPES_BY_SIZE: Record<number, ShapeId[]> = {
  3: ["I3", "V3"],
  4: ["T", "L", "J", "S", "Z", "O", "I"],
  5: ["P", "L5", "U"],
};

export const shapeWidth = (cells: readonly Cell[]) => Math.max(...cells.map((c) => c[0])) + 1;
export const shapeHeight = (cells: readonly Cell[]) => Math.max(...cells.map((c) => c[1])) + 1;
