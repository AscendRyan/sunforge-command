import { z } from "zod";
import type { Rules } from "../shared/rules";

const armorTypes = [
  "infantry",
  "lightVehicle",
  "heavyVehicle",
  "structureLight",
  "structureHeavy",
  "resource"
] as const;

const warheadTypes = ["smallArms", "kinetic", "explosive", "thermal", "disruptor", "super"] as const;

const weaponSchema = z.object({
  id: z.string(),
  name: z.string(),
  damage: z.number().int().positive(),
  rangeTiles: z.number().int().positive(),
  cooldownTicks: z.number().int().positive(),
  projectileSpeedSubunits: z.number().int().nonnegative(),
  projectileKind: z.enum(["instant", "homing", "ballistic"]),
  warhead: z.enum(warheadTypes),
  areaTiles: z.number().int().nonnegative()
});

const unitSchema = z.object({
  id: z.string(),
  name: z.string(),
  faction: z.union([z.enum(["helioforge", "mirelight"]), z.literal("shared")]),
  cost: z.number().int().nonnegative(),
  buildTicks: z.number().int().positive(),
  producer: z.enum(["infantry", "vehicle"]),
  prerequisites: z.array(z.string()).readonly(),
  hp: z.number().int().positive(),
  armor: z.enum(armorTypes),
  speedSubunits: z.number().int().positive(),
  sightTiles: z.number().int().positive(),
  weaponId: z.string(),
  radiusSubunits: z.number().int().positive(),
  harvester: z.boolean(),
  cargoCapacity: z.number().int().nonnegative()
});

const buildingSchema = z.object({
  id: z.string(),
  name: z.string(),
  faction: z.union([z.enum(["helioforge", "mirelight"]), z.literal("shared")]),
  kind: z.enum(["yard", "refinery", "power", "producer", "defense", "tech", "super"]),
  cost: z.number().int().nonnegative(),
  buildTicks: z.number().int().positive(),
  prerequisites: z.array(z.string()).readonly(),
  hp: z.number().int().positive(),
  armor: z.enum(armorTypes),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  sightTiles: z.number().int().positive(),
  power: z.number().int(),
  producer: z.enum(["infantry", "vehicle"]).optional(),
  weaponId: z.string().optional(),
  superweaponId: z.string().optional()
});

const superweaponSchema = z.object({
  id: z.string(),
  name: z.string(),
  faction: z.enum(["helioforge", "mirelight"]),
  chargeTicks: z.number().int().positive(),
  radiusTiles: z.number().int().positive(),
  damage: z.number().int().nonnegative(),
  repair: z.number().int().nonnegative()
});

const factionSchema = z.object({
  id: z.enum(["helioforge", "mirelight"]),
  name: z.string(),
  color: z.string(),
  units: z.array(z.string()).readonly(),
  buildings: z.array(z.string()).readonly()
});

const rulesSchema: z.ZodType<Rules> = z.object({
  version: z.string(),
  weapons: z.array(weaponSchema).readonly(),
  units: z.array(unitSchema).readonly(),
  buildings: z.array(buildingSchema).readonly(),
  superweapons: z.array(superweaponSchema).readonly(),
  factions: z.array(factionSchema).readonly(),
  armorMatrix: z.record(z.enum(armorTypes), z.record(z.enum(warheadTypes), z.number().int().nonnegative()))
});

