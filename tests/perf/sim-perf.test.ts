import { describe, expect, it } from "vitest";
import { maps } from "../../src/data/maps";
import { rules } from "../../src/data/rules";
import { playerId } from "../../src/shared/ids";
import { createWorld, spawnUnit, stepWorld } from "../../src/sim/world";

describe("headless sim performance", () => {
  it("steps 300+ units within a broad CI budget", () => {
    const world = createWorld({ rawMap: maps["basin-ridge"]!, rules, seed: 31 });
    for (let i = 0; i < 320; i += 1) {
      spawnUnit(world, playerId(i % 2), i % 2 === 0 ? "sunrunner" : "reedScout", {
        x: 5 + (i % 20),
        y: 5 + Math.floor(i / 20)
      });
    }
    const start = performance.now();
    for (let i = 0; i < 60; i += 1) {
      stepWorld(world);
    }
    const elapsed = performance.now() - start;
    expect(elapsed).toBeLessThan(2500);
  });
});
