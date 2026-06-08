export type Brand<K, T> = K & { readonly __brand: T };

export type EntityId = Brand<number, "EntityId">;
export type PlayerId = Brand<number, "PlayerId">;
export type Tick = Brand<number, "Tick">;
export type CommandSequence = Brand<number, "CommandSequence">;

export const entityId = (value: number): EntityId => value as EntityId;
export const playerId = (value: number): PlayerId => value as PlayerId;
export const tick = (value: number): Tick => value as Tick;
export const commandSequence = (value: number): CommandSequence => value as CommandSequence;
