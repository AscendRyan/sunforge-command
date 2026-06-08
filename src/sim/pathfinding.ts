import type { TilePoint } from "../shared/commands";
import type { EntityId } from "../shared/ids";
import type { SimMap } from "./map";
import { isInsideMap, tileIndex } from "./map";

export type PathBlocker = {
  readonly occupantAt: (tile: TilePoint) => EntityId | undefined;
};

type NodeRecord = {
  readonly tile: TilePoint;
  readonly index: number;
  readonly g: number;
  readonly h: number;
  readonly f: number;
};

const neighbors: readonly TilePoint[] = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 }
];

const heuristic = (a: TilePoint, b: TilePoint): number =>
  Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

const isBetter = (candidate: NodeRecord, current: NodeRecord): boolean => {
  if (candidate.f !== current.f) {
    return candidate.f < current.f;
  }
  if (candidate.h !== current.h) {
    return candidate.h < current.h;
  }
  if (candidate.tile.y !== current.tile.y) {
    return candidate.tile.y < current.tile.y;
  }
  return candidate.tile.x < current.tile.x;
};

const findBestOpenIndex = (open: readonly NodeRecord[]): number => {
  let best = 0;
  for (let i = 1; i < open.length; i += 1) {
    if (isBetter(open[i], open[best])) {
      best = i;
    }
  }
  return best;
};

const reconstructPath = (
  map: SimMap,
  cameFrom: readonly number[],
  startIndex: number,
  goalIndex: number
): TilePoint[] => {
  const reversed: TilePoint[] = [];
  let current = goalIndex;
  while (current !== startIndex && current >= 0) {
    reversed.push({ x: current % map.width, y: Math.floor(current / map.width) });
    current = cameFrom[current];
  }
  reversed.reverse();
  return reversed;
};

export const findPath = (
  map: SimMap,
  start: TilePoint,
  goal: TilePoint,
  blocker: PathBlocker,
  maxIterations = 1200
): TilePoint[] => {
  if (!isInsideMap(map, start) || !isInsideMap(map, goal)) {
    return [];
  }
  const startIndex = tileIndex(map, start);
  const goalIndex = tileIndex(map, goal);
  if (startIndex === goalIndex) {
    return [];
  }

  const tileCount = map.width * map.height;
  const gScore = Array<number>(tileCount).fill(1_000_000_000);
  const cameFrom = Array<number>(tileCount).fill(-1);
  const closed = Array<boolean>(tileCount).fill(false);
  const open: NodeRecord[] = [];

  const startH = heuristic(start, goal);
  gScore[startIndex] = 0;
  open.push({ tile: start, index: startIndex, g: 0, h: startH, f: startH });

  let iterations = 0;
  while (open.length > 0 && iterations < maxIterations) {
    iterations += 1;
    const bestIndex = findBestOpenIndex(open);
    const current = open.splice(bestIndex, 1)[0];
    if (current.index === goalIndex) {
      return reconstructPath(map, cameFrom, startIndex, goalIndex);
    }
    if (closed[current.index]) {
      continue;
    }
    closed[current.index] = true;

    for (const delta of neighbors) {
      const nextTile = { x: current.tile.x + delta.x, y: current.tile.y + delta.y };
      if (!isInsideMap(map, nextTile)) {
        continue;
      }
      const nextIndex = tileIndex(map, nextTile);
      if (closed[nextIndex] || !map.passable[nextIndex]) {
        continue;
      }
      const occupant = blocker.occupantAt(nextTile);
      if (occupant !== undefined && nextIndex !== goalIndex) {
        continue;
      }
      const tentativeG = current.g + 1;
      if (tentativeG >= gScore[nextIndex]) {
        continue;
      }
      cameFrom[nextIndex] = current.index;
      gScore[nextIndex] = tentativeG;
      const h = heuristic(nextTile, goal);
      open.push({
        tile: nextTile,
        index: nextIndex,
        g: tentativeG,
        h,
        f: tentativeG + h
      });
    }
  }
  return [];
};
