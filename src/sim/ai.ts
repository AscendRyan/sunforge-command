import type { CommandEnvelope, GameCommand, TilePoint } from "../shared/commands";
import type { CommandSequence, EntityId, PlayerId } from "../shared/ids";
import { commandSequence, tick } from "../shared/ids";
import type { BuildingRule, UnitRule } from "../shared/rules";
import {
  canPlaceBuilding,
  findOwnedProducer,
  getEntityTile,
  selectPlayerEntities,
  worldTickNumber,
  type World
} from "./world";

export type AiDifficulty = "easy" | "normal" | "hard";

export type AiProfile = {
  readonly decisionIntervalTicks: number;
  readonly attackWaveSize: number;
  readonly maxQueuedUnits: number;
  readonly superweaponBias: boolean;
};

export const aiProfiles: Record<AiDifficulty, AiProfile> = {
  easy: {
    decisionIntervalTicks: 95,
    attackWaveSize: 5,
    maxQueuedUnits: 1,
    superweaponBias: false
  },
  normal: {
    decisionIntervalTicks: 65,
    attackWaveSize: 4,
    maxQueuedUnits: 2,
    superweaponBias: true
  },
  hard: {
    decisionIntervalTicks: 45,
    attackWaveSize: 3,
    maxQueuedUnits: 3,
    superweaponBias: true
  }
};

const numberId = (id: number): number => id;

const envelope = (
  playerId: PlayerId,
  executeTick: number,
  sequence: number,
  command: GameCommand
): CommandEnvelope => ({
  playerId,
  executeTick: tick(executeTick),
  sequence: commandSequence(sequence) as CommandSequence,
  command
});

const ownedBuildings = (world: World, player: PlayerId): BuildingRule[] => {
  const result: BuildingRule[] = [];
  for (const id of selectPlayerEntities(world, player)) {
    const building = world.components.building[numberId(id)];
    if (building !== undefined) {
      const rule = world.ruleIndex.buildings[building.buildingId];
      if (rule !== undefined) {
        result.push(rule);
      }
    }
  }
  return result;
};

const hasBuildingKind = (world: World, player: PlayerId, kind: BuildingRule["kind"]): boolean =>
  ownedBuildings(world, player).some((building) => building.kind === kind);

const countBuildingKind = (world: World, player: PlayerId, kind: BuildingRule["kind"]): number =>
  ownedBuildings(world, player).filter((building) => building.kind === kind).length;

const availableBuilding = (
  world: World,
  player: PlayerId,
  predicate: (rule: BuildingRule) => boolean
): BuildingRule | undefined => {
  const faction = world.players[numberId(player)]!.faction;
  const factionRule = world.rules.factions.find((candidate) => candidate.id === faction);
  if (factionRule === undefined) {
    return undefined;
  }
  return factionRule.buildings
    .map((id) => world.ruleIndex.buildings[id])
    .find((rule): rule is BuildingRule => rule !== undefined && predicate(rule));
};

const availableUnit = (
  world: World,
  player: PlayerId,
  predicate: (rule: UnitRule) => boolean
): UnitRule | undefined => {
  const faction = world.players[numberId(player)]!.faction;
  const factionRule = world.rules.factions.find((candidate) => candidate.id === faction);
  if (factionRule === undefined) {
    return undefined;
  }
  return factionRule.units
    .map((id) => world.ruleIndex.units[id])
    .find((rule): rule is UnitRule => rule !== undefined && predicate(rule));
};

const findPlacement = (world: World, player: PlayerId, buildingId: string): TilePoint | undefined => {
  for (const entity of selectPlayerEntities(world, player)) {
    const building = world.components.building[numberId(entity)];
    if (building === undefined) {
      continue;
    }
    for (let radius = 1; radius <= 7; radius += 1) {
      for (let y = building.topLeft.y - radius; y <= building.topLeft.y + building.height + radius; y += 1) {
        for (let x = building.topLeft.x - radius; x <= building.topLeft.x + building.width + radius; x += 1) {
          const point = { x, y };
          if (canPlaceBuilding(world, player, buildingId, point)) {
            return point;
          }
        }
      }
    }
  }
  return undefined;
};

const combatUnits = (world: World, player: PlayerId): EntityId[] =>
  selectPlayerEntities(world, player).filter((id) => {
    const unit = world.components.unit[numberId(id)];
    const harvester = world.components.harvester[numberId(id)];
    return unit !== undefined && harvester === undefined;
  });

