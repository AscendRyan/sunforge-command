import { describe, expect, it } from "vitest";
import { maps } from "../../src/data/maps";
import { rules } from "../../src/data/rules";
import { playerId } from "../../src/shared/ids";
import { canPlaceBuilding, createWorld } from "../../src/sim/world";

describe("building placement", () => {
  it("allows adjacent owned placement and rejects impassable terrain", () => {
    const world = createWorld({ rawMap: maps["basin-ridge"]!, rules, seed: 12 });
    expect(canPlaceBuilding(world, playerId(0), "hf_solar", { x: 14, y: 8 })).toBe(true);
    expect(canPlaceBuilding(world, playerId(0), "hf_solar", { x: 28, y: 1 })).toBe(false);
  });
});
