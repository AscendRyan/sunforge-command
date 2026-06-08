import { describe, expect, it } from "vitest";
import { maps } from "../../src/data/maps";
import { rules } from "../../src/data/rules";
import { playerId } from "../../src/shared/ids";
import { canPlaceBuilding, createWorld } from "../../src/sim/world";

describe("building placement", () => {
  it("allows adjacent owned placement and rejects impassable terrain", () => {
    const world = createWorld({ rawMap: maps["basin-ridge"]!, rules, seed: 12 });
    expect(canPlaceBuilding(world, playerId(0), "hf_solar", { x: 9, y: 5 })).toBe(true);
    expect(canPlaceBuilding(world, playerId(0), "hf_solar", { x: 18, y: 1 })).toBe(false);
  });
});
