import { describe, expect, it } from "vitest";
import { maps } from "../../src/data/maps";
import { rules } from "../../src/data/rules";
import { createWorld, stepWorld } from "../../src/sim/world";

describe("economy", () => {
  it("harvesters mine ore and deposit credits", () => {
    const world = createWorld({ rawMap: maps["basin-ridge"]!, rules, seed: 9 });
    const startingCredits = world.players[0]!.credits;
    for (let i = 0; i < 900; i += 1) {
      stepWorld(world);
    }
    expect(world.players[0]!.credits).toBeGreaterThan(startingCredits);
    expect(world.ore.some((amount, index) => amount < world.map.initialOre[index]!)).toBe(true);
  });
});
