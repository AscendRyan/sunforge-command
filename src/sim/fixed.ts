import { TILE_SIZE } from "../shared/constants";
import type { TilePoint } from "../shared/commands";

export type FixedPoint = number;

export type FixedPoint2 = {
  readonly x: FixedPoint;
  readonly y: FixedPoint;
};

export const tileToSubunits = (tile: number): FixedPoint => tile * TILE_SIZE;

export const tileCenterToSubunits = (tile: number): FixedPoint =>
  tile * TILE_SIZE + Math.trunc(TILE_SIZE / 2);

export const pointTileCenter = (tile: TilePoint): FixedPoint2 => ({
  x: tileCenterToSubunits(tile.x),
  y: tileCenterToSubunits(tile.y)
});

export const subunitsToTile = (value: FixedPoint): number => Math.floor(value / TILE_SIZE);

export const fixedDistanceSquared = (a: FixedPoint2, b: FixedPoint2): number => {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
};

export const tileDistanceSquared = (a: TilePoint, b: TilePoint): number => {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
};

export const moveToward = (
  current: FixedPoint2,
  target: FixedPoint2,
  maxStep: FixedPoint
): FixedPoint2 => {
  const dx = target.x - current.x;
  const dy = target.y - current.y;
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  const maxAxis = Math.max(ax, ay);
  if (maxAxis <= maxStep) {
    return target;
  }

  const stepX = ax === 0 ? 0 : Math.max(1, Math.trunc((ax * maxStep) / maxAxis));
  const stepY = ay === 0 ? 0 : Math.max(1, Math.trunc((ay * maxStep) / maxAxis));

  return {
    x: current.x + Math.sign(dx) * stepX,
    y: current.y + Math.sign(dy) * stepY
  };
};

export const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));
