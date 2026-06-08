# Sunforge Command

A local-first browser RTS built with TypeScript, Vite, Canvas2D, a deterministic fixed-tick simulation, original placeholder assets, skirmish AI, replay tests, and a small Node/WebSocket LAN host.

All names, art, audio cues, and lore are original placeholders. The current visual pass uses a generated original command-table backdrop plus procedural Canvas2D unit, terrain, building, projectile, fog, minimap, and HUD rendering. The asset manifest remains swappable so real CC0/original art can replace placeholder art later.

## Run Locally

Install dependencies:

```bash
pnpm install
```

Start the local development client:

```bash
pnpm dev
```

Open the printed local URL, usually:

```text
http://localhost:5173
```

The app now opens to a home screen where you can choose settings before starting a skirmish. Settings are also available in-game from the top command bar, including a detailed Manual page with controls, economy, power, combat, fog, superweapons, LAN hosting, and troubleshooting guidance.

Build the production client and server:

```bash
pnpm build
```

Serve the built local single-player client:

```bash
pnpm serve:local
```

Host a LAN game server and static client:

```bash
pnpm serve:lan
```

Other machines on the same LAN can open `http://HOST_IP:4173` and connect to the WebSocket relay at `ws://HOST_IP:8787`.

## Controls

- WASD or edge-scroll: pan camera.
- Left click: select one unit/building.
- Drag: box select.
- Double click: select all visible units of the same type on screen.
- Right click terrain: move selected units.
- Right click enemy: attack selected target.
- A: attack-move mode.
- S: stop selected units.
- Ctrl+1..9: set control group.
- 1..9: recall control group.
- Shift + right click: queue waypoint.
- Sidebar buttons: queue buildings/units, place ready structures, fire superweapons.

## Visuals

The current build includes a larger 64 x 44 map, a real Three.js animated 3D tactical layer, animated water and ore fields, pulsing powered structures, unit idle motion, projectile glow, tactical scanlines, a modern command HUD, a settings/manual screen, and a generated original command-table backdrop.

## Gameplay Loop

Harvesters mine ember ore, return it to refineries, and fund base construction. Buildings consume or produce power. Low power slows production, disables radar-style minimap visibility, and stalls superweapon charging. Producers train tech-gated units. Units fight through an armor-vs-warhead damage matrix under fog of war. Destroy the enemy base to win.

## Add a New Unit

1. Add or reuse a weapon in `src/data/rules.ts`.
2. Add a unit entry in `src/data/rules.ts`.
3. Add the unit ID to a faction roster.
4. Add an asset manifest entry in `src/assets/manifest.ts`.
5. Add a sidebar button in `src/ui/sidebar.ts` if it should be player-buildable.
6. Run:

```bash
pnpm test
pnpm test:determinism
pnpm build
```

## Quality Gates

```bash
pnpm lint
pnpm test
pnpm test:determinism
pnpm test:perf
pnpm build
```

The deterministic sim avoids DOM, rendering, wall-clock time, `Math.random`, and uncontrolled floats. Replays store seed, map ID, commands, and tick hashes.
