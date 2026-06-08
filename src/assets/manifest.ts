import type { FactionId } from "../shared/rules";

export type AssetManifest = {
  readonly factionColors: Record<FactionId, string>;
  readonly terrain: {
    readonly clear: string;
    readonly water: string;
    readonly cliff: string;
    readonly ore: string;
  };
  readonly ui: {
    readonly selection: string;
    readonly enemy: string;
    readonly shroud: string;
    readonly fog: string;
    readonly placementValid: string;
    readonly placementInvalid: string;
  };
};

export const assetManifest: AssetManifest = {
  factionColors: {
    helioforge: "#ffb84a",
    mirelight: "#5cf0c6"
  },
  terrain: {
    clear: "#2d3d31",
    water: "#123f52",
    cliff: "#4b4942",
    ore: "#ff9f38"
  },
  ui: {
    selection: "#eaffff",
    enemy: "#ff625d",
    shroud: "rgba(0, 0, 0, 0.9)",
    fog: "rgba(3, 8, 10, 0.52)",
    placementValid: "rgba(123, 242, 159, 0.28)",
    placementInvalid: "rgba(255, 106, 95, 0.32)"
  }
};
