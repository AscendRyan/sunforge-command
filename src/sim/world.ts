import type { CommandEnvelope, Stance, TilePoint } from "../shared/commands";
import { TILE_SIZE } from "../shared/constants";
import type { EntityId, PlayerId, Tick } from "../shared/ids";
import { entityId, playerId, tick } from "../shared/ids";
import type {
  BuildingRule,
  FactionId,
  ProducerKind,
  Rules,
  UnitRule,
  WeaponRule
} from "../shared/rules";
import type { RawMap } from "../shared/map";
import {
  fixedDistanceSquared,
  moveToward,
  pointTileCenter,
  subunitsToTile,
  tileCenterToSubunits,
  tileDistanceSquared
} from "./fixed";
import { hashToHex, mixHash, mixString, startHash } from "./hash";
import { indexToTile, isInsideMap, loadSimMap, tileIndex, type SimMap } from "./map";
import { findPath } from "./pathfinding";
import { createRng, type RngState } from "./prng";

export type FogState = 0 | 1 | 2;

export type OwnerComponent = {
  playerId: PlayerId;
};

export type TransformComponent = {
  x: number;
  y: number;
  facing: number;
};

export type HealthComponent = {
  hp: number;
  maxHp: number;
  armor: string;
};

export type UnitComponent = {
  unitId: string;
};

export type BuildingComponent = {
  buildingId: string;
  topLeft: TilePoint;
  width: number;
  height: number;
  completed: boolean;
  repairEnabled: boolean;
};

export type MobileComponent = {
  speedSubunits: number;
  path: TilePoint[];
  attackMove: boolean;
  stance: Stance;
  targetId: EntityId | undefined;
};

export type WeaponComponent = {
  weaponId: string;
  cooldownTicks: number;
  targetId: EntityId | undefined;
};

export type HarvesterState = "idle" | "toOre" | "harvesting" | "toRefinery" | "depositing";

export type HarvesterComponent = {
  capacity: number;
  cargo: number;
  state: HarvesterState;
  targetTile: TilePoint | undefined;
  targetRefinery: EntityId | undefined;
};

export type ProductionItem = {
  id: string;
  remainingTicks: number;
  totalTicks: number;
};

export type ProducerComponent = {
  kind: ProducerKind;
  queue: ProductionItem[];
  rally: TilePoint | undefined;
};

export type PowerComponent = {
  amount: number;
};

export type SuperweaponComponent = {
  superweaponId: string;
  chargeTicks: number;
};

export type ProjectileComponent = {
  weaponId: string;
  owner: PlayerId;
  x: number;
  y: number;
  targetId: EntityId | undefined;
  targetPoint: TilePoint;
};

export type Components = {
  owner: Array<OwnerComponent | undefined>;
  transform: Array<TransformComponent | undefined>;
  health: Array<HealthComponent | undefined>;
  unit: Array<UnitComponent | undefined>;
  building: Array<BuildingComponent | undefined>;
  mobile: Array<MobileComponent | undefined>;
  weapon: Array<WeaponComponent | undefined>;
  harvester: Array<HarvesterComponent | undefined>;
  producer: Array<ProducerComponent | undefined>;
  power: Array<PowerComponent | undefined>;
  superweapon: Array<SuperweaponComponent | undefined>;
  projectile: Array<ProjectileComponent | undefined>;
};

export type PlayerState = {
  id: PlayerId;
  faction: FactionId;
  credits: number;
  powerProduced: number;
  powerConsumed: number;
  lowPower: boolean;
  readyBuildings: string[];
  structureQueue: ProductionItem[];
  defeated: boolean;
};

export type SimEvent = {
  readonly playerId: PlayerId;
  readonly type:
    | "alert"
    | "constructionComplete"
    | "unitReady"
    | "lowPower"
    | "superweaponReady"
    | "baseUnderAttack"
    | "victory";
  readonly message: string;
};

export type RuleIndex = {
  readonly weapons: Record<string, WeaponRule>;
  readonly units: Record<string, UnitRule>;
  readonly buildings: Record<string, BuildingRule>;
};

export type World = {
  tick: Tick;
  rng: RngState;
  readonly rules: Rules;
  readonly ruleIndex: RuleIndex;
  readonly map: SimMap;
  ore: number[];
  tileOccupants: Array<EntityId | undefined>;
  fog: FogState[][];
  entities: EntityId[];
  nextEntityId: number;
  players: PlayerState[];
  components: Components;
  events: SimEvent[];
  currentHash: string;
};

export type CreateWorldOptions = {
  readonly seed: number;
  readonly rawMap: RawMap;
  readonly rules: Rules;
  readonly factions?: readonly [FactionId, FactionId];
};

const byId = <T extends { readonly id: string }>(items: readonly T[]): Record<string, T> => {
  const result: Record<string, T> = {};
  for (const item of items) {
    result[item.id] = item;
  }
  return result;
};

const makeComponents = (): Components => ({
  owner: [],
  transform: [],
  health: [],
  unit: [],
  building: [],
  mobile: [],
  weapon: [],
  harvester: [],
  producer: [],
  power: [],
  superweapon: [],
  projectile: []
});

const numberId = (id: number): number => id;

const sortedEntities = (world: World): EntityId[] =>
  [...world.entities].sort((a, b) => numberId(a) - numberId(b));

const pushEvent = (
  world: World,
  player: PlayerId,
  type: SimEvent["type"],
  message: string
): void => {
  world.events.push({ playerId: player, type, message });
};

const createEntity = (world: World): EntityId => {
  const id = entityId(world.nextEntityId);
  world.nextEntityId += 1;
  world.entities.push(id);
  return id;
};

const removeEntity = (world: World, id: EntityId): void => {
  const building = world.components.building[numberId(id)];
  if (building !== undefined) {
    releaseFootprint(world, id, building);
  }
  const numericId = numberId(id);
  world.components.owner[numericId] = undefined;
  world.components.transform[numericId] = undefined;
  world.components.health[numericId] = undefined;
  world.components.unit[numericId] = undefined;
  world.components.building[numericId] = undefined;
  world.components.mobile[numericId] = undefined;
  world.components.weapon[numericId] = undefined;
  world.components.harvester[numericId] = undefined;
  world.components.producer[numericId] = undefined;
  world.components.power[numericId] = undefined;
  world.components.superweapon[numericId] = undefined;
  world.components.projectile[numericId] = undefined;
  world.entities = world.entities.filter((entity) => entity !== id);
};

const occupyFootprint = (world: World, id: EntityId, building: BuildingComponent): void => {
  for (let y = 0; y < building.height; y += 1) {
    for (let x = 0; x < building.width; x += 1) {
      const point = { x: building.topLeft.x + x, y: building.topLeft.y + y };
      if (isInsideMap(world.map, point)) {
        world.tileOccupants[tileIndex(world.map, point)] = id;
      }
    }
  }
};

