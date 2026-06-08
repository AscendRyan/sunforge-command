# ARCHITECTURE.md

## 1. Product Goal

Build a complete, locally hostable, browser-based RTS inspired by late-90s and early-2000s base-building RTS mechanics while using only original names, lore, art, audio, and placeholder assets.

The game is local-first. A player must be able to run it on their own machine without cloud services, accounts, remote matchmaking, or proprietary backend infrastructure. Single-player skirmish runs through the local Vite client during development and from the built static client in production. LAN multiplayer runs through a small local Node/WebSocket host that relays deterministic lockstep commands.

The game must support:

- Two asymmetric original factions.
- Ore harvesting, base construction, power management, production, tech trees, fog of war, combat, superweapons, skirmish AI, replay, and LAN lockstep multiplayer.
- Deterministic simulation suitable for headless tests, AI, replay verification, and multiplayer.
- Canvas2D rendering behind a renderer interface so a WebGL/Pixi backend can be swapped in later.

Implementation proceeds by milestone. No code milestone should advance while tests, determinism replay, or performance checks are failing.

## 2. Local Hosting Requirement

The shipped game must be usable as a locally hosted RTS game.

Required local run modes:

- `pnpm dev`: starts a local development client for skirmish play and feature testing.
- `pnpm build`: emits a static browser client plus the Node LAN server bundle.
- `pnpm serve:local`: serves the built single-player client on `localhost`.
- `pnpm serve:lan`: serves the built client and starts the WebSocket lockstep server on a LAN-visible host/port.

Local hosting rules:

- No cloud service is required for skirmish, replay playback, LAN hosting, or LAN joining.
- The host machine can also be a player.
- Other machines join by entering the host IP and port.
- The server only handles lobby, command relay, tick acknowledgement, hash exchange, lag pause/resume, and desync reporting.
- Save files, replay files, rules data, maps, and placeholder assets are local files.
- Any future online matchmaking, NAT traversal, or account service is optional and out of scope for MVP.

## 3. Non-Negotiable Boundaries

### Simulation Core

Location: `src/sim`

The simulation is authoritative and deterministic. It contains no browser, rendering, audio, input device, or wall-clock dependencies.

Forbidden in `src/sim`:

- DOM and Canvas APIs.
- `Date.now()`, `performance.now()`, timers, or real-world time.
- `Math.random()`.
- Uncontrolled floating-point simulation quantities.
- Iteration whose outcome depends on JS object or `Map` insertion order.
- Direct mutation from presentation or networking layers.

Allowed in `src/sim`:

- Integer and fixed-point arithmetic.
- A single seeded deterministic PRNG.
- Typed data loaded through validation.
- Pure-ish systems that mutate only the explicit ECS world state passed to them.
- Stable sorted entity processing.
- Headless execution in Vitest, replay tools, AI planning, and CI.

### Presentation Layer

Locations: `src/render`, `src/ui`, `src/assets`

The presentation layer may be nondeterministic. It renders snapshots, interpolates between simulation ticks, captures input, plays audio, and submits commands.

It must never directly mutate simulation state. User input becomes commands scheduled for future ticks.

### Networking Layer

Locations: `src/net`, `server`

The server relays timestamped commands and lobby messages. It does not stream authoritative world state. Every client runs the same deterministic simulation from the same seed, map, rules version, and command stream.

## 4. Proposed Project Structure

```text
/src
  /sim
    /ecs
    /math
    /systems
    /rules
    /map
    /replay
    /ai
  /render
    Renderer.ts
    Canvas2DRenderer.ts
    Camera.ts
    Interpolation.ts
  /net
    LockstepClient.ts
    CommandBuffer.ts
    LobbyClient.ts
    DesyncReporter.ts
  /ui
    Hud.ts
    Sidebar.ts
    Minimap.ts
    SelectionPanel.ts
    Menus.ts
  /data
    factions.ts
    units.ts
    buildings.ts
    weapons.ts
    warheads.ts
    armorMatrix.ts
    techTree.ts
  /assets
    manifest.ts
    placeholderAudio.ts
    placeholderSprites.ts
  /shared
    commands.ts
    schemas.ts
    constants.ts
    ids.ts
/server
  index.ts
  lobby.ts
  lockstepRoom.ts
/maps
  basin-ridge.json
/tests
  sim
  determinism
  replay
  perf
index.html
vite.config.ts
vitest.config.ts
eslint.config.js
README.md
ARCHITECTURE.md
```

