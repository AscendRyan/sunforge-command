import type { TilePoint } from "../shared/commands";

export type Camera = {
  x: number;
  y: number;
  tilePixels: number;
};

export const createCamera = (): Camera => ({
  x: 0,
  y: 0,
  tilePixels: 32
});

export const screenToTile = (camera: Camera, x: number, y: number): TilePoint => ({
  x: Math.floor(camera.x + x / camera.tilePixels),
  y: Math.floor(camera.y + y / camera.tilePixels)
});

export const tileToScreen = (
  camera: Camera,
  point: { readonly x: number; readonly y: number }
): { readonly x: number; readonly y: number } => ({
  x: (point.x - camera.x) * camera.tilePixels,
  y: (point.y - camera.y) * camera.tilePixels
});