const releaseFootprint = (world: World, id: EntityId, building: BuildingComponent): void => {
  for (let y = 0; y < building.height; y += 1) {
    for (let x = 0; x < building.width; x += 1) {
      const point = { x: building.topLeft.x + x, y: building.topLeft.y + y };
      if (isInsideMap(world.map, point)) {
        const index = tileIndex(world.map, point);
        if (world.tileOccupants[index] === id) {
          world.tileOccupants[index] = undefined;
        }
      }
    }
  }
};

const getPlayer = (world: World, id: PlayerId): PlayerState => world.players[numberId(id)];

export const getEntityTile = (world: World, id: EntityId): TilePoint => {
  const transform = world.components.transform[numberId(id)];
  if (transform === undefined) {
    return { x: 0, y: 0 };
  }
  return {
    x: subunitsToTile(transform.x),
    y: subunitsToTile(transform.y)
  };
};

const getBuildingCenter = (building: BuildingComponent): TilePoint => ({
  x: building.topLeft.x + Math.trunc(building.width / 2),
  y: building.topLeft.y + Math.trunc(building.height / 2)
});

const buildingRuleForFaction = (
  world: World,
  faction: FactionId,
  kind: BuildingRule["kind"]
): BuildingRule => {
  const factionRule = world.rules.factions.find((candidate) => candidate.id === faction)!;
  const buildingId = factionRule.buildings.find(
    (id) => world.ruleIndex.buildings[id]?.kind === kind
  )!;
  return world.ruleIndex.buildings[buildingId]!;
};

const firstUnitForFaction = (
  world: World,
  faction: FactionId,
  predicate: (rule: UnitRule) => boolean
): UnitRule => {
  const factionRule = world.rules.factions.find((candidate) => candidate.id === faction)!;
  const unitId = factionRule.units.find((id) => predicate(world.ruleIndex.units[id]!))!;
  return world.ruleIndex.units[unitId]!;
};

export const spawnBuilding = (
  world: World,
  owner: PlayerId,
  buildingId: string,
  topLeft: TilePoint,
  completed: boolean
): EntityId => {
  const rule = world.ruleIndex.buildings[buildingId]!;
  const id = createEntity(world);
  const numericId = numberId(id);
  const centerX = tileCenterToSubunits(topLeft.x) + Math.trunc(((rule.width - 1) * TILE_SIZE) / 2);
  const centerY = tileCenterToSubunits(topLeft.y) + Math.trunc(((rule.height - 1) * TILE_SIZE) / 2);

  world.components.owner[numericId] = { playerId: owner };
  world.components.transform[numericId] = { x: centerX, y: centerY, facing: 0 };
  world.components.health[numericId] = { hp: rule.hp, maxHp: rule.hp, armor: rule.armor };
  world.components.building[numericId] = {
    buildingId,
    topLeft,
    width: rule.width,
    height: rule.height,
    completed,
    repairEnabled: false
  };
  world.components.power[numericId] = { amount: rule.power };
  if (rule.producer !== undefined) {
    world.components.producer[numericId] = {
      kind: rule.producer,
      queue: [],
      rally: { x: topLeft.x + rule.width + 1, y: topLeft.y + rule.height }
    };
  }
  if (rule.weaponId !== undefined) {
    world.components.weapon[numericId] = {
      weaponId: rule.weaponId,
      cooldownTicks: 0,
      targetId: undefined
    };
  }
  if (rule.superweaponId !== undefined) {
    world.components.superweapon[numericId] = {
      superweaponId: rule.superweaponId,
      chargeTicks: 0
    };
  }
  occupyFootprint(world, id, world.components.building[numericId]!);
  return id;
};

export const spawnUnit = (
  world: World,
  owner: PlayerId,
  unitId: string,
  tilePoint: TilePoint
): EntityId => {
  const rule = world.ruleIndex.units[unitId]!;
  const id = createEntity(world);
  const numericId = numberId(id);
  const position = pointTileCenter(tilePoint);
  world.components.owner[numericId] = { playerId: owner };
  world.components.transform[numericId] = { x: position.x, y: position.y, facing: 0 };
  world.components.health[numericId] = { hp: rule.hp, maxHp: rule.hp, armor: rule.armor };
  world.components.unit[numericId] = { unitId };
  world.components.mobile[numericId] = {
    speedSubunits: rule.speedSubunits,
    path: [],
    attackMove: false,
    stance: "guard",
    targetId: undefined
  };
  world.components.weapon[numericId] = {
    weaponId: rule.weaponId,
    cooldownTicks: 0,
    targetId: undefined
  };
  if (rule.harvester) {
    world.components.harvester[numericId] = {
      capacity: rule.cargoCapacity,
      cargo: 0,
      state: "idle",
      targetTile: undefined,
      targetRefinery: undefined
    };
  }
  return id;
};

const spawnStartingBase = (world: World, owner: PlayerId, faction: FactionId, start: TilePoint): void => {
  const yard = buildingRuleForFaction(world, faction, "yard");
  const refinery = buildingRuleForFaction(world, faction, "refinery");
  const power = buildingRuleForFaction(world, faction, "power");
  const infantry = buildingRuleForFaction(world, faction, "producer");
  const vehicle = world.rules.buildings.find(
    (candidate) => candidate.faction === faction && candidate.producer === "vehicle"
  )!;
  const defense = buildingRuleForFaction(world, faction, "defense");
  const harvester = firstUnitForFaction(world, faction, (rule) => rule.harvester);
  const infantryUnit = firstUnitForFaction(world, faction, (rule) => !rule.harvester && rule.producer === "infantry");
  const vehicleUnit = firstUnitForFaction(world, faction, (rule) => !rule.harvester && rule.producer === "vehicle");

  const leftSide = start.x < Math.trunc(world.map.width / 2);
  const direction = leftSide ? 1 : -1;

  spawnBuilding(world, owner, yard.id, start, true);
  spawnBuilding(world, owner, refinery.id, { x: start.x - direction * 2, y: start.y - 4 }, true);
  spawnBuilding(world, owner, power.id, { x: start.x + direction * 4, y: start.y }, true);
  spawnBuilding(world, owner, power.id, { x: start.x + direction * 4, y: start.y + 2 }, true);
  spawnBuilding(world, owner, infantry.id, { x: start.x, y: start.y + 4 }, true);
  spawnBuilding(world, owner, vehicle.id, { x: start.x + direction * 4, y: start.y + 4 }, true);
  spawnBuilding(world, owner, defense.id, { x: start.x + direction * 1, y: start.y - 3 }, true);
  spawnUnit(world, owner, harvester.id, { x: start.x - direction * 1, y: start.y - 2 });
  spawnUnit(world, owner, infantryUnit.id, { x: start.x + direction * 3, y: start.y + 3 });
  spawnUnit(world, owner, infantryUnit.id, { x: start.x + direction * 3, y: start.y + 4 });
  spawnUnit(world, owner, vehicleUnit.id, { x: start.x + direction * 5, y: start.y + 5 });
};

