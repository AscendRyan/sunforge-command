import "./styles.css";
import { PlaceholderAudio } from "./assets/audio";
import { maps } from "./data/maps";
import { rules } from "./data/rules";
import { LockstepClient } from "./net/lockstep";
import { createCamera, screenToTile } from "./render/camera";
import { CanvasRenderer } from "./render/canvasRenderer";
import type { GameCommand, TilePoint } from "./shared/commands";
import { DEFAULT_INPUT_DELAY_TICKS, MAP_ID, SIM_TICK_MS } from "./shared/constants";
import type { EntityId, PlayerId } from "./shared/ids";
import { commandSequence, entityId, playerId, tick } from "./shared/ids";
import { planAiCommands } from "./sim/ai";
import {
  createWorld,
  findOwnedProducer,
  getEntityTile,
  stepWorld,
  worldTickNumber,
  type World
} from "./sim/world";
import { renderSidebar, type SidebarAction } from "./ui/sidebar";
import type { CommandEnvelope } from "./shared/commands";

const numberId = (value: number): number => value;

const app = document.querySelector<HTMLDivElement>("#app");
if (app === null) {
  throw new Error("Missing #app");
}

app.innerHTML = `
  <div class="shell">
    <div class="viewport">
      <canvas id="game"></canvas>
      <div class="topbar">
        <input id="lan-url" value="ws://localhost:8787" aria-label="LAN WebSocket URL" />
        <button id="lan-connect" type="button">Connect LAN</button>
        <button id="mute" type="button">Mute</button>
      </div>
    </div>
    <aside class="sidebar" id="sidebar"></aside>
  </div>
`;

const canvas = document.querySelector<HTMLCanvasElement>("#game")!;
const sidebar = document.querySelector<HTMLElement>("#sidebar")!;
const lanUrl = document.querySelector<HTMLInputElement>("#lan-url")!;
const lanConnect = document.querySelector<HTMLButtonElement>("#lan-connect")!;
const muteButton = document.querySelector<HTMLButtonElement>("#mute")!;

const localPlayer: PlayerId = playerId(0);
const aiPlayer: PlayerId = playerId(1);
const world: World = createWorld({ rawMap: maps[MAP_ID]!, rules, seed: 1_337_001 });
const renderer = new CanvasRenderer(canvas);
const camera = createCamera();
const audio = new PlaceholderAudio();

let commandBuffer: CommandEnvelope[] = [];
let localSequence = 1;
let aiSequence = 1_000_000;
let selected: EntityId[] = [];
let controlGroups: Record<number, EntityId[]> = {};
let attackMoveMode = false;
let placeMode: string | undefined;
let superweaponEntity: EntityId | undefined;
let hoverTile: TilePoint = { x: 0, y: 0 };
let dragStart: { readonly x: number; readonly y: number } | undefined;
let dragEnd: { readonly x: number; readonly y: number } | undefined;
let sidebarDirty = true;
let muted = false;
let netClient: LockstepClient | undefined;

camera.x = 2;
camera.y = 2;

const scheduleCommand = (command: GameCommand): void => {
  const envelope: CommandEnvelope = {
    playerId: localPlayer,
    executeTick: tick(worldTickNumber(world) + DEFAULT_INPUT_DELAY_TICKS),
    sequence: commandSequence(localSequence),
    command
  };
  localSequence += 1;
  commandBuffer.push(envelope);
  netClient?.sendCommand(envelope);
};