The first implementation pass can keep folders small, but this boundary should be enforced from M0 onward.

## 5. Runtime Model

### Tick Rates

- Simulation tick: 25 Hz, one fixed tick every 40 ms.
- Render target: 60 FPS.
- Network lockstep input delay: default 3 ticks, configurable between 2 and 4 ticks.

The client render loop maintains a presentation accumulator. The simulation only advances by whole ticks. Render interpolation uses the two most recent sim snapshots or derived render state and never feeds back into sim.

### Game Startup Inputs

Every deterministic game starts from:

- Ruleset version hash.
- Map ID and map content hash.
- Seed.
- Slot configuration.
- Initial faction choices.
- Command stream.

These values are included in replay files and multiplayer start packets.

## 6. ECS Design

Entities are numeric IDs allocated monotonically from the deterministic world state.

Component stores are plain data containers keyed by entity ID. Systems process stable sorted ID arrays, not insertion-ordered collections.

Initial component set:

- `OwnerComponent`: player/faction ownership.
- `TransformComponent`: fixed-point position, tile position, facing.
- `FootprintComponent`: tile occupancy size.
- `HealthComponent`: current/max HP, armor type.
- `VisionComponent`: sight radius.
- `SelectableComponent`: selection metadata.
- `MobileComponent`: speed, turn rate, collision radius.
- `PathComponent`: path nodes, current waypoint, command queue.
- `WeaponComponent`: weapon IDs, cooldown ticks, target.
- `ProjectileComponent`: source, target/position, warhead, speed, lifetime.
- `ResourceNodeComponent`: ore amount, regrowth timer.
- `HarvesterComponent`: capacity, carried amount, harvesting/depositing state.
- `BuildingComponent`: build progress, online/offline state, repair/sell flags.
- `ProducerComponent`: queue, rally point, spawn exits.
- `PowerComponent`: power produced or consumed.
- `TechComponent`: prerequisites, tier unlocks.
- `SuperweaponComponent`: charge ticks, ready state, cooldown.
- `AiIntentComponent`: optional AI planning metadata, still command-driven.

Systems run in a fixed order each tick:

1. Command application.
2. Production/build progress.
3. Economy/harvesting.
4. Power state update.
5. Movement/path following.
6. Collision/pushing.
7. Vision/fog update.
8. Target acquisition.
9. Weapon firing.
10. Projectile movement/impact.
11. Damage/death/wreckage.
12. Superweapon charge/effects.
13. AI planning command emission for future ticks.
14. Cleanup.
15. State hash.

The exact system order becomes part of the determinism contract.

## 7. Determinism Strategy

### Fixed-Point Math

The sim uses integer fixed-point values:

- `TILE_SIZE = 256` sub-units.
- Positions, velocities, ranges, radii, projectile positions, and facing calculations use integer values.
- Rules data may be authored in human-friendly tile or second values, then converted to integer ticks/sub-units during rules validation.

No gameplay outcome depends on raw floating-point arithmetic.

### Time

The sim receives only integer tick numbers. Build times, cooldowns, harvesting durations, fog updates, projectile lifetimes, superweapon charges, and AI decision intervals are stored as ticks.

### Randomness

All randomness is produced by one deterministic PRNG stored in world state. Proposed PRNG: xorshift128 or Mulberry32 with explicit integer state.

The sim API exposes `nextRandom(world.rng)` only through controlled helpers. Tests will scan `src/sim` for forbidden `Math.random`.

### Entity Ordering

All systems process entity IDs in ascending numeric order unless a system defines another stable order. If distance ties occur, tie-breakers use:

1. Lower cost.
2. Lower heuristic.
3. Lower tile Y.
4. Lower tile X.
5. Lower entity ID.

This applies to pathfinding, target acquisition, collision resolution, spawn exits, and damage application.

### Maps and Object Shapes

Simulation outcome must not depend on object key order. Rules and maps are validated into stable arrays and numeric IDs during load.

### Trig and Facing

Facing uses discrete integer facings, initially 32 or 64 directions. Sin/cos and atan2 are lookup-table based. Projectile and turret math uses those tables rather than runtime trig for gameplay outcomes.

### Pathfinding

A* uses deterministic neighbor order:

1. North.
2. East.
3. South.
4. West.
5. Diagonals only if enabled per movement type, in a fixed order.