export const createWorld = (options: CreateWorldOptions): World => {
  const map = loadSimMap(options.rawMap);
  const factions: readonly [FactionId, FactionId] = options.factions ?? ["helioforge", "mirelight"];
  const world: World = {
    tick: tick(0),
    rng: createRng(options.seed),
    rules: options.rules,
    ruleIndex: {
      weapons: byId(options.rules.weapons),
      units: byId(options.rules.units),
      buildings: byId(options.rules.buildings)
    },
    map,
    ore: [...map.initialOre],
    tileOccupants: Array<EntityId | undefined>(map.width * map.height).fill(undefined),
    fog: Array.from({ length: 2 }, () => Array<FogState>(map.width * map.height).fill(0)),
    entities: [],
    nextEntityId: 1,
    players: [
      {
        id: playerId(0),
        faction: factions[0],
        credits: 4500,
        powerProduced: 0,
        powerConsumed: 0,
        lowPower: false,
        readyBuildings: [],
        structureQueue: [],
        defeated: false
      },
      {
        id: playerId(1),
        faction: factions[1],
        credits: 4500,
        powerProduced: 0,
        powerConsumed: 0,
        lowPower: false,
        readyBuildings: [],
        structureQueue: [],
        defeated: false
      }
    ],
    components: makeComponents(),
    events: [],
    currentHash: ""
  };

  spawnStartingBase(world, playerId(0), factions[0], map.starts[0]!);
  spawnStartingBase(world, playerId(1), factions[1], map.starts[1]!);
  refreshPower(world);
  recomputeFog(world);
  world.currentHash = computeWorldHash(world);
  return world;
};

const isOwnedBy = (world: World, id: EntityId, player: PlayerId): boolean =>
  world.components.owner[numberId(id)]?.playerId === player;

const hasPrerequisites = (world: World, player: PlayerState, prerequisites: readonly string[]): boolean => {
  for (const prerequisite of prerequisites) {
    let found = false;
    for (const id of sortedEntities(world)) {
      const owner = world.components.owner[numberId(id)];
      const building = world.components.building[numberId(id)];
      if (
        owner?.playerId === player.id &&
        building !== undefined &&
        building.completed &&
        building.buildingId === prerequisite
      ) {
        found = true;
        break;
      }
    }
    if (!found) {
      return false;
    }
  }
  return true;
};

const factionAllowsBuilding = (world: World, player: PlayerState, buildingId: string): boolean => {
  const faction = world.rules.factions.find((candidate) => candidate.id === player.faction);
  return faction?.buildings.includes(buildingId) ?? false;
};

const factionAllowsUnit = (world: World, player: PlayerState, unitId: string): boolean => {
  const faction = world.rules.factions.find((candidate) => candidate.id === player.faction);
  return faction?.units.includes(unitId) ?? false;
};

export const canPlaceBuilding = (
  world: World,
  playerIdValue: PlayerId,
  buildingId: string,
  topLeft: TilePoint
): boolean => {
  const rule = world.ruleIndex.buildings[buildingId];
  if (rule === undefined) {
    return false;
  }

  for (let y = 0; y < rule.height; y += 1) {
    for (let x = 0; x < rule.width; x += 1) {
      const point = { x: topLeft.x + x, y: topLeft.y + y };
      if (!isInsideMap(world.map, point)) {
        return false;
      }
      const index = tileIndex(world.map, point);
      if (!world.map.buildable[index] || world.tileOccupants[index] !== undefined) {
        return false;
      }
    }
  }

  for (const id of sortedEntities(world)) {
    const owner = world.components.owner[numberId(id)];
    const building = world.components.building[numberId(id)];
    if (owner?.playerId !== playerIdValue || building === undefined || !building.completed) {
      continue;
    }
    for (let y = -1; y <= building.height; y += 1) {
      for (let x = -1; x <= building.width; x += 1) {
        const adjacent = { x: building.topLeft.x + x, y: building.topLeft.y + y };
        if (
          topLeft.x <= adjacent.x &&
          adjacent.x < topLeft.x + rule.width &&
          topLeft.y <= adjacent.y &&
          adjacent.y < topLeft.y + rule.height
        ) {
          return true;
        }
      }
    }
  }
  return false;
};

const setMovePath = (
  world: World,
  entity: EntityId,
  target: TilePoint,
  queue: boolean,
  attackMove: boolean
): void => {
  const mobile = world.components.mobile[numberId(entity)];
  if (mobile === undefined || !isInsideMap(world.map, target)) {
    return;
  }
  const start = getEntityTile(world, entity);
  const path = findPath(world.map, start, target, {
    occupantAt: (tilePoint) => world.tileOccupants[tileIndex(world.map, tilePoint)]
  });
  if (!queue) {
    mobile.path = path;
  } else {
    mobile.path.push(...path);
  }
  mobile.attackMove = attackMove;
  mobile.targetId = undefined;
  const weapon = world.components.weapon[numberId(entity)];
  if (weapon !== undefined && !queue) {
    weapon.targetId = undefined;
  }
};