const entityAtTile = (tilePoint: TilePoint, onlyVisible: boolean): EntityId | undefined => {
  const entities = [...world.entities].sort((a, b) => numberId(b) - numberId(a));
  for (const id of entities) {
    const owner = world.components.owner[numberId(id)];
    if (owner === undefined) {
      continue;
    }
    if (onlyVisible && owner.playerId !== localPlayer) {
      const tile = getEntityTile(world, id);
      if (world.fog[numberId(localPlayer)]![tile.y * world.map.width + tile.x] !== 2) {
        continue;
      }
    }
    const building = world.components.building[numberId(id)];
    if (building !== undefined) {
      if (
        tilePoint.x >= building.topLeft.x &&
        tilePoint.x < building.topLeft.x + building.width &&
        tilePoint.y >= building.topLeft.y &&
        tilePoint.y < building.topLeft.y + building.height
      ) {
        return id;
      }
      continue;
    }
    const unitTile = getEntityTile(world, id);
    if (unitTile.x === tilePoint.x && unitTile.y === tilePoint.y) {
      return id;
    }
  }
  return undefined;
};

const isOwnedByLocal = (id: EntityId): boolean =>
  world.components.owner[numberId(id)]?.playerId === localPlayer;

const selectEntity = (id: EntityId | undefined): void => {
  selected = id !== undefined && isOwnedByLocal(id) ? [id] : [];
  audio.cue("select");
  sidebarDirty = true;
};

const selectBox = (
  start: { readonly x: number; readonly y: number },
  end: { readonly x: number; readonly y: number }
): void => {
  const minX = Math.min(start.x, end.x);
  const minY = Math.min(start.y, end.y);
  const maxX = Math.max(start.x, end.x);
  const maxY = Math.max(start.y, end.y);
  selected = world.entities.filter((id) => {
    if (!isOwnedByLocal(id) || world.components.mobile[numberId(id)] === undefined) {
      return false;
    }
    const transform = world.components.transform[numberId(id)];
    if (transform === undefined) {
      return false;
    }
    const sx = (transform.x / 256 - camera.x) * camera.tilePixels;
    const sy = (transform.y / 256 - camera.y) * camera.tilePixels;
    return sx >= minX && sx <= maxX && sy >= minY && sy <= maxY;
  });
  sidebarDirty = true;
};

const selectAllSameTypeOnScreen = (seed: EntityId): void => {
  const seedUnit = world.components.unit[numberId(seed)]?.unitId;
  const seedBuilding = world.components.building[numberId(seed)]?.buildingId;
  selected = world.entities.filter((id) => {
    if (!isOwnedByLocal(id)) {
      return false;
    }
    const sameType =
      (seedUnit !== undefined && world.components.unit[numberId(id)]?.unitId === seedUnit) ||
      (seedBuilding !== undefined && world.components.building[numberId(id)]?.buildingId === seedBuilding);
    if (!sameType) {
      return false;
    }
    const transform = world.components.transform[numberId(id)];
    if (transform === undefined) {
      return false;
    }
    const sx = (transform.x / 256 - camera.x) * camera.tilePixels;
    const sy = (transform.y / 256 - camera.y) * camera.tilePixels;
    return sx >= 0 && sy >= 0 && sx <= canvas.clientWidth && sy <= canvas.clientHeight;
  });
  sidebarDirty = true;
};

const issueMoveOrAttack = (target: TilePoint, queue: boolean): void => {
  const targetEntity = entityAtTile(target, true);
  const movable = selected.filter((id) => world.components.mobile[numberId(id)] !== undefined);
  if (movable.length === 0) {
    return;
  }
  if (
    targetEntity !== undefined &&
    world.components.owner[numberId(targetEntity)]?.playerId !== localPlayer
  ) {
    scheduleCommand({ type: "attack", entityIds: movable, targetId: targetEntity, queue });
    audio.cue("attack");
    return;
  }
  scheduleCommand({
    type: "move",
    entityIds: movable,
    target,
    queue,
    attackMove: attackMoveMode
  });
  attackMoveMode = false;
  sidebarDirty = true;
};