The open set uses a deterministic priority queue with stable tie-breaks. Path cache entries include map version and occupancy class.

### Hashing

Every tick computes a state hash from relevant deterministic state:

- Tick number.
- Player credits, power, tech, alerts that affect gameplay.
- PRNG state.
- Entity IDs and component values.
- Tile resource amounts and fog state.
- Active commands already applied or queued in deterministic buffers.

Hashing serializes fields in stable schema order. Presentation-only state is excluded.

Desync reports include:

- Tick.
- Local hash.
- Remote hash.
- First diverging entity or player state when available.
- Recent command window.

### Guardrails

CI and local checks include:

- ESLint rule or script to reject forbidden APIs in `src/sim`.
- TypeScript strict mode.
- `no-explicit-any`, with an additional check that `src/sim` contains no `any`.
- Replay determinism test that runs the same command stream twice and compares per-tick hashes.
- Replay load/save test that records `{ seed, mapId, rulesHash, commands }`, replays it, and asserts identical hashes.

## 8. Command Model

All player, AI, and network actions enter the simulation as commands.

Command envelope:

```ts
type CommandEnvelope = {
  readonly playerId: PlayerId;
  readonly executeTick: Tick;
  readonly sequence: CommandSequence;
  readonly command: GameCommand;
};
```

Command families:

- Select is presentation-only and is not part of sim.
- Move.
- Attack target.
- Attack move.
- Stop.
- Set stance.
- Queue production.
- Place building.
- Cancel production.
- Sell building.
- Repair toggle.
- Set rally point.
- Fire superweapon.
- AI-issued strategic commands.

Commands are validated at execution time against current sim state. Invalid commands fail deterministically and may emit a player-facing alert through a sim event queue.

## 9. Lockstep Multiplayer

### Server Responsibilities

The Node `ws` server handles:

- LAN room creation and discovery through manual host IP/port entry.
- Lobby slot assignment: human, AI, closed.
- Map, seed, rules hash, and faction selection.
- Ready/start.
- Command relay.
- Tick acknowledgements.
- Hash exchange.
- Lag pause/resume.
- Desync halt reports.

It does not simulate authoritative world state.

### Client Lockstep

Each client:

1. Captures local input as commands.
2. Schedules commands for `currentTick + inputDelay`.
3. Sends commands to server.
4. Buffers remote commands by execute tick.
5. Advances a tick only when required commands/acks are available.
6. Sends tick hash at a regular interval or every tick during debug.

If a client falls behind, other clients pause advancement at the lockstep barrier. Presentation can continue animating UI, but simulation is paused.

### AI in Multiplayer

AI players are assigned deterministic AI controllers. The controller emits commands through the same command interface. To avoid divergent AI, either:

- One designated deterministic owner emits AI commands and relays them like human commands, or
- Every client runs the same AI planning code and includes AI command hashes.

MVP choice: server assigns AI ownership to the host client. Host-generated AI commands are relayed to all clients. AI does not inspect presentation-only data.

## 10. Replay System

Replay file contents:

```json
{
  "version": 1,
  "rulesHash": "...",
  "mapId": "basin-ridge",
  "mapHash": "...",
  "seed": 123456789,
  "slots": [],
  "commands": [],
  "tickHashes": []
}
```

Replay uses the same headless simulation entry point as tests and multiplayer.

Replay modes:

- Record live game command stream.
- Headless verification against stored hashes.
- Visual playback through the presentation layer.

The determinism harness should land in M0 and remain mandatory thereafter.

## 11. Data-Driven Rules

Rules live in `src/data` and are validated into sim-ready rules in `src/sim/rules`.

Author-facing files:

- `factions.ts`
- `units.ts`
- `buildings.ts`
- `weapons.ts`
- `warheads.ts`
- `armorMatrix.ts`
- `techTree.ts`

Rules define stable string IDs, but the sim converts them to numeric IDs at load time.

Example rule concepts:

- Armor types: infantry, light_vehicle, heavy_vehicle, aircraft, structure_light, structure_heavy, resource, projectile.
- Warhead types: small_arms, kinetic, explosive, thermal, piercing, siege, superweapon, utility.
- Damage matrix: explicit multiplier table for every armor/warhead pair.
- Units: cost, build time, prerequisite IDs, producer type, footprint, speed, HP, armor, weapon IDs, sight radius.
- Buildings: cost, build time, footprint, power, tech unlocks, producer capabilities, superweapon capability.
- Factions: available unit/building IDs, UI color, announcer set, starting units/buildings.

