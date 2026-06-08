import type { CommandEnvelope } from "../shared/commands";
import type { RawMap } from "../shared/map";
import type { Rules } from "../shared/rules";
import { createWorld, stepWorld, type World } from "./world";

export type Replay = {
  readonly version: 1;
  readonly rulesHash: string;
  readonly mapId: string;
  readonly seed: number;
  readonly commands: readonly CommandEnvelope[];
  readonly tickHashes: readonly string[];
};

export type ReplayResult = {
  readonly world: World;
  readonly tickHashes: readonly string[];
};

export const runCommandStream = (
  rawMap: RawMap,
  rules: Rules,
  seed: number,
  ticks: number,
  commands: readonly CommandEnvelope[]
): ReplayResult => {
  const world = createWorld({ rawMap, rules, seed });
  const tickHashes: string[] = [];
  for (let i = 0; i < ticks; i += 1) {
    const hash = stepWorld(world, commands);
    tickHashes.push(hash);
  }
  return { world, tickHashes };
};

export const recordReplay = (
  rawMap: RawMap,
  rules: Rules,
  seed: number,
  ticks: number,
  commands: readonly CommandEnvelope[]
): Replay => {
  const result = runCommandStream(rawMap, rules, seed, ticks, commands);
  return {
    version: 1,
    rulesHash: rules.version,
    mapId: rawMap.id,
    seed,
    commands,
    tickHashes: result.tickHashes
  };
};

export const verifyReplay = (
  rawMap: RawMap,
  rules: Rules,
  replay: Replay
): { readonly ok: boolean; readonly failedTick: number | undefined; readonly actual: readonly string[] } => {
  const result = runCommandStream(
    rawMap,
    rules,
    replay.seed,
    replay.tickHashes.length,
    replay.commands
  );
  for (let i = 0; i < replay.tickHashes.length; i += 1) {
    if (replay.tickHashes[i] !== result.tickHashes[i]) {
      return { ok: false, failedTick: i, actual: result.tickHashes };
    }
  }
  return { ok: true, failedTick: undefined, actual: result.tickHashes };
};
