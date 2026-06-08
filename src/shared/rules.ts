export type ArmorType =
  | "infantry"
  | "lightVehicle"
  | "heavyVehicle"
  | "structureLight"
  | "structureHeavy"
  | "resource";

export type WarheadType =
  | "smallArms"
  | "kinetic"
  | "explosive"
  | "thermal"
  | "disruptor"
  | "super";

export type ProjectileKind = "instant" | "homing" | "ballistic";
export type ProducerKind = "infantry" | "vehicle";
export type BuildingKind = "yard" | "refinery" | "power" | "producer" | "defense" | "tech" | "super";
export type FactionId = "helioforge" | "mirelight";

export type WeaponRule = {
  readonly id: string;
  readonly name: string;
  readonly damage: number;
  readonly rangeTiles: number;
  readonly cooldownTicks: number;
  readonly projectileSpeedSubunits: number;
  readonly projectileKind: ProjectileKind;
  readonly warhead: WarheadType;
  readonly areaTiles: number;
};

export type UnitRule = {
  readonly id: string;
  readonly name: string;
  readonly faction: FactionId | "shared";
  readonly cost: number;
  readonly buildTicks: number;
  readonly producer: ProducerKind;
  readonly prerequisites: readonly string[];
  readonly hp: number;
  readonly armor: ArmorType;
  readonly speedSubunits: number;
  readonly sightTiles: number;
  readonly weaponId: string;
  readonly radiusSubunits: number;
  readonly harvester: boolean;
  readonly cargoCapacity: number;
};

export type BuildingRule = {
  readonly id: string;
  readonly name: string;
  readonly faction: FactionId | "shared";
  readonly kind: BuildingKind;
  readonly cost: number;
  readonly buildTicks: number;
  readonly prerequisites: readonly string[];
  readonly hp: number;
  readonly armor: ArmorType;
  readonly width: number;
  readonly height: number;
  readonly sightTiles: number;
  readonly power: number;
  readonly producer?: ProducerKind;
  readonly weaponId?: string;
  readonly superweaponId?: string;
};

export type SuperweaponRule = {
  readonly id: string;
  readonly name: string;
  readonly faction: FactionId;
  readonly chargeTicks: number;
  readonly radiusTiles: number;
  readonly damage: number;
  readonly repair: number;
};

export type FactionRule = {
  readonly id: FactionId;
  readonly name: string;
  readonly color: string;
  readonly units: readonly string[];
  readonly buildings: readonly string[];
};

export type Rules = {
  readonly version: string;
  readonly weapons: readonly WeaponRule[];
  readonly units: readonly UnitRule[];
  readonly buildings: readonly BuildingRule[];
  readonly superweapons: readonly SuperweaponRule[];
  readonly factions: readonly FactionRule[];
  readonly armorMatrix: Record<ArmorType, Record<WarheadType, number>>;
};