Adding a unit should require data changes only unless it needs a brand-new mechanic. README will document the path:

1. Add weapon/warhead if needed.
2. Add unit rule.
3. Add faction availability.
4. Add placeholder asset manifest entry.
5. Add build button metadata.
6. Run validation, tests, and determinism replay.

## 12. Original Factions for MVP

Final names can still change before implementation, but the MVP should use original placeholder lore and IDs from the start.

### Helioforge Compact

Theme: disciplined industrial solar-tech faction with sturdy vehicles, reliable power, and direct-fire weapons.

Signature traits:

- Stronger power economy.
- Durable vehicles.
- Slower scouting and tech transitions.
- Unique defense: Prism Bastion placeholder name should be avoided if it risks genre similarity; proposed original name: `Dawnspire Battery`.
- Superweapon: `Sunlance Array`, an offensive orbital thermal strike.

### Mirelight Union

Theme: adaptive field-engineering faction with mobile defenses, disruption tools, and efficient infantry.

Signature traits:

- Cheaper expansion.
- Faster infantry and scouts.
- Less durable heavy armor.
- Unique defense: `Murmur Node`, a short-range disabling pulse tower.
- Superweapon: `Aegis Bloom`, a defensive/utility shield and repair field.

These names are original working names and should be kept separate from any reference IP.

## 13. Map and Terrain

Map format: JSON validated at load.

Map data:

- Width and height.
- Terrain tile IDs.
- Passability per movement class.
- Buildability.
- Initial ore amount per tile.
- Ore regrowth rules.
- Starting locations.
- Neutral objects or blockers.
- Optional metadata for minimap colors and preview.

The sim converts map data into stable arrays:

- `terrain[tileIndex]`
- `occupancy[tileIndex]`
- `ore[tileIndex]`
- `buildable[tileIndex]`
- `visibility[playerId][tileIndex]`

Tile index is `y * width + x`.

## 14. Core Systems

### Economy

Harvesters:

1. Path to known ore tile.
2. Harvest until cargo full or tile depleted.
3. Return to nearest valid refinery.
4. Deposit credits.
5. Resume assigned ore field.

Ore regrowth occurs on deterministic tick intervals. Harvester target selection tie-breaks by distance, tile Y, tile X.

### Power

Each player has:

- Power produced.
- Power consumed.
- Low-power ratio.

Low power affects:

- Production/build speed.
- Radar/minimap active state.
- Superweapon charge.
- Some defensive structures.

The sim exposes power state to UI; UI does not compute power effects.

### Base Building

Placement validates:

- Player ownership.
- Rules prerequisites.
- Terrain buildability.
- Footprint occupancy.
- Build radius from owned eligible structures.
- Power and cost are not required for placement validity unless the command spends credits.

Building placement and sell/repair are command-driven.

### Production

Production queues live on producer buildings. Progress is in ticks and scales deterministically under low power.

Spawn logic:

- Uses producer exit points in stable order.
- Picks the first valid exit tile by deterministic tie-break.
- If blocked, production can finish but spawn waits in a ready state.
- Rally point creates a move command after spawn.

### Movement

Movement combines:

- Tile A* for route planning.
- Fixed-point per-tick movement.
- Deterministic collision/pushing by entity ID.
- Unit footprint classes for infantry and vehicles.

Group movement starts with shared goals and per-unit offsets. Advanced flow fields are optional after M2 if needed for performance.

### Combat

Combat rules:

- Target acquisition is deterministic and range-based.
- Weapons have range, cooldown, projectile type, damage, warhead, and priority.
- Damage uses armor matrix multipliers from data.
- Projectile types: instant-hit, ballistic, homing.
- Area damage applies in stable entity ID order.
- Death produces deterministic wreckage/corpse entities where configured.

### Fog of War

Fog states:

- 0: unexplored shroud.
- 1: explored but not visible.
- 2: currently visible.

Visibility is recomputed from owned units/buildings. The sim owns fog state because it affects target validity, AI, and minimap/radar behavior.

### Superweapons

Superweapons are structures with:

- Long charge timer.
- Low-power stall.
- Ready state.
- Target command validation.
- Large deterministic effect.
- Reset to recharge after firing.

