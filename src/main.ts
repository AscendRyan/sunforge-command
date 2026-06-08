import "./styles.css";
import { PlaceholderAudio } from "./assets/audio";
import { maps } from "./data/maps";
import { rules } from "./data/rules";
import { LockstepClient } from "./net/lockstep";
import { createCamera, screenToTile } from "./render/camera";
import { CanvasRenderer } from "./render/canvasRenderer";
import { ThreeTacticalScene } from "./render/threeTacticalScene";
import type { GameCommand, TilePoint } from "./shared/commands";
import { DEFAULT_INPUT_DELAY_TICKS, MAP_ID, SIM_TICK_MS } from "./shared/constants";
import type { EntityId, PlayerId } from "./shared/ids";
import { commandSequence, entityId, playerId, tick } from "./shared/ids";
import { planAiCommands, type AiDifficulty } from "./sim/ai";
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
  <section class="home-screen" id="home-screen">
    <canvas id="home-holo" class="home-holo"></canvas>
    <div class="home-content">
      <div class="home-kicker">Local-first deterministic RTS</div>
      <h1>Sunforge Command</h1>
      <p>Build a powered base, harvest ember ore, command original asymmetric factions, and break the enemy under fog of war.</p>
      <div class="home-actions">
        <button id="start-skirmish" type="button">Start Skirmish</button>
        <button id="open-home-settings" type="button">Settings</button>
      </div>
      <div class="home-stats">
        <span>64 x 44 tactical map</span>
        <span>25 Hz lockstep sim</span>
        <span>LAN-ready relay</span>
      </div>
    </div>
  </section>

  <div class="shell is-hidden" id="game-shell">
    <div class="viewport">
      <canvas id="game-3d" class="holo-canvas"></canvas>
      <canvas id="game"></canvas>
      <div class="topbar">
        <input id="lan-url" value="ws://localhost:8787" aria-label="LAN WebSocket URL" />
        <button id="lan-connect" type="button">Connect LAN</button>
        <button id="open-game-settings" type="button">Settings</button>
        <button id="mute" type="button">Mute</button>
      </div>
    </div>
    <aside class="sidebar" id="sidebar"></aside>
  </div>

  <section class="settings-screen is-hidden" id="settings-screen" aria-label="Settings">
    <div class="settings-panel">
      <div class="section-row">
        <div>
          <div class="home-kicker">Command Options</div>
          <h2>Settings</h2>
        </div>
        <button id="close-settings" type="button">Close</button>
      </div>
      <div class="settings-tabs" role="tablist" aria-label="Settings pages">
        <button id="settings-tab-gameplay" class="is-active" type="button">Gameplay</button>
        <button id="settings-tab-manual" type="button">Manual</button>
      </div>
      <div id="settings-page-gameplay" class="settings-page">
        <label>
          <span>AI Difficulty</span>
          <select id="setting-difficulty">
            <option value="easy">Easy</option>
            <option value="normal" selected>Normal</option>
            <option value="hard">Hard</option>
          </select>
        </label>
        <label>
          <span>Visual Scale</span>
          <select id="setting-scale">
            <option value="34">Strategic</option>
            <option value="40" selected>High Detail</option>
            <option value="46">Cinematic</option>
          </select>
        </label>
        <label>
          <span>Audio Volume</span>
          <input id="setting-volume" type="range" min="0" max="100" value="18" />
        </label>
        <label class="check-row">
          <input id="setting-muted" type="checkbox" />
          <span>Mute placeholder audio</span>
        </label>
        <button id="restart-skirmish" type="button">Restart Skirmish</button>
      </div>
      <div id="settings-page-manual" class="settings-page manual-page is-hidden">
        <h3>Field Manual</h3>
        <p><strong>Objective:</strong> destroy the enemy base while preserving your own economy, production, and power network. Sunforge Command is deterministic and command-driven: every action you issue becomes a scheduled command in the simulation.</p>
        <h4>Quick Start</h4>
        <ol>
          <li>Press <strong>Start Skirmish</strong> from the home screen.</li>
          <li>Use your starting harvester to generate credits automatically. Keep refineries alive and add more harvesters when you can.</li>
          <li>Queue power, production, defenses, and tech from the right command panel.</li>
          <li>Select units with click or drag-select, then right-click terrain to move or enemies to attack.</li>
          <li>Build a vehicle force, scout through fog, charge a superweapon, and destroy all enemy structures.</li>
        </ol>
        <h4>Controls</h4>
        <ul>
          <li><strong>WASD / edge scroll:</strong> pan the battlefield camera.</li>
          <li><strong>Left click:</strong> select a unit or structure.</li>
          <li><strong>Drag left mouse:</strong> box-select owned mobile units.</li>
          <li><strong>Double click:</strong> select all visible owned units or structures of the same type on screen.</li>
          <li><strong>Right click terrain:</strong> move selected mobile units.</li>
          <li><strong>Right click enemy:</strong> attack selected target.</li>
          <li><strong>Shift + right click:</strong> queue a waypoint.</li>
          <li><strong>A:</strong> enter attack-move targeting mode.</li>
          <li><strong>S:</strong> stop selected units.</li>
          <li><strong>Ctrl + 1-9:</strong> save a control group.</li>
          <li><strong>1-9:</strong> recall a control group.</li>
        </ul>
        <h4>Economy</h4>
        <p>Credits come from ember ore. Harvesters search for ore, mine until full, return to a refinery, deposit credits, and resume work. Ore fields deplete and slowly regrow. Protect harvesters first; a base without income loses the long game.</p>
        <h4>Power</h4>
        <p>Buildings either produce or consume power. Low power slows construction and production, stalls superweapon charging, and weakens your command network. Keep a power surplus before teching or placing heavy defenses.</p>
        <h4>Building and Tech</h4>
        <p>Structures must be placed near owned completed buildings and on buildable terrain. Refineries unlock harvesting scale, barracks/den structures train infantry, factories produce vehicles, and advanced structures unlock defenses and superweapons.</p>
        <h4>Combat</h4>
        <p>Damage is governed by an armor-versus-warhead matrix. Small arms punish infantry but struggle against heavy vehicles; explosive and thermal weapons perform better against structures and clustered targets. Use mixed armies instead of one-unit spam.</p>
        <h4>Fog of War</h4>
        <p>Black shroud is unexplored, darkened terrain is explored but not currently visible, and clear terrain is inside active vision. Enemy units under fog cannot be targeted directly. Scouts and forward structures increase your tactical awareness.</p>
        <h4>Superweapons</h4>
        <p>Each faction has a unique superweapon structure. It charges over time, pauses under low power, announces readiness, fires at a selected target, and then resets. Use offensive strikes to break production clusters or defensive utility to stabilize a losing fight.</p>
        <h4>Settings</h4>
        <ul>
          <li><strong>AI Difficulty:</strong> adjusts AI planning cadence, queue pressure, wave timing, and aggressiveness.</li>
          <li><strong>Visual Scale:</strong> changes tactical zoom density. Strategic shows more map; Cinematic enlarges units and structures.</li>
          <li><strong>Audio Volume:</strong> controls placeholder SFX/announcer cues.</li>
          <li><strong>Mute:</strong> disables all placeholder audio cues.</li>
          <li><strong>Restart Skirmish:</strong> resets the match with the currently selected settings.</li>
        </ul>
        <h4>LAN Hosting</h4>
        <p>Run <code>pnpm build</code> and <code>pnpm serve:lan</code>. Other machines on the same network can open the host URL and connect to the relay using the WebSocket address shown in the top command bar.</p>
        <h4>Performance Notes</h4>
        <p>The sim runs at a fixed 25 Hz and the presentation renders independently. The 3D layer is cosmetic and nondeterministic; it does not affect combat, economy, pathfinding, replay hashes, or multiplayer sync.</p>
      </div>
    </div>
  </section>
