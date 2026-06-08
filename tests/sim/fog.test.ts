import { describe, expect, it } from "vitest";
import { maps } from "../../src/data/maps";
import { rules } from "../../src/data/rules";
import { createWorld } from "../../src/sim/world";

describe("fog of war", () => {
  it("starts with local base visible and enemy base shrouded", () => {
    const world = createWorld({ rawMap: maps["basin-ridge"]!, rules, seed: 11 });
    const localStart = world.map.starts[0]!;
    const enemyStart = world.map.starts[1]!;
    const localIndex = localStart.y * world.map.width + localStart.x;
    const enemyIndex = enemyStart.y * world.map.width + enemyStart.x;
    expect(world.fog[0]![localIndex]).toBe(2);
    expect(world.fog[0]![enemyIndex]).not.toBe(2);
  });
});