const applyCommand = (world: World, envelope: CommandEnvelope): void => {
  const player = getPlayer(world, envelope.playerId);
  if (player.defeated) {
    return;
  }
  const command = envelope.command;
  if (command.type === "move") {
    for (const entity of command.entityIds) {
      if (isOwnedBy(world, entity, envelope.playerId)) {
        setMovePath(world, entity, command.target, command.queue, command.attackMove);
      }
    }
    return;
  }
  if (command.type === "attack") {
    if (world.components.owner[numberId(command.targetId)]?.playerId === envelope.playerId) {
      return;
    }
    for (const entity of command.entityIds) {
      if (!isOwnedBy(world, entity, envelope.playerId)) {
        continue;
      }
      const mobile = world.components.mobile[numberId(entity)];
      const weapon = world.components.weapon[numberId(entity)];
      if (weapon !== undefined) {
        weapon.targetId = command.targetId;
      }
      if (mobile !== undefined) {
        mobile.targetId = command.targetId;
        mobile.attackMove = false;
      }
    }
    return;
  }
  if (command.type === "stop") {
    for (const entity of command.entityIds) {
      if (isOwnedBy(world, entity, envelope.playerId)) {
        const mobile = world.components.mobile[numberId(entity)];
        const weapon = world.components.weapon[numberId(entity)];
        if (mobile !== undefined) {
          mobile.path = [];
          mobile.targetId = undefined;
          mobile.attackMove = false;
        }
        if (weapon !== undefined) {
          weapon.targetId = undefined;
        }
      }
    }
    return;
  }
  if (command.type === "stance") {
    for (const entity of command.entityIds) {
      if (isOwnedBy(world, entity, envelope.playerId)) {
        const mobile = world.components.mobile[numberId(entity)];
        if (mobile !== undefined) {
          mobile.stance = command.stance;
        }
      }
    }
    return;
  }
  if (command.type === "queueBuilding") {
    const rule = world.ruleIndex.buildings[command.buildingId];
    if (
      rule !== undefined &&
      factionAllowsBuilding(world, player, command.buildingId) &&
      hasPrerequisites(world, player, rule.prerequisites) &&
      player.credits >= rule.cost
    ) {
      player.credits -= rule.cost;
      player.structureQueue.push({
        id: command.buildingId,
        remainingTicks: rule.buildTicks,
        totalTicks: rule.buildTicks
      });
    }
    return;
  }
  if (command.type === "placeBuilding") {
    const readyIndex = player.readyBuildings.indexOf(command.buildingId);
    if (readyIndex >= 0 && canPlaceBuilding(world, envelope.playerId, command.buildingId, command.topLeft)) {
      player.readyBuildings.splice(readyIndex, 1);
      spawnBuilding(world, envelope.playerId, command.buildingId, command.topLeft, true);
      refreshPower(world);
    }
    return;
  }
  if (command.type === "queueUnit") {
    if (!isOwnedBy(world, command.producerId, envelope.playerId)) {
      return;
    }
    const producer = world.components.producer[numberId(command.producerId)];
    const unit = world.ruleIndex.units[command.unitId];
    if (
      producer !== undefined &&
      unit !== undefined &&
      producer.kind === unit.producer &&
      factionAllowsUnit(world, player, command.unitId) &&
      hasPrerequisites(world, player, unit.prerequisites) &&
      player.credits >= unit.cost
    ) {
      player.credits -= unit.cost;
      producer.queue.push({
        id: command.unitId,
        remainingTicks: unit.buildTicks,
        totalTicks: unit.buildTicks
      });
    }
    return;
  }
  if (command.type === "setRally") {
    if (isOwnedBy(world, command.producerId, envelope.playerId)) {
      const producer = world.components.producer[numberId(command.producerId)];
      if (producer !== undefined && isInsideMap(world.map, command.target)) {
        producer.rally = command.target;
      }
    }
    return;
  }
  if (command.type === "sell") {
    if (isOwnedBy(world, command.entityId, envelope.playerId)) {
      const building = world.components.building[numberId(command.entityId)];
      if (building !== undefined) {
        const rule = world.ruleIndex.buildings[building.buildingId]!;
        player.credits += Math.trunc(rule.cost / 2);
        removeEntity(world, command.entityId);
        refreshPower(world);
      }
    }
    return;
  }
  if (command.type === "repair") {
    if (isOwnedBy(world, command.entityId, envelope.playerId)) {
      const building = world.components.building[numberId(command.entityId)];
      if (building !== undefined) {
        building.repairEnabled = command.enabled;
      }
    }
    return;
  }
  if (command.type === "fireSuperweapon") {
    fireSuperweapon(world, envelope.playerId, command.entityId, command.target);
  }
};

const applyCommands = (world: World, commands: readonly CommandEnvelope[]): void => {
  const ordered = [...commands]
    .filter((command) => command.executeTick === world.tick)
    .sort((a, b) => {
      if (numberId(a.playerId) !== numberId(b.playerId)) {
        return numberId(a.playerId) - numberId(b.playerId);
      }
      return numberId(a.sequence) - numberId(b.sequence);
    });
  for (const envelope of ordered) {
    applyCommand(world, envelope);
  }
};

const refreshPower = (world: World): void => {
  for (const player of world.players) {
    player.powerProduced = 0;
    player.powerConsumed = 0;
  }
  for (const id of sortedEntities(world)) {
    const owner = world.components.owner[numberId(id)];
    const building = world.components.building[numberId(id)];
    const power = world.components.power[numberId(id)];
    if (owner === undefined || building === undefined || power === undefined || !building.completed) {
      continue;
    }
    const player = getPlayer(world, owner.playerId);
    if (power.amount >= 0) {
      player.powerProduced += power.amount;
    } else {
      player.powerConsumed += -power.amount;
    }
  }
  for (const player of world.players) {
    const wasLow = player.lowPower;
    player.lowPower = player.powerConsumed > player.powerProduced;
    if (!wasLow && player.lowPower) {
      pushEvent(world, player.id, "lowPower", "Low power");
    }
  }
};

const productionCanProgress = (world: World, player: PlayerState): boolean =>
  !player.lowPower || numberId(world.tick) % 2 === 0;

const runStructureProduction = (world: World): void => {
  for (const player of world.players) {
    const item = player.structureQueue[0];
    if (item === undefined || !productionCanProgress(world, player)) {
      continue;
    }
    item.remainingTicks -= 1;
    if (item.remainingTicks <= 0) {
      player.structureQueue.shift();
      player.readyBuildings.push(item.id);
      const name = world.ruleIndex.buildings[item.id]?.name ?? item.id;
      pushEvent(world, player.id, "constructionComplete", `${name} ready`);
    }
  }
};

const exitTilesFor = (building: BuildingComponent): TilePoint[] => {
  const result: TilePoint[] = [];
  for (let x = 0; x < building.width; x += 1) {
    result.push({ x: building.topLeft.x + x, y: building.topLeft.y - 1 });
  }
  for (let y = 0; y < building.height; y += 1) {
    result.push({ x: building.topLeft.x + building.width, y: building.topLeft.y + y });
  }
  for (let x = 0; x < building.width; x += 1) {
    result.push({ x: building.topLeft.x + x, y: building.topLeft.y + building.height });
  }
  for (let y = 0; y < building.height; y += 1) {
    result.push({ x: building.topLeft.x - 1, y: building.topLeft.y + y });
  }
  return result;
};

const findSpawnTile = (world: World, building: BuildingComponent): TilePoint | undefined => {
  for (const tilePoint of exitTilesFor(building)) {
    if (!isInsideMap(world.map, tilePoint)) {
      continue;
    }
    const index = tileIndex(world.map, tilePoint);
    if (world.map.passable[index] && world.tileOccupants[index] === undefined) {
      return tilePoint;
    }
  }
  return undefined;
};

