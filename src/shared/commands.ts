import type { CommandSequence, EntityId, PlayerId, Tick } from "./ids";

export type TilePoint = {
  readonly x: number;
  readonly y: number;
};

export type Stance = "guard" | "hold";

export type GameCommand =
  | {
      readonly type: "move";
      readonly entityIds: readonly EntityId[];
      readonly target: TilePoint;
      readonly queue: boolean;
      readonly attackMove: boolean;
    }
  | {
      readonly type: "attack";
      readonly entityIds: readonly EntityId[];
      readonly targetId: EntityId;
      readonly queue: boolean;
    }
  | {
      readonly type: "stop";
      readonly entityIds: readonly EntityId[];
    }
  | {
      readonly type: "stance";
      readonly entityIds: readonly EntityId[];
      readonly stance: Stance;
    }
  | {
      readonly type: "queueBuilding";
      readonly buildingId: string;
    }
  | {
      readonly type: "placeBuilding";
      readonly buildingId: string;
      readonly topLeft: TilePoint;
    }
  | {
      readonly type: "queueUnit";
      readonly producerId: EntityId;
      readonly unitId: string;
    }
  | {
      readonly type: "setRally";
      readonly producerId: EntityId;
      readonly target: TilePoint;
    }
  | {
      readonly type: "sell";
      readonly entityId: EntityId;
    }
  | {
      readonly type: "repair";
      readonly entityId: EntityId;
      readonly enabled: boolean;
    }
  | {
      readonly type: "fireSuperweapon";
      readonly entityId: EntityId;
      readonly target: TilePoint;
    };

export type CommandEnvelope = {
  readonly playerId: PlayerId;
  readonly executeTick: Tick;
  readonly sequence: CommandSequence;
  readonly command: GameCommand;
};
