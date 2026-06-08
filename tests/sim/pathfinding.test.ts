import { describe, expect, it } from "vitest";
import { maps } from "../../src/data/maps";
import { loadSimMap, tileIndex } from "../../src/sim/map";
import { findPath } from "../../src/sim/pathfinding";

describe("pathfinding", () => {
  it("finds a deterministic path around impassable terrain", () => {
    const map = loadSimMap(maps["basin-ridge"]!);
    const path = findPath(map, { x: 6, y: 7 }, { x: 30, y: 21 }, { occupantAt: () => undefined });
    expect(path.length).toBeGreaterThan(0);
    for (const tile of path) {
      expect(map.passable[tileIndex(map, tile)]).toBe(true);
    }
    const second = findPath(map, { x: 6, y: 7 }, { x: 30, y: 21 }, { occupantAt: () => undefined });
    expect(second).toEqual(path);
  });
});