const runUnitProduction = (world: World): void => {
  for (const id of sortedEntities(world)) {
    const owner = world.components.owner[numberId(id)];
    const building = world.components.building[numberId(id)];
    const producer = world.components.producer[numberId(id)];
    if (owner === undefined || building === undefined || producer === undefined || !building.completed) {
      continue;
    }
    const player = getPlayer(world, owner.playerId);
    const item = producer.queue[0];
    if (item === undefined || !productionCanProgress(world, player)) {
      continue;
    }
    item.remainingTicks -= 1;
    if (item.remainingTicks > 0) {
      continue;
    }
    const spawnTile = findSpawnTile(world, building);
    if (spawnTile === undefined) {
      item.remainingTicks = 0;
      continue;
    }
    producer.queue.shift();
    const unit = spawnUnit(world, owner.playerId, item.id, spawnTile);
    if (producer.rally !== undefined) {
      setMovePath(world, unit, producer.rally, false, false);
    }
    const name = world.ruleIndex.units[item.id]?.name ?? item.id;
    pushEvent(world, owner.playerId, "unitReady", `${name} ready`);
  }
};

const findNearestOre = (world: World, from: TilePoint): TilePoint | undefined => {
  let best: TilePoint | undefined;
  let bestDistance = 1_000_000;
  for (let index = 0; index < world.ore.length; index += 1) {
    if (world.ore[index] <= 0) {
      continue;
    }
    const tilePoint = indexToTile(world.map, index);
    const distance = tileDistanceSquared(from, tilePoint);
    if (
      distance < bestDistance ||
      (distance === bestDistance &&
        best !== undefined &&
        (tilePoint.y < best.y || (tilePoint.y === best.y && tilePoint.x < best.x)))
    ) {
      best = tilePoint;
      bestDistance = distance;
    }
  }
  return best;
};

const findNearestRefinery = (
  world: World,
  owner: PlayerId,
  from: TilePoint
): EntityId | undefined => {
  let best: EntityId | undefined;
  let bestDistance = 1_000_000;
  for (const id of sortedEntities(world)) {
    const ownerComponent = world.components.owner[numberId(id)];
    const building = world.components.building[numberId(id)];
    if (ownerComponent?.playerId !== owner || building === undefined || !building.completed) {
      continue;
    }
    const rule = world.ruleIndex.buildings[building.buildingId];
    if (rule?.kind !== "refinery") {
      continue;
    }
    const center = getBuildingCenter(building);
    const distance = tileDistanceSquared(from, center);
    if (distance < bestDistance) {
      best = id;
      bestDistance = distance;
    }
  }
  return best;
};

const isAdjacentToBuilding = (tilePoint: TilePoint, building: BuildingComponent): boolean =>
  tilePoint.x >= building.topLeft.x - 1 &&
  tilePoint.x <= building.topLeft.x + building.width &&
  tilePoint.y >= building.topLeft.y - 1 &&
  tilePoint.y <= building.topLeft.y + building.height;

const runHarvesters = (world: World): void => {
  if (numberId(world.tick) % 100 === 0) {
    for (let i = 0; i < world.ore.length; i += 1) {
      const initial = world.map.initialOre[i]!;
      if (initial > 0 && world.ore[i]! < initial) {
        world.ore[i] = Math.min(initial, world.ore[i]! + 5);
      }
    }
  }

  for (const id of sortedEntities(world)) {
    const owner = world.components.owner[numberId(id)];
    const harvester = world.components.harvester[numberId(id)];
    const mobile = world.components.mobile[numberId(id)];
    if (owner === undefined || harvester === undefined || mobile === undefined) {
      continue;
    }
    const currentTile = getEntityTile(world, id);
    if (
      harvester.cargo >= harvester.capacity &&
      harvester.state !== "toRefinery" &&
      harvester.state !== "depositing"
    ) {
      const refinery = harvester.targetRefinery ?? findNearestRefinery(world, owner.playerId, currentTile);
      if (refinery !== undefined) {
        harvester.state = "toRefinery";
        harvester.targetRefinery = refinery;
        const building = world.components.building[numberId(refinery)]!;
        if (!isAdjacentToBuilding(currentTile, building) && mobile.path.length === 0) {
          setMovePath(world, id, getBuildingCenter(building), false, false);
        }
      }
      continue;
    }

    if (harvester.state === "idle") {
      const ore = findNearestOre(world, currentTile);
      if (ore !== undefined) {
        harvester.targetTile = ore;
        harvester.state = "toOre";
        setMovePath(world, id, ore, false, false);
      }
      continue;
    }

    if (harvester.state === "toOre") {
      if (harvester.targetTile === undefined || world.ore[tileIndex(world.map, harvester.targetTile)] <= 0) {
        harvester.state = "idle";
        harvester.targetTile = undefined;
        continue;
      }
      if (currentTile.x === harvester.targetTile.x && currentTile.y === harvester.targetTile.y) {
        harvester.state = "harvesting";
      } else if (mobile.path.length === 0) {
        setMovePath(world, id, harvester.targetTile, false, false);
      }
      continue;
    }

    if (harvester.state === "harvesting") {
      const target = harvester.targetTile;
      if (target === undefined) {
        harvester.state = "idle";
        continue;
      }
      const oreIndex = tileIndex(world.map, target);
      if (world.ore[oreIndex] <= 0) {
        harvester.state = "idle";
        continue;
      }
      if (numberId(world.tick) % 8 === 0) {
        const mined = Math.min(35, world.ore[oreIndex]!, harvester.capacity - harvester.cargo);
        world.ore[oreIndex] -= mined;
        harvester.cargo += mined;
      }
      continue;
    }

    if (harvester.state === "toRefinery") {
      const refinery = harvester.targetRefinery;
      const building = refinery === undefined ? undefined : world.components.building[numberId(refinery)];
      if (building === undefined) {
        harvester.targetRefinery = undefined;
        harvester.state = "idle";
        continue;
      }
      if (isAdjacentToBuilding(currentTile, building)) {
        harvester.state = "depositing";
      } else if (mobile.path.length === 0) {
        setMovePath(world, id, getBuildingCenter(building), false, false);
      }
      continue;
    }

    if (harvester.state === "depositing") {
      if (numberId(world.tick) % 10 === 0) {
        const player = getPlayer(world, owner.playerId);
        player.credits += harvester.cargo;
        harvester.cargo = 0;
        harvester.state = "idle";
        harvester.targetRefinery = undefined;
      }
    }
  }
};

const runMovement = (world: World): void => {
  for (const id of sortedEntities(world)) {
    const mobile = world.components.mobile[numberId(id)];
    const transform = world.components.transform[numberId(id)];
    if (mobile === undefined || transform === undefined || mobile.path.length === 0) {
      continue;
    }
    const nextTile = mobile.path[0]!;
    const target = pointTileCenter(nextTile);
    const moved = moveToward(transform, target, mobile.speedSubunits);
    transform.x = moved.x;
    transform.y = moved.y;
    if (transform.x === target.x && transform.y === target.y) {
      mobile.path.shift();
    }
  }
  resolveUnitPushing(world);
};