const selectedText = (): string => {
  if (selected.length === 0) {
    return "No selection";
  }
  const names = selected.map((id) => {
    const unit = world.components.unit[numberId(id)];
    if (unit !== undefined) {
      return world.ruleIndex.units[unit.unitId]?.name ?? unit.unitId;
    }
    const building = world.components.building[numberId(id)];
    if (building !== undefined) {
      return world.ruleIndex.buildings[building.buildingId]?.name ?? building.buildingId;
    }
    return `Entity ${id}`;
  });
  return `${selected.length} selected: ${names.slice(0, 4).join(", ")}`;
};

const handleSidebarAction = (action: SidebarAction): void => {
  if (action.type === "queueBuilding") {
    scheduleCommand({ type: "queueBuilding", buildingId: action.id });
    sidebarDirty = true;
    return;
  }
  if (action.type === "placeReady") {
    placeMode = action.id;
    superweaponEntity = undefined;
    return;
  }
  if (action.type === "queueUnit") {
    const unit = world.ruleIndex.units[action.id];
    if (unit === undefined) {
      return;
    }
    const producer = selected.find(
      (id) => world.components.producer[numberId(id)]?.kind === unit.producer
    ) ?? findOwnedProducer(world, localPlayer, unit.producer);
    if (producer !== undefined) {
      scheduleCommand({ type: "queueUnit", producerId: producer, unitId: action.id });
    }
    sidebarDirty = true;
    return;
  }
  if (action.type === "fireSuperweapon") {
    superweaponEntity = entityId(Number(action.id));
    placeMode = undefined;
  }
};

canvas.addEventListener("contextmenu", (event) => {
  event.preventDefault();
});

canvas.addEventListener("pointerdown", (event) => {
  const rect = canvas.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  hoverTile = screenToTile(camera, x, y);
  if (event.button === 0) {
    dragStart = { x, y };
    dragEnd = { x, y };
  }
});

canvas.addEventListener("pointermove", (event) => {
  const rect = canvas.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  hoverTile = screenToTile(camera, x, y);
  if (dragStart !== undefined) {
    dragEnd = { x, y };
  }
});

canvas.addEventListener("pointerup", (event) => {
  const rect = canvas.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  const tilePoint = screenToTile(camera, x, y);
  if (event.button === 2) {
    issueMoveOrAttack(tilePoint, event.shiftKey);
    return;
  }
  if (event.button !== 0) {
    return;
  }
  if (superweaponEntity !== undefined) {
    scheduleCommand({ type: "fireSuperweapon", entityId: superweaponEntity, target: tilePoint });
    superweaponEntity = undefined;
    return;
  }
  if (placeMode !== undefined) {
    scheduleCommand({ type: "placeBuilding", buildingId: placeMode, topLeft: tilePoint });
    placeMode = undefined;
    return;
  }
  if (dragStart !== undefined) {
    const dx = Math.abs(x - dragStart.x);
    const dy = Math.abs(y - dragStart.y);
    if (dx > 6 || dy > 6) {
      selectBox(dragStart, { x, y });
    } else {
      const entity = entityAtTile(tilePoint, true);
      selectEntity(entity);
      if (entity !== undefined && event.detail >= 2) {
        selectAllSameTypeOnScreen(entity);
      }
    }
  }
  dragStart = undefined;
  dragEnd = undefined;
});

const keys = new Set<string>();
window.addEventListener("keydown", (event) => {
  keys.add(event.key.toLowerCase());
  if (event.key.toLowerCase() === "a") {
    attackMoveMode = true;
  }
  if (event.key.toLowerCase() === "s" && selected.length > 0) {
    scheduleCommand({ type: "stop", entityIds: selected });
  }
  const group = Number(event.key);
  if (group >= 1 && group <= 9) {
    if (event.ctrlKey) {
      controlGroups = { ...controlGroups, [group]: selected };
    } else {
      selected = controlGroups[group] ?? [];
      sidebarDirty = true;
    }
  }
});

window.addEventListener("keyup", (event) => {
  keys.delete(event.key.toLowerCase());
});