MVP includes one offensive and one defensive/utility superweapon.

### Skirmish AI

AI is deterministic and command-driven.

Difficulty knobs:

- Decision interval.
- Build-order flexibility.
- Attack wave size.
- Retreat threshold.
- Scout frequency.
- Expansion timing.
- Maximum simultaneous production goals.

The AI may use sim-visible information and documented difficulty modifiers. It should not inspect hidden enemy state except through explicit difficulty settings if later allowed. MVP goal is no hidden-state cheats.

## 15. Rendering and UI

### Renderer Interface

The renderer consumes read-only render snapshots.

Initial interface:

- `beginFrame`.
- `drawTerrain`.
- `drawResources`.
- `drawEntities`.
- `drawProjectiles`.
- `drawFog`.
- `drawSelection`.
- `drawPlacementPreview`.
- `drawUiOverlays`.
- `endFrame`.

Canvas2D is the first backend. All placeholder art is manifest-driven.

### Asset Manifest

Assets are referenced by stable IDs:

- Sprite IDs.
- Audio cue IDs.
- Announcer line IDs.
- Faction UI color IDs.

Placeholder assets use colored primitives and generated/simple audio stubs. Real CC0/original art can replace manifest entries without changing sim logic.

### Input

Input capture is presentation-side:

- Edge scroll and WASD pan.
- Box selection.
- Click selection.
- Double-click select all of type on screen.
- Control groups.
- Shift waypoint queueing.
- Attack-move.
- Stop.
- Guard/hold stance.
- Build placement.
- Superweapon targeting.

Input becomes commands only when it should affect simulation.

## 16. Testing and Gates

### Unit Tests

Required test categories:

- Damage matrix.
- Economy math.
- Pathfinding correctness.
- Fog reveal/re-shroud.
- Tech-tree gating.
- Placement/build-radius validation.
- Power low-power production scaling.
- Command validation.

### Determinism Tests

Required:

- Same scripted command sequence run twice gives identical per-tick hashes.
- Replay record/playback gives identical per-tick hashes.
- Multiplayer-style command delay buffer gives same final hash as direct scheduled commands.
- Forbidden API scan for `src/sim`.

### Performance Tests

Required:

- Spawn 300+ units.
- Run fixed number of sim ticks headlessly.
- Assert sim tick budget.
- Optional browser render smoke test after Canvas2D lands.

Performance thresholds should start realistic and tighten as systems mature.

## 17. Build and Run Targets

Expected commands after scaffolding:

```bash
pnpm install
pnpm dev
pnpm test
pnpm test:determinism
pnpm test:perf
pnpm build
pnpm serve:local
pnpm serve:lan
```

`pnpm dev` launches a playable local client once M1 is in place.

`pnpm serve:local` serves the production build for local single-player skirmish and replay playback.

`pnpm serve:lan` starts the static client and WebSocket lockstep server for LAN games once M11 is in place.

## 18. Milestone Plan

### M0 - Foundation

Deliver:

- Vite, TypeScript strict, pnpm, ESLint, Prettier, Vitest.
- Headless sim entry point.
- Fixed tick loop.
- Seeded PRNG.
- Fixed-point helpers.
- ECS skeleton.
- State hashing.
- Replay data shape.
- Determinism harness.
- Forbidden API guard for `src/sim`.

Exit gate:

- Unit tests pass.
- Determinism harness passes.
- Replay record/playback passes on a trivial command stream.
- `src/sim` has no `any`, no forbidden APIs.

### M1 - Renderer, Camera, Map, Input

Deliver:

- Canvas2D renderer behind `Renderer`.
- Camera pan, zoom constraints if needed, edge-scroll, WASD.
- Tilemap rendering.
- Selection model.
- Box select and click select.
- Control groups.
- Presentation-to-command bridge.

Exit gate:

- Client launches with map and selectable entities.
- Headless sim tests still pass.
- Render smoke test confirms nonblank canvas.

### M2 - ECS Spawning, A* Movement, Local Avoidance

Deliver:

- Unit spawning.
- A* grid pathfinding.
- Movement system.
- Deterministic local collision/pushing.
- Waypoint queues.
- Stop command.

Exit gate:

- Units move to clicked destinations.
- Pathfinding tests pass.
- Determinism replay with movement passes.
- 300-unit movement perf check passes baseline.

### M3 - Economy

Deliver:

