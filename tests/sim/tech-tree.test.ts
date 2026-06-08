import { describe, expect, it } from "vitest";
import { maps } from "../../src/data/maps";
import { rules } from "../../src/data/rules";
import { commandSequence, playerId, tick } from "../../src/shared/ids";
import { createWorld, stepWorld } from "../../src/sim/world";

describe("tech and faction gating", () => {
  it("rejects buildings outside the player's faction roster", () => {
    const world = createWorld({ rawMap: maps["basin-ridge"]!, rules, seed: 13 });
    stepWorld(world, [
      {
        playerId: playerId(0),
        executeTick: tick(0),
        sequence: commandSequence(1),
        command: { type: "queueBuilding", buildingId: "ml_bloom" }
      }
    ]);
    expect(world.players[0]!.structureQueue.length).toBe(0);
  });
});
