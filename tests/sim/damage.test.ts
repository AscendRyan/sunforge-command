import { describe, expect, it } from "vitest";
import { rules } from "../../src/data/rules";

describe("damage matrix", () => {
  it("defines every armor by warhead multiplier", () => {
    for (const armor of [
      "infantry",
      "lightVehicle",
      "heavyVehicle",
      "structureLight",
      "structureHeavy",
      "resource"
    ] as const) {
      for (const warhead of [
        "smallArms",
        "kinetic",
        "explosive",
        "thermal",
        "disruptor",
        "super"
      ] as const) {
        expect(rules.armorMatrix[armor][warhead]).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("makes small arms weak against heavy vehicles and explosives strong against light structures", () => {
    expect(rules.armorMatrix.heavyVehicle.smallArms).toBeLessThan(50);
    expect(rules.armorMatrix.structureLight.explosive).toBeGreaterThan(100);
  });
});