`;

const gameShell = document.querySelector<HTMLElement>("#game-shell")!;
const homeScreen = document.querySelector<HTMLElement>("#home-screen")!;
const settingsScreen = document.querySelector<HTMLElement>("#settings-screen")!;
const homeHoloCanvas = document.querySelector<HTMLCanvasElement>("#home-holo")!;
const gameHoloCanvas = document.querySelector<HTMLCanvasElement>("#game-3d")!;
const canvas = document.querySelector<HTMLCanvasElement>("#game")!;
const viewport = document.querySelector<HTMLElement>(".viewport")!;
const sidebar = document.querySelector<HTMLElement>("#sidebar")!;
const lanUrl = document.querySelector<HTMLInputElement>("#lan-url")!;
const lanConnect = document.querySelector<HTMLButtonElement>("#lan-connect")!;
const muteButton = document.querySelector<HTMLButtonElement>("#mute")!;
const startSkirmish = document.querySelector<HTMLButtonElement>("#start-skirmish")!;
const openHomeSettings = document.querySelector<HTMLButtonElement>("#open-home-settings")!;
const openGameSettings = document.querySelector<HTMLButtonElement>("#open-game-settings")!;
const closeSettings = document.querySelector<HTMLButtonElement>("#close-settings")!;
const restartSkirmish = document.querySelector<HTMLButtonElement>("#restart-skirmish")!;
const difficultySelect = document.querySelector<HTMLSelectElement>("#setting-difficulty")!;
const scaleSelect = document.querySelector<HTMLSelectElement>("#setting-scale")!;
const volumeInput = document.querySelector<HTMLInputElement>("#setting-volume")!;
const mutedInput = document.querySelector<HTMLInputElement>("#setting-muted")!;
const settingsTabGameplay = document.querySelector<HTMLButtonElement>("#settings-tab-gameplay")!;
const settingsTabManual = document.querySelector<HTMLButtonElement>("#settings-tab-manual")!;
const settingsPageGameplay = document.querySelector<HTMLElement>("#settings-page-gameplay")!;
const settingsPageManual = document.querySelector<HTMLElement>("#settings-page-manual")!;

const localPlayer: PlayerId = playerId(0);
const aiPlayer: PlayerId = playerId(1);
let world: World = createWorld({ rawMap: maps[MAP_ID]!, rules, seed: 1_337_001 });
const renderer = new CanvasRenderer(canvas);
const homeHoloScene = new ThreeTacticalScene(homeHoloCanvas);
const gameHoloScene = new ThreeTacticalScene(gameHoloCanvas);
const camera = createCamera();
const audio = new PlaceholderAudio();

type GameSettings = {
  difficulty: AiDifficulty;
  tilePixels: number;
  volume: number;
  muted: boolean;
};

const settings: GameSettings = {
  difficulty: "normal",
  tilePixels: 40,
  volume: 0.18,
  muted: false
};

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
let gameStarted = false;

camera.x = 2;
camera.y = 2;
camera.tilePixels = settings.tilePixels;
audio.setVolume(settings.volume);
homeHoloScene.attachInteractiveSurface(homeScreen);
gameHoloScene.attachInteractiveSurface(viewport);

const applySettingsFromControls = (): void => {
  settings.difficulty = difficultySelect.value as AiDifficulty;
  settings.tilePixels = Number(scaleSelect.value);
  settings.volume = Number(volumeInput.value) / 100;
  settings.muted = mutedInput.checked;
  camera.tilePixels = settings.tilePixels;
  audio.setVolume(settings.volume);
  audio.setMuted(settings.muted);
  muted = settings.muted;
  muteButton.textContent = muted ? "Unmute" : "Mute";
};

const resetGame = (): void => {
  world = createWorld({ rawMap: maps[MAP_ID]!, rules, seed: 1_337_001 });
  commandBuffer = [];
  localSequence = 1;
  aiSequence = 1_000_000;
  selected = [];
  controlGroups = {};
  attackMoveMode = false;
  placeMode = undefined;
  superweaponEntity = undefined;
  hoverTile = { x: 0, y: 0 };
  dragStart = undefined;
  dragEnd = undefined;
  accumulator = 0;
  camera.x = 2;
  camera.y = 2;
  camera.tilePixels = settings.tilePixels;
  sidebarDirty = true;
};

const showSettings = (): void => {
  settingsScreen.classList.remove("is-hidden");
};

const hideSettings = (): void => {
  settingsScreen.classList.add("is-hidden");
};

const setSettingsPage = (page: "gameplay" | "manual"): void => {
  const manual = page === "manual";
  settingsTabGameplay.classList.toggle("is-active", !manual);
  settingsTabManual.classList.toggle("is-active", manual);
  settingsPageGameplay.classList.toggle("is-hidden", manual);
  settingsPageManual.classList.toggle("is-hidden", !manual);
};

const startGame = (): void => {
  applySettingsFromControls();
  resetGame();
  gameStarted = true;
  homeScreen.classList.add("is-hidden");
  gameShell.classList.remove("is-hidden");
  hideSettings();
  renderer.resize();
  gameHoloScene.resize();
  updateSidebar();
};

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
  settings.muted = muted;
  mutedInput.checked = muted;
  audio.setMuted(muted);
  muteButton.textContent = muted ? "Unmute" : "Mute";
});

startSkirmish.addEventListener("click", startGame);
openHomeSettings.addEventListener("click", showSettings);
openGameSettings.addEventListener("click", showSettings);
settingsTabGameplay.addEventListener("click", () => setSettingsPage("gameplay"));
settingsTabManual.addEventListener("click", () => setSettingsPage("manual"));
closeSettings.addEventListener("click", () => {
  applySettingsFromControls();
  hideSettings();
});
restartSkirmish.addEventListener("click", () => {
  applySettingsFromControls();
  resetGame();
  gameStarted = true;
  homeScreen.classList.add("is-hidden");
  gameShell.classList.remove("is-hidden");
  hideSettings();
  renderer.resize();
  gameHoloScene.resize();
  updateSidebar();
});
difficultySelect.addEventListener("change", applySettingsFromControls);
scaleSelect.addEventListener("change", applySettingsFromControls);
volumeInput.addEventListener("input", applySettingsFromControls);
mutedInput.addEventListener("change", applySettingsFromControls);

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
    settings.difficulty,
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
  if (!gameStarted) {
    homeHoloScene.render(world, camera, [], now);
    requestAnimationFrame(frame);
    return;
  }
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
    attackMove: attackMoveMode || superweaponEntity !== undefined,
    timeMs: now
  });
  gameHoloScene.render(world, camera, selected, now);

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

window.addEventListener("resize", () => {
  renderer.resize();
  homeHoloScene.resize();
  gameHoloScene.resize();
});
renderer.resize();
homeHoloScene.resize();
gameHoloScene.resize();
updateSidebar();
requestAnimationFrame(frame);