lanConnect.addEventListener("click", () => {
  netClient = new LockstepClient((command) => {
    commandBuffer.push(command);
  });
  netClient.connect(lanUrl.value);
  lanConnect.textContent = "Connected";
});

muteButton.addEventListener("click", () => {
  muted = !muted;
  audio.setMuted(muted);
  muteButton.textContent = muted ? "Unmute" : "Mute";
});

const updateCamera = (dtMs: number): void => {
  const edge = 24;
  const speed = (dtMs / 1000) * 14;
  if (keys.has("w")) {
    camera.y -= speed;
  }
  if (keys.has("s")) {
    camera.y += speed;
  }
  if (keys.has("a")) {
    camera.x -= speed;
  }
  if (keys.has("d")) {
    camera.x += speed;
  }
  const rect = canvas.getBoundingClientRect();
  const pointer = lastPointer;
  if (pointer !== undefined) {
    if (pointer.x < edge) {
      camera.x -= speed;
    }
    if (pointer.x > rect.width - edge) {
      camera.x += speed;
    }
    if (pointer.y < edge) {
      camera.y -= speed;
    }
    if (pointer.y > rect.height - edge) {
      camera.y += speed;
    }
  }
  camera.x = Math.max(0, Math.min(world.map.width - 8, camera.x));
  camera.y = Math.max(0, Math.min(world.map.height - 6, camera.y));
};

let lastPointer: { readonly x: number; readonly y: number } | undefined;
canvas.addEventListener("pointermove", (event) => {
  const rect = canvas.getBoundingClientRect();
  lastPointer = { x: event.clientX - rect.left, y: event.clientY - rect.top };
});
canvas.addEventListener("pointerleave", () => {
  lastPointer = undefined;
});

const updateSidebar = (): void => {
  renderSidebar(sidebar, world, localPlayer, selectedText(), handleSidebarAction);
  sidebarDirty = false;
};

const runSimTick = (): void => {
  const aiCommands = planAiCommands(
    world,
    aiPlayer,
    "normal",
    aiSequence,
    DEFAULT_INPUT_DELAY_TICKS
  );
  aiSequence += aiCommands.length;
  commandBuffer.push(...aiCommands);
  stepWorld(world, commandBuffer);
  commandBuffer = commandBuffer.filter((command) => numberId(command.executeTick) >= worldTickNumber(world));
  for (const event of world.events) {
    if (event.playerId === localPlayer) {
      audio.cue(event.type === "baseUnderAttack" ? "attack" : "ready");
      sidebarDirty = true;
    }
  }
  selected = selected.filter((id) => world.components.owner[numberId(id)] !== undefined);
};

let accumulator = 0;
let lastTime = performance.now();

const frame = (now: number): void => {
  const dt = Math.min(100, now - lastTime);
  lastTime = now;
  accumulator += dt;
  updateCamera(dt);

  while (accumulator >= SIM_TICK_MS) {
    runSimTick();
    accumulator -= SIM_TICK_MS;
  }

  if (sidebarDirty || worldTickNumber(world) % 10 === 0) {
    updateSidebar();
  }

  renderer.render(world, {
    localPlayer,
    selected,
    camera,
    placement: placeMode === undefined ? undefined : { buildingId: placeMode, tile: hoverTile },
    attackMove: attackMoveMode || superweaponEntity !== undefined
  });

  if (dragStart !== undefined && dragEnd !== undefined) {
    const ctx = canvas.getContext("2d")!;
    const x = Math.min(dragStart.x, dragEnd.x);
    const y = Math.min(dragStart.y, dragEnd.y);
    const width = Math.abs(dragStart.x - dragEnd.x);
    const height = Math.abs(dragStart.y - dragEnd.y);
    ctx.strokeStyle = "#dff3ff";
    ctx.strokeRect(x, y, width, height);
  }

  requestAnimationFrame(frame);
};

window.addEventListener("resize", () => renderer.resize());
renderer.resize();
updateSidebar();
requestAnimationFrame(frame);
