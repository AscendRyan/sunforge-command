import type { TilePoint } from "../shared/commands";
import type { RawMap, RawRect } from "../shared/map";

export type Terrain = "clear" | "water" | "cliff";

export type SimMap = {
  readonly id: string;
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly terrain: Terrain[];
  readonly passable: boolean[];
  readonly buildable: boolean[];
  readonly initialOre: number[];
  readonly starts: readonly TilePoint[];
};

const index = (width: number, x: number, y: number): number => y * width + x;

const applyRect = <T>(
  map: T[],
  width: number,
  height: number,
  rect: RawRect,
  value: T
): void => {
  const maxY = Math.min(height, rect.y + rect.h);
  const maxX = Math.min(width, rect.x + rect.w);
  for (let y = Math.max(0, rect.y); y < maxY; y += 1) {
    for (let x = Math.max(0, rect.x); x < maxX; x += 1) {
      map[index(width, x, y)] = value;
    }
  }
};

export const loadSimMap = (raw: RawMap): SimMap => {
  const tileCount = raw.width * raw.height;
  const terrain = Array<Terrain>(tileCount).fill("clear");
  const ore = Array<number>(tileCount).fill(0);

  for (const rect of raw.waterRects) {
    applyRect(terrain, raw.width, raw.height, rect, "water");
  }
  for (const rect of raw.cliffRects) {
    applyRect(terrain, raw.width, raw.height, rect, "cliff");
  }
  for (const rect of raw.oreRects) {
    applyRect(ore, raw.width, raw.height, rect, rect.amount);
  }

  const passable = terrain.map((tile) => tile === "clear");
  const buildable = terrain.map((tile) => tile === "clear");

  return {
    id: raw.id,
    name: raw.name,
    width: raw.width,
    height: raw.height,
    terrain,
    passable,
    buildable,
    initialOre: ore,
    starts: raw.starts
  };
};

export const isInsideMap = (map: SimMap, point: TilePoint): boolean =>
  point.x >= 0 && point.y >= 0 && point.x < map.width && point.y < map.height;

export const tileIndex = (map: SimMap, point: TilePoint): number => point.y * map.width + point.x;

export const indexToTile = (map: SimMap, tile: number): TilePoint => ({
  x: tile % map.width,
  y: Math.floor(tile / map.width)
});