- Ore tiles.
- Harvester state machine.
- Refinery deposit.
- Credits.
- Ore depletion and regrowth.
- Multiple harvesters/refineries.

Exit gate:

- Player can harvest and gain credits.
- Economy tests pass.
- Replay with harvesting passes.

### M4 - Power and Base Building

Deliver:

- Power producers/consumers.
- Low-power penalties.
- Construction yard.
- Placement validation.
- Build radius.
- Sell and repair.
- Sidebar structure queue basics.

Exit gate:

- Player can place valid buildings under build-radius rules.
- Low power slows/stalls affected systems.
- Placement and power tests pass.

### M5 - Production and Tech Tree

Deliver:

- Per-producer queues.
- Infantry and vehicle producers.
- Prerequisites.
- Tech unlocks.
- Rally points.
- Spawn/exit blocking behavior.

Exit gate:

- Player can produce tech-gated units.
- Tech-tree tests pass.
- Replay with production passes.

### M6 - Combat

Deliver:

- Weapons and cooldowns.
- Armor matrix damage.
- Target acquisition.
- Instant-hit, ballistic, and homing projectiles as needed.
- Area damage.
- Death and wreckage.
- Attack, attack-move, guard/hold stance.

Exit gate:

- Units fight with meaningful armor interactions.
- Damage matrix tests pass.
- Combat replay determinism passes.

### M7 - Fog of War and Minimap

Deliver:

- Shroud/explored/visible states.
- Vision from units/buildings.
- Target restrictions under fog.
- Minimap rendering.
- Radar disabled under low power.

Exit gate:

- Fog reveal/re-shroud works.
- Minimap reflects fog and radar state.
- Fog tests pass.

### M8 - Skirmish AI

Deliver:

- Three difficulty profiles.
- Economy bootstrap.
- Build order and tech progression.
- Scouting.
- Defense.
- Attack waves.
- Retreat behavior.
- AI emits commands through the same interface.

Exit gate:

- Human can play a skirmish against AI.
- AI determinism replay passes.
- Difficulty knobs documented.

### M9 - HUD, Audio, Alerts

Deliver:

- Credits and power UI.
- Sidebar tabs.
- Selection panel.
- Queue progress and ready-to-place flash.
- Alerts and announcer line routing.
- SFX/music/announcer buses.
- Volume settings.
- Original placeholder audio only.

Exit gate:

- Full basic UX loop is playable.
- Audio can be muted and adjusted.
- Alerts are driven by sim events where gameplay-relevant.

### M10 - Factions and Superweapons

Deliver:

- Final MVP faction rosters.
- Unique defensive structure per faction.
- Unique superweapon per faction.
- Tech tiers and faction availability.
- Balance pass for skirmish viability.

Exit gate:

- Both factions play distinctly.
- Superweapons charge, fire, reset, and stall under low power.
- Superweapon replay determinism passes.

### M11 - LAN Lobby, Lockstep Multiplayer, Replay Playback

Deliver:

- Node `ws` server.
- Local static file hosting for the built client.
- Lobby create/join.
- Slot/faction/map selection.
- Ready/start.
- Command relay.
- Tick ack barrier.
- Hash comparison.
- Lag pause/resume.
- Desync halt UI.
- Replay visual playback.

Exit gate:

- Two clients on LAN can play 1v1.
- A second machine can load the client from the host machine and join by IP/port.
- Matching per-tick hashes verified.
- Replay from multiplayer plays back identically.

### M12 - Save/Load, Settings, Balance, Final README

Deliver:

- Single-player save/load.
- Settings menu.
- Controls reference.
- LAN hosting docs.
- Add-new-unit data guide.
- Balance pass.
- Final smoke tests.

Exit gate:

- Definition of Done satisfied.
- README documents all commands and gameplay controls.
- Tests, determinism, replay, perf, build all pass.

## 19. Approval Gate

Implementation should not begin until this architecture is approved or revised.

The highest-risk decisions to confirm before M0:

- Simulation tick rate: proposed 25 Hz.
- Fixed-point scale: proposed 256 sub-units per tile.
- AI multiplayer ownership: proposed host-owned AI command emission for MVP.
- MVP faction working names: `Helioforge Compact` and `Mirelight Union`.
- Initial renderer: Canvas2D only, with a strict `Renderer` interface.
- Local hosting commands: proposed `pnpm serve:local` and `pnpm serve:lan`.