const resolveUnitPushing = (world: World): void => {
  const mobileEntities = sortedEntities(world).filter(
    (id) => world.components.mobile[numberId(id)] !== undefined
  );
  for (let i = 0; i < mobileEntities.length; i += 1) {
    for (let j = i + 1; j < mobileEntities.length; j += 1) {
      const a = mobileEntities[i]!;
      const b = mobileEntities[j]!;
      const ta = world.components.transform[numberId(a)];
      const tb = world.components.transform[numberId(b)];
      if (ta === undefined || tb === undefined) {
        continue;
      }
      const dx = Math.abs(ta.x - tb.x);
      const dy = Math.abs(ta.y - tb.y);
      if (dx < 70 && dy < 70) {
        const direction = numberId(a) < numberId(b) ? -1 : 1;
        ta.x += direction * 3;
        tb.x -= direction * 3;
        ta.y += direction * 2;
        tb.y -= direction * 2;
      }
    }
  }
};

const canSeeEntity = (world: World, player: PlayerId, entity: EntityId): boolean => {
  if (isOwnedBy(world, entity, player)) {
    return true;
  }
  const tilePoint = getEntityTile(world, entity);
  if (!isInsideMap(world.map, tilePoint)) {
    return false;
  }
  return world.fog[numberId(player)]![tileIndex(world.map, tilePoint)] === 2;
};

const getSightTiles = (world: World, id: EntityId): number => {
  const unit = world.components.unit[numberId(id)];
  if (unit !== undefined) {
    return world.ruleIndex.units[unit.unitId]?.sightTiles ?? 3;
  }
  const building = world.components.building[numberId(id)];
  if (building !== undefined) {
    return world.ruleIndex.buildings[building.buildingId]?.sightTiles ?? 3;
  }
  return 0;
};

const recomputeFog = (world: World): void => {
  for (const player of world.players) {
    const fog = world.fog[numberId(player.id)]!;
    for (let i = 0; i < fog.length; i += 1) {
      if (fog[i] === 2) {
        fog[i] = 1;
      }
    }
  }

  for (const id of sortedEntities(world)) {
    const owner = world.components.owner[numberId(id)];
    const transform = world.components.transform[numberId(id)];
    if (owner === undefined || transform === undefined) {
      continue;
    }
    const sight = getSightTiles(world, id);
    const center = getEntityTile(world, id);
    const fog = world.fog[numberId(owner.playerId)]!;
    for (let y = center.y - sight; y <= center.y + sight; y += 1) {
      for (let x = center.x - sight; x <= center.x + sight; x += 1) {
        const point = { x, y };
        if (!isInsideMap(world.map, point)) {
          continue;
        }
        if (tileDistanceSquared(center, point) <= sight * sight) {
          fog[tileIndex(world.map, point)] = 2;
        }
      }
    }
  }
};

const weaponRangeSquared = (weapon: WeaponRule): number => {
  const range = weapon.rangeTiles * TILE_SIZE;
  return range * range;
};

const isEnemy = (world: World, a: EntityId, b: EntityId): boolean => {
  const ownerA = world.components.owner[numberId(a)];
  const ownerB = world.components.owner[numberId(b)];
  return ownerA !== undefined && ownerB !== undefined && ownerA.playerId !== ownerB.playerId;
};

const targetable = (world: World, player: PlayerId, entity: EntityId): boolean =>
  world.components.health[numberId(entity)] !== undefined && canSeeEntity(world, player, entity);