const rawRules = {
  version: "sunforge-mvp-1",
  weapons: [
    {
      id: "pulseCarbine",
      name: "Pulse Carbine",
      damage: 18,
      rangeTiles: 4,
      cooldownTicks: 20,
      projectileSpeedSubunits: 0,
      projectileKind: "instant",
      warhead: "smallArms",
      areaTiles: 0
    },
    {
      id: "railDart",
      name: "Rail Dart",
      damage: 35,
      rangeTiles: 5,
      cooldownTicks: 34,
      projectileSpeedSubunits: 170,
      projectileKind: "homing",
      warhead: "kinetic",
      areaTiles: 0
    },
    {
      id: "emberMortar",
      name: "Ember Mortar",
      damage: 48,
      rangeTiles: 6,
      cooldownTicks: 55,
      projectileSpeedSubunits: 120,
      projectileKind: "ballistic",
      warhead: "explosive",
      areaTiles: 1
    },
    {
      id: "sunNeedle",
      name: "Sun Needle",
      damage: 60,
      rangeTiles: 7,
      cooldownTicks: 45,
      projectileSpeedSubunits: 0,
      projectileKind: "instant",
      warhead: "thermal",
      areaTiles: 0
    },
    {
      id: "murmurPulse",
      name: "Murmur Pulse",
      damage: 24,
      rangeTiles: 5,
      cooldownTicks: 38,
      projectileSpeedSubunits: 0,
      projectileKind: "instant",
      warhead: "disruptor",
      areaTiles: 1
    },
    {
      id: "utilityBeam",
      name: "Utility Beam",
      damage: 5,
      rangeTiles: 2,
      cooldownTicks: 60,
      projectileSpeedSubunits: 0,
      projectileKind: "instant",
      warhead: "smallArms",
      areaTiles: 0
    }
  ],
  units: [
    {
      id: "sunrunner",
      name: "Sunrunner",
      faction: "helioforge",
      cost: 140,
      buildTicks: 120,
      producer: "infantry",
      prerequisites: ["hf_barracks"],
      hp: 70,
      armor: "infantry",
      speedSubunits: 34,
      sightTiles: 5,
      weaponId: "pulseCarbine",
      radiusSubunits: 54,
      harvester: false,
      cargoCapacity: 0
    },
    {
      id: "cinderTank",
      name: "Cinder Tank",
      faction: "helioforge",
      cost: 600,
      buildTicks: 260,
      producer: "vehicle",
      prerequisites: ["hf_warfoundry"],
      hp: 300,
      armor: "heavyVehicle",
      speedSubunits: 22,
      sightTiles: 6,
      weaponId: "railDart",
      radiusSubunits: 86,
      harvester: false,
      cargoCapacity: 0
    },
    {
      id: "brightHarvester",
      name: "Bright Harvester",
      faction: "helioforge",
      cost: 900,
      buildTicks: 360,
      producer: "vehicle",
      prerequisites: ["hf_refinery"],
      hp: 360,
      armor: "heavyVehicle",
      speedSubunits: 18,
      sightTiles: 5,
      weaponId: "utilityBeam",
      radiusSubunits: 92,
      harvester: true,
      cargoCapacity: 700
    },
    {
      id: "reedScout",
      name: "Reed Scout",
      faction: "mirelight",
      cost: 110,
      buildTicks: 95,
      producer: "infantry",
      prerequisites: ["ml_den"],
      hp: 55,
      armor: "infantry",
      speedSubunits: 42,
      sightTiles: 7,
      weaponId: "pulseCarbine",
      radiusSubunits: 48,
      harvester: false,
      cargoCapacity: 0
    },
    {
      id: "bogStrider",
      name: "Bog Strider",
      faction: "mirelight",
      cost: 480,
      buildTicks: 220,
      producer: "vehicle",
      prerequisites: ["ml_works"],
      hp: 210,
      armor: "lightVehicle",
      speedSubunits: 30,
      sightTiles: 6,
      weaponId: "emberMortar",
      radiusSubunits: 78,
      harvester: false,
      cargoCapacity: 0
    },
    {
      id: "mireHarvester",
      name: "Mire Harvester",
      faction: "mirelight",
      cost: 820,
      buildTicks: 330,
      producer: "vehicle",
      prerequisites: ["ml_refinery"],
      hp: 300,
      armor: "heavyVehicle",
      speedSubunits: 20,
      sightTiles: 5,
      weaponId: "utilityBeam",
      radiusSubunits: 86,
      harvester: true,
      cargoCapacity: 650
    }
  ],
  buildings: [
    {
      id: "hf_yard",
      name: "Dawn Yard",
      faction: "helioforge",
      kind: "yard",
      cost: 2000,
      buildTicks: 600,
      prerequisites: [],
      hp: 1400,
      armor: "structureHeavy",
      width: 3,
      height: 3,
      sightTiles: 7,
      power: -25
    },
    {
      id: "hf_refinery",
      name: "Ore Kiln",
      faction: "helioforge",
      kind: "refinery",
      cost: 1500,
      buildTicks: 420,
      prerequisites: ["hf_yard"],
      hp: 900,
      armor: "structureHeavy",
      width: 3,
      height: 2,
      sightTiles: 6,
      power: -30
    },
    {
      id: "hf_solar",
      name: "Solar Loom",
      faction: "helioforge",
      kind: "power",
      cost: 500,
      buildTicks: 220,
      prerequisites: ["hf_yard"],
      hp: 520,
      armor: "structureLight",
      width: 2,
      height: 2,
      sightTiles: 4,
      power: 120
    },
    {
      id: "hf_barracks",
      name: "Cohort Hall",
      faction: "helioforge",
      kind: "producer",
      cost: 450,
      buildTicks: 210,
      prerequisites: ["hf_yard"],
      hp: 600,
      armor: "structureLight",
      width: 2,
      height: 2,
      sightTiles: 5,
      power: -20,
      producer: "infantry"
    },
    {
      id: "hf_warfoundry",
      name: "War Foundry",
      faction: "helioforge",
      kind: "producer",
      cost: 950,
      buildTicks: 340,
      prerequisites: ["hf_refinery"],
      hp: 850,
      armor: "structureHeavy",
      width: 3,
      height: 2,
      sightTiles: 5,
      power: -35,
      producer: "vehicle"
    },
    {
      id: "hf_spire",
      name: "Dawnspire Battery",
      faction: "helioforge",
      kind: "defense",
      cost: 800,
      buildTicks: 300,
      prerequisites: ["hf_barracks"],
      hp: 720,
      armor: "structureHeavy",
      width: 2,
      height: 2,
      sightTiles: 7,
      power: -55,
      weaponId: "sunNeedle"
    },
    {
      id: "hf_lens",
      name: "Sunlance Array",
      faction: "helioforge",
      kind: "super",
      cost: 2600,
      buildTicks: 800,
      prerequisites: ["hf_warfoundry"],
      hp: 1000,
      armor: "structureHeavy",
      width: 3,
      height: 3,
      sightTiles: 7,
      power: -90,
      superweaponId: "sunlance"
    },
    {
      id: "ml_yard",
      name: "Root Yard",
      faction: "mirelight",
      kind: "yard",
      cost: 2000,
      buildTicks: 600,
      prerequisites: [],
      hp: 1200,
      armor: "structureHeavy",
      width: 3,
      height: 3,
      sightTiles: 7,
      power: -20
    },
    {
      id: "ml_refinery",
      name: "Silt Refinery",
      faction: "mirelight",
      kind: "refinery",
      cost: 1350,
      buildTicks: 390,
      prerequisites: ["ml_yard"],
      hp: 820,
      armor: "structureHeavy",
      width: 3,
      height: 2,
      sightTiles: 6,
      power: -25
    },
    {
      id: "ml_turbine",
      name: "Reed Turbine",
      faction: "mirelight",
      kind: "power",
      cost: 420,
      buildTicks: 190,
      prerequisites: ["ml_yard"],
      hp: 430,
      armor: "structureLight",
      width: 2,
      height: 2,
      sightTiles: 4,
      power: 90
    },
    {
      id: "ml_den",
      name: "Mire Den",
      faction: "mirelight",
      kind: "producer",
      cost: 380,
      buildTicks: 180,
      prerequisites: ["ml_yard"],
      hp: 520,
      armor: "structureLight",
      width: 2,
      height: 2,
      sightTiles: 5,
      power: -15,
      producer: "infantry"
    },
    {
      id: "ml_works",
      name: "Bog Works",
      faction: "mirelight",
      kind: "producer",
      cost: 850,
      buildTicks: 310,
      prerequisites: ["ml_refinery"],
      hp: 740,
      armor: "structureHeavy",
      width: 3,
      height: 2,
      sightTiles: 5,
      power: -30,
      producer: "vehicle"
    },
    {
      id: "ml_murmur",
      name: "Murmur Node",
      faction: "mirelight",
      kind: "defense",
      cost: 720,
      buildTicks: 270,
      prerequisites: ["ml_den"],
      hp: 620,
      armor: "structureHeavy",
      width: 2,
      height: 2,
      sightTiles: 7,
      power: -45,
      weaponId: "murmurPulse"
    },
    {
      id: "ml_bloom",
      name: "Aegis Bloom",
      faction: "mirelight",
      kind: "super",
      cost: 2300,
      buildTicks: 760,
      prerequisites: ["ml_works"],
      hp: 900,
      armor: "structureHeavy",
      width: 3,
      height: 3,
      sightTiles: 7,
      power: -80,
      superweaponId: "aegisBloom"
    }
  ],
  superweapons: [
    {
      id: "sunlance",
      name: "Sunlance Array",
      faction: "helioforge",
      chargeTicks: 1500,
      radiusTiles: 3,
      damage: 440,
      repair: 0
    },
    {
      id: "aegisBloom",
      name: "Aegis Bloom",
      faction: "mirelight",
      chargeTicks: 1350,
      radiusTiles: 4,
      damage: 90,
      repair: 320
    }
  ],
  factions: [
    {
      id: "helioforge",
      name: "Helioforge Compact",
      color: "#f5b342",
      units: ["sunrunner", "cinderTank", "brightHarvester"],
      buildings: [
        "hf_yard",
        "hf_refinery",
        "hf_solar",
        "hf_barracks",
        "hf_warfoundry",
        "hf_spire",
        "hf_lens"
      ]
    },
    {
      id: "mirelight",
      name: "Mirelight Union",
      color: "#58c49d",
      units: ["reedScout", "bogStrider", "mireHarvester"],
      buildings: [
        "ml_yard",
        "ml_refinery",
        "ml_turbine",
        "ml_den",
        "ml_works",
        "ml_murmur",
        "ml_bloom"
      ]
    }
  ],
  armorMatrix: {
    infantry: {
      smallArms: 100,
      kinetic: 75,
      explosive: 130,
      thermal: 120,
      disruptor: 110,
      super: 150
    },
    lightVehicle: {
      smallArms: 45,
      kinetic: 110,
      explosive: 125,
      thermal: 95,
      disruptor: 130,
      super: 150
    },
    heavyVehicle: {
      smallArms: 25,
      kinetic: 120,
      explosive: 95,
      thermal: 80,
      disruptor: 115,
      super: 150
    },
    structureLight: {
      smallArms: 35,
      kinetic: 85,
      explosive: 135,
      thermal: 120,
      disruptor: 90,
      super: 150
    },
    structureHeavy: {
      smallArms: 20,
      kinetic: 75,
      explosive: 115,
      thermal: 105,
      disruptor: 85,
      super: 150
    },
    resource: {
      smallArms: 0,
      kinetic: 0,
      explosive: 50,
      thermal: 50,
      disruptor: 0,
      super: 100
    }
  }
} satisfies Rules;

export const rules: Rules = rulesSchema.parse(rawRules);