const enemyTarget = (world: World, player: PlayerId): TilePoint => {
  const enemy = world.players.find((candidate) => candidate.id !== player)!;
  const enemyEntities = selectPlayerEntities(world, enemy.id);
  for (const entity of enemyEntities) {
    const building = world.components.building[numberId(entity)];
    if (building !== undefined) {
      return getEntityTile(world, entity);
    }
  }
  return world.map.starts[numberId(enemy.id)] ?? { x: 20, y: 15 };
};

export const planAiCommands = (
  world: World,
  player: PlayerId,
  difficulty: AiDifficulty,
  firstSequence: number,
  inputDelayTicks: number
): readonly CommandEnvelope[] => {
  const profile = aiProfiles[difficulty];
  if (worldTickNumber(world) % profile.decisionIntervalTicks !== 0 || world.players[numberId(player)]!.defeated) {
    return [];
  }

  const executeTick = worldTickNumber(world) + inputDelayTicks;
  const commands: CommandEnvelope[] = [];
  let sequence = firstSequence;
  const playerState = world.players[numberId(player)]!;

  if (playerState.readyBuildings.length > 0) {
    const ready = playerState.readyBuildings[0]!;
    const placement = findPlacement(world, player, ready);
    if (placement !== undefined) {
      commands.push(envelope(player, executeTick, sequence, { type: "placeBuilding", buildingId: ready, topLeft: placement }));
      sequence += 1;
    }
  }

  if (playerState.structureQueue.length === 0 && playerState.readyBuildings.length === 0) {
    const nextBuilding =
      playerState.lowPower || countBuildingKind(world, player, "power") < 2
        ? availableBuilding(world, player, (rule) => rule.kind === "power")
        : countBuildingKind(world, player, "refinery") < 2
          ? availableBuilding(world, player, (rule) => rule.kind === "refinery")
          : !hasBuildingKind(world, player, "producer")
            ? availableBuilding(world, player, (rule) => rule.kind === "producer")
            : profile.superweaponBias && !hasBuildingKind(world, player, "super")
              ? availableBuilding(world, player, (rule) => rule.kind === "super")
              : availableBuilding(world, player, (rule) => rule.kind === "defense");

    if (nextBuilding !== undefined && playerState.credits >= nextBuilding.cost) {
      commands.push(envelope(player, executeTick, sequence, { type: "queueBuilding", buildingId: nextBuilding.id }));
      sequence += 1;
    }
  }

  const infantryProducer = findOwnedProducer(world, player, "infantry");
  const vehicleProducer = findOwnedProducer(world, player, "vehicle");
  const infantry = availableUnit(world, player, (unit) => unit.producer === "infantry" && !unit.harvester);
  const vehicle = availableUnit(world, player, (unit) => unit.producer === "vehicle" && !unit.harvester);
  const harvester = availableUnit(world, player, (unit) => unit.harvester);

  if (infantryProducer !== undefined && infantry !== undefined) {
    const queueLength = world.components.producer[numberId(infantryProducer)]?.queue.length ?? 0;
    if (queueLength < profile.maxQueuedUnits && playerState.credits >= infantry.cost) {
      commands.push(envelope(player, executeTick, sequence, { type: "queueUnit", producerId: infantryProducer, unitId: infantry.id }));
      sequence += 1;
    }
  }

  if (vehicleProducer !== undefined) {
    const queueLength = world.components.producer[numberId(vehicleProducer)]?.queue.length ?? 0;
    const ownedHarvesters = selectPlayerEntities(world, player).filter(
      (id) => world.components.harvester[numberId(id)] !== undefined
    ).length;
    const desired = ownedHarvesters < 2 && harvester !== undefined ? harvester : vehicle;
    if (desired !== undefined && queueLength < profile.maxQueuedUnits && playerState.credits >= desired.cost) {
      commands.push(envelope(player, executeTick, sequence, { type: "queueUnit", producerId: vehicleProducer, unitId: desired.id }));
      sequence += 1;
    }
  }

  const wave = combatUnits(world, player);
  if (wave.length >= profile.attackWaveSize) {
    commands.push(
      envelope(player, executeTick, sequence, {
        type: "move",
        entityIds: wave,
        target: enemyTarget(world, player),
        queue: false,
        attackMove: true
      })
    );
  }

  return commands;
};
