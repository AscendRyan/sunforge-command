import { describe, expect, it } from "vitest";
import { maps } from "../../src/data/maps";
import { rules } from "../../src/data/rules";
import { commandSequence, playerId, tick } from "../../src/shared/ids";
import { recordReplay, runCommandStream, verifyReplay } from "../../src/sim/replay";
import { createWorld, findOwnedProducer, selectPlayerEntities } from "../../src/sim/world";
import type { CommandEnvelope } from "../../src/shared/commands";

describe("determinism replay harness", () => {
  it("runs the same command stream twice with identical hashes", () => {
    const setup = createWorld({ rawMap: maps["basin-ridge"]!, rules, seed: 22 });
    const unit = selectPlayerEntities(setup, playerId(0)).find(
      (id) => setup.components.mobile[id] !== undefined
    )!;
    const producer = findOwnedProducer(setup, playerId(0), "infantry")!;
    const commands: CommandEnvelope[] = [
      {
        playerId: playerId(0),
        executeTick: tick(3),
        sequence: commandSequence(1),
        command: {
          type: "move",
          entityIds: [unit],
          target: { x: 15, y: 12 },
          queue: false,
          attackMove: false
        }
      },
      {
        playerId: playerId(0),
        executeTick: tick(12),
        sequence: commandSequence(2),
        command: { type: "queueUnit", producerId: producer, unitId: "sunrunner" }
      }
    ];
    const first = runCommandStream(maps["basin-ridge"]!, rules, 22, 160, commands);
    const second = runCommandStream(maps["basin-ridge"]!, rules, 22, 160, commands);
    expect(second.tickHashes).toEqual(first.tickHashes);
  });

  it("records and verifies replay hashes", () => {
    const replay = recordReplay(maps["basin-ridge"]!, rules, 23, 80, []);
    const verification = verifyReplay(maps["basin-ridge"]!, rules, replay);
    expect(verification.ok).toBe(true);
  });
});