const acquireTarget = (world: World, shooter: EntityId, weaponRule: WeaponRule): EntityId | undefined => {
  const owner = world.components.owner[numberId(shooter)];
  const transform = world.components.transform[numberId(shooter)];
  if (owner === undefined || transform === undefined) {
    return undefined;
  }
  let best: EntityId | undefined;
  let bestDistance = weaponRangeSquared(weaponRule) + 1;
  for (const candidate of sortedEntities(world)) {
    if (!isEnemy(world, shooter, candidate) || !targetable(world, owner.playerId, candidate)) {
      continue;
    }
    const targetTransform = world.components.transform[numberId(candidate)];
    if (targetTransform === undefined) {
      continue;
    }
    const distance = fixedDistanceSquared(transform, targetTransform);
    if (distance <= weaponRangeSquared(weaponRule) && distance < bestDistance) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return best;
};

const applyDamage = (
  world: World,
  attacker: PlayerId,
  target: EntityId,
  weapon: WeaponRule,
  baseDamage: number
): void => {
  const health = world.components.health[numberId(target)];
  if (health === undefined) {
    return;
  }
  const armor = health.armor;
  const matrix = world.rules.armorMatrix;
  const multiplier =
    armor === "infantry" ||
    armor === "lightVehicle" ||
    armor === "heavyVehicle" ||
    armor === "structureLight" ||
    armor === "structureHeavy" ||
    armor === "resource"
      ? matrix[armor][weapon.warhead]
      : 100;
  const damage = Math.trunc((baseDamage * multiplier) / 100);
  health.hp -= damage;
  const owner = world.components.owner[numberId(target)];
  if (owner !== undefined && owner.playerId !== attacker) {
    pushEvent(world, owner.playerId, "baseUnderAttack", "Base under attack");
  }
};

const damageArea = (
  world: World,
  attacker: PlayerId,
  center: TilePoint,
  weapon: WeaponRule,
  baseDamage: number,
  friendlyFire: boolean
): void => {
  const radius = weapon.areaTiles;
  for (const target of sortedEntities(world)) {
    const owner = world.components.owner[numberId(target)];
    const health = world.components.health[numberId(target)];
    if (owner === undefined || health === undefined) {
      continue;
    }
    if (!friendlyFire && owner.playerId === attacker) {
      continue;
    }
    if (tileDistanceSquared(center, getEntityTile(world, target)) <= radius * radius) {
      applyDamage(world, attacker, target, weapon, baseDamage);
    }
  }
};

const fireWeapon = (world: World, shooter: EntityId, target: EntityId, weaponRule: WeaponRule): void => {
  const owner = world.components.owner[numberId(shooter)];
  const transform = world.components.transform[numberId(shooter)];
  const targetTransform = world.components.transform[numberId(target)];
  if (owner === undefined || transform === undefined || targetTransform === undefined) {
    return;
  }
  if (weaponRule.projectileKind === "instant") {
    if (weaponRule.areaTiles > 0) {
      damageArea(world, owner.playerId, getEntityTile(world, target), weaponRule, weaponRule.damage, false);
    } else {
      applyDamage(world, owner.playerId, target, weaponRule, weaponRule.damage);
    }
    return;
  }

  const projectile = createEntity(world);
  const numericId = numberId(projectile);
  world.components.transform[numericId] = { x: transform.x, y: transform.y, facing: 0 };
  world.components.projectile[numericId] = {
    weaponId: weaponRule.id,
    owner: owner.playerId,
    x: transform.x,
    y: transform.y,
    targetId: target,
    targetPoint: getEntityTile(world, target)
  };
};

const runWeapons = (world: World): void => {
  for (const id of sortedEntities(world)) {
    const weapon = world.components.weapon[numberId(id)];
    const owner = world.components.owner[numberId(id)];
    const transform = world.components.transform[numberId(id)];
    if (weapon === undefined || owner === undefined || transform === undefined) {
      continue;
    }
    const mobile = world.components.mobile[numberId(id)];
    const rule = world.ruleIndex.weapons[weapon.weaponId]!;
    if (weapon.cooldownTicks > 0) {
      weapon.cooldownTicks -= 1;
    }
    if (
      weapon.targetId !== undefined &&
      (!isEnemy(world, id, weapon.targetId) ||
        !targetable(world, owner.playerId, weapon.targetId) ||
        world.components.transform[numberId(weapon.targetId)] === undefined)
    ) {
      weapon.targetId = undefined;
    }
    if (weapon.targetId === undefined && (mobile === undefined || mobile.stance !== "hold")) {
      weapon.targetId = acquireTarget(world, id, rule);
    }
    const target = weapon.targetId;
    if (target === undefined || weapon.cooldownTicks > 0) {
      continue;
    }
    const targetTransform = world.components.transform[numberId(target)];
    if (targetTransform === undefined) {
      continue;
    }
    const distance = fixedDistanceSquared(transform, targetTransform);
    if (distance > weaponRangeSquared(rule)) {
      if (mobile !== undefined && mobile.path.length === 0) {
        setMovePath(world, id, getEntityTile(world, target), false, false);
      }
      continue;
    }
    fireWeapon(world, id, target, rule);
    weapon.cooldownTicks = rule.cooldownTicks;
  }
};

const runProjectiles = (world: World): void => {
  for (const id of sortedEntities(world)) {
    const projectile = world.components.projectile[numberId(id)];
    const transform = world.components.transform[numberId(id)];
    if (projectile === undefined || transform === undefined) {
      continue;
    }
    const weapon = world.ruleIndex.weapons[projectile.weaponId]!;
    const targetTransform =
      projectile.targetId === undefined
        ? undefined
        : world.components.transform[numberId(projectile.targetId)];
    const targetPoint =
      targetTransform === undefined
        ? pointTileCenter(projectile.targetPoint)
        : { x: targetTransform.x, y: targetTransform.y };
    const moved = moveToward(transform, targetPoint, weapon.projectileSpeedSubunits);
    transform.x = moved.x;
    transform.y = moved.y;
    if (transform.x === targetPoint.x && transform.y === targetPoint.y) {
      if (weapon.areaTiles > 0) {
        damageArea(world, projectile.owner, projectile.targetPoint, weapon, weapon.damage, false);
      } else if (projectile.targetId !== undefined) {
        applyDamage(world, projectile.owner, projectile.targetId, weapon, weapon.damage);
      }
      removeEntity(world, id);
    }
  }
};

const runDeaths = (world: World): void => {
  for (const id of sortedEntities(world)) {
    const health = world.components.health[numberId(id)];
    if (health !== undefined && health.hp <= 0) {
      removeEntity(world, id);
    }
  }
};

const runRepair = (world: World): void => {
  if (numberId(world.tick) % 5 !== 0) {
    return;
  }
  for (const id of sortedEntities(world)) {
    const owner = world.components.owner[numberId(id)];
    const building = world.components.building[numberId(id)];
    const health = world.components.health[numberId(id)];
    if (owner === undefined || building === undefined || health === undefined || !building.repairEnabled) {
      continue;
    }
    const player = getPlayer(world, owner.playerId);
    if (health.hp < health.maxHp && player.credits >= 5) {
      player.credits -= 5;
      health.hp = Math.min(health.maxHp, health.hp + 10);
    }
  }
};

const chargeSuperweapons = (world: World): void => {
  for (const id of sortedEntities(world)) {
    const owner = world.components.owner[numberId(id)];
    const building = world.components.building[numberId(id)];
    const superweapon = world.components.superweapon[numberId(id)];
    if (owner === undefined || building === undefined || superweapon === undefined || !building.completed) {
      continue;
    }
    const player = getPlayer(world, owner.playerId);
    if (player.lowPower) {
      continue;
    }
    const rule = world.rules.superweapons.find((candidate) => candidate.id === superweapon.superweaponId)!;
    const wasReady = superweapon.chargeTicks >= rule.chargeTicks;
    superweapon.chargeTicks = Math.min(rule.chargeTicks, superweapon.chargeTicks + 1);
    if (!wasReady && superweapon.chargeTicks >= rule.chargeTicks) {
      pushEvent(world, owner.playerId, "superweaponReady", `${rule.name} ready`);
    }
  }
};

const fireSuperweapon = (world: World, ownerId: PlayerId, entity: EntityId, target: TilePoint): void => {
  if (!isOwnedBy(world, entity, ownerId) || !isInsideMap(world.map, target)) {
    return;
  }
  const superweapon = world.components.superweapon[numberId(entity)];
  if (superweapon === undefined) {
    return;
  }
  const rule = world.rules.superweapons.find((candidate) => candidate.id === superweapon.superweaponId);
  if (rule === undefined || superweapon.chargeTicks < rule.chargeTicks) {
    return;
  }

  const syntheticWeapon: WeaponRule = {
    id: rule.id,
    name: rule.name,
    damage: rule.damage,
    rangeTiles: 99,
    cooldownTicks: 1,
    projectileSpeedSubunits: 0,
    projectileKind: "instant",
    warhead: "super",
    areaTiles: rule.radiusTiles
  };

  for (const id of sortedEntities(world)) {
    const owner = world.components.owner[numberId(id)];
    const health = world.components.health[numberId(id)];
    if (owner === undefined || health === undefined) {
      continue;
    }
    if (tileDistanceSquared(target, getEntityTile(world, id)) > rule.radiusTiles * rule.radiusTiles) {
      continue;
    }
    if (owner.playerId === ownerId && rule.repair > 0) {
      health.hp = Math.min(health.maxHp, health.hp + rule.repair);
    }
    if (owner.playerId !== ownerId && rule.damage > 0) {
      applyDamage(world, ownerId, id, syntheticWeapon, rule.damage);
    }
  }
  superweapon.chargeTicks = 0;
};

const checkDefeat = (world: World): void => {
  for (const player of world.players) {
    if (player.defeated) {
      continue;
    }
    let hasBuilding = false;
    for (const id of sortedEntities(world)) {
      const owner = world.components.owner[numberId(id)];
      const building = world.components.building[numberId(id)];
      if (owner?.playerId === player.id && building !== undefined) {
        hasBuilding = true;
        break;
      }
    }
    if (!hasBuilding) {
      player.defeated = true;
      const winner = world.players.find((candidate) => candidate.id !== player.id);
      if (winner !== undefined) {
        pushEvent(world, winner.id, "victory", "Enemy base destroyed");
      }
    }
  }
};

export const stepWorld = (world: World, commands: readonly CommandEnvelope[] = []): string => {
  world.events = [];
  applyCommands(world, commands);
  refreshPower(world);
  runStructureProduction(world);
  runUnitProduction(world);
  runRepair(world);
  runHarvesters(world);
  runMovement(world);
  runHarvesters(world);
  recomputeFog(world);
  runWeapons(world);
  runProjectiles(world);
  runDeaths(world);
  chargeSuperweapons(world);
  checkDefeat(world);
  world.tick = tick(numberId(world.tick) + 1);
  world.currentHash = computeWorldHash(world);
  return world.currentHash;
};

export const computeWorldHash = (world: World): string => {
  let hash = startHash();
  hash = mixHash(hash, numberId(world.tick));
  hash = mixHash(hash, world.rng.state);
  for (const player of world.players) {
    hash = mixHash(hash, numberId(player.id));
    hash = mixString(hash, player.faction);
    hash = mixHash(hash, player.credits);
    hash = mixHash(hash, player.powerProduced);
    hash = mixHash(hash, player.powerConsumed);
    hash = mixHash(hash, player.lowPower ? 1 : 0);
    hash = mixHash(hash, player.defeated ? 1 : 0);
    for (const item of player.structureQueue) {
      hash = mixString(hash, item.id);
      hash = mixHash(hash, item.remainingTicks);
    }
    for (const ready of player.readyBuildings) {
      hash = mixString(hash, ready);
    }
  }
  for (const ore of world.ore) {
    hash = mixHash(hash, ore);
  }
  for (const fog of world.fog) {
    for (const state of fog) {
      hash = mixHash(hash, state);
    }
  }
  for (const id of sortedEntities(world)) {
    const numericId = numberId(id);
    hash = mixHash(hash, numericId);
    const owner = world.components.owner[numericId];
    if (owner !== undefined) {
      hash = mixHash(hash, numberId(owner.playerId));
    }
    const transform = world.components.transform[numericId];
    if (transform !== undefined) {
      hash = mixHash(hash, transform.x);
      hash = mixHash(hash, transform.y);
      hash = mixHash(hash, transform.facing);
    }
    const health = world.components.health[numericId];
    if (health !== undefined) {
      hash = mixHash(hash, health.hp);
      hash = mixHash(hash, health.maxHp);
      hash = mixString(hash, health.armor);
    }
    const unit = world.components.unit[numericId];
    if (unit !== undefined) {
      hash = mixString(hash, unit.unitId);
    }
    const building = world.components.building[numericId];
    if (building !== undefined) {
      hash = mixString(hash, building.buildingId);
      hash = mixHash(hash, building.topLeft.x);
      hash = mixHash(hash, building.topLeft.y);
      hash = mixHash(hash, building.completed ? 1 : 0);
      hash = mixHash(hash, building.repairEnabled ? 1 : 0);
    }
    const mobile = world.components.mobile[numericId];
    if (mobile !== undefined) {
      hash = mixHash(hash, mobile.path.length);
      for (const pathTile of mobile.path) {
        hash = mixHash(hash, pathTile.x);
        hash = mixHash(hash, pathTile.y);
      }
      hash = mixHash(hash, mobile.attackMove ? 1 : 0);
      hash = mixString(hash, mobile.stance);
      hash = mixHash(hash, mobile.targetId === undefined ? 0 : numberId(mobile.targetId));
    }
    const weapon = world.components.weapon[numericId];
    if (weapon !== undefined) {
      hash = mixString(hash, weapon.weaponId);
      hash = mixHash(hash, weapon.cooldownTicks);
      hash = mixHash(hash, weapon.targetId === undefined ? 0 : numberId(weapon.targetId));
    }
    const harvester = world.components.harvester[numericId];
    if (harvester !== undefined) {
      hash = mixHash(hash, harvester.cargo);
      hash = mixString(hash, harvester.state);
      hash = mixHash(hash, harvester.targetTile?.x ?? -1);
      hash = mixHash(hash, harvester.targetTile?.y ?? -1);
      hash = mixHash(hash, harvester.targetRefinery === undefined ? 0 : numberId(harvester.targetRefinery));
    }
    const producer = world.components.producer[numericId];
    if (producer !== undefined) {
      hash = mixString(hash, producer.kind);
      hash = mixHash(hash, producer.rally?.x ?? -1);
      hash = mixHash(hash, producer.rally?.y ?? -1);
      for (const item of producer.queue) {
        hash = mixString(hash, item.id);
        hash = mixHash(hash, item.remainingTicks);
      }
    }
    const superweapon = world.components.superweapon[numericId];
    if (superweapon !== undefined) {
      hash = mixString(hash, superweapon.superweaponId);
      hash = mixHash(hash, superweapon.chargeTicks);
    }
    const projectile = world.components.projectile[numericId];
    if (projectile !== undefined) {
      hash = mixString(hash, projectile.weaponId);
      hash = mixHash(hash, numberId(projectile.owner));
      hash = mixHash(hash, projectile.targetId === undefined ? 0 : numberId(projectile.targetId));
      hash = mixHash(hash, projectile.targetPoint.x);
      hash = mixHash(hash, projectile.targetPoint.y);
    }
  }
  return hashToHex(hash);
};

export const selectPlayerEntities = (world: World, owner: PlayerId): EntityId[] =>
  sortedEntities(world).filter((id) => isOwnedBy(world, id, owner));

export const findOwnedProducer = (
  world: World,
  owner: PlayerId,
  kind: ProducerKind
): EntityId | undefined => {
  for (const id of sortedEntities(world)) {
    if (isOwnedBy(world, id, owner) && world.components.producer[numberId(id)]?.kind === kind) {
      return id;
    }
  }
  return undefined;
};

export const findOwnedSuperweapon = (world: World, owner: PlayerId): EntityId | undefined => {
  for (const id of sortedEntities(world)) {
    if (isOwnedBy(world, id, owner) && world.components.superweapon[numberId(id)] !== undefined) {
      return id;
    }
  }
  return undefined;
};

export const worldTickNumber = (world: World): number => numberId(world.tick);
