import type { World } from "../sim/world";
import type { PlayerId } from "../shared/ids";

const numberId = (id: number): number => id;

export type SidebarAction =
  | { readonly type: "queueBuilding"; readonly id: string }
  | { readonly type: "placeReady"; readonly id: string }
  | { readonly type: "queueUnit"; readonly id: string }
  | { readonly type: "fireSuperweapon"; readonly id: string };

const pct = (remaining: number, total: number): number =>
  total <= 0 ? 0 : Math.max(0, Math.min(100, Math.round(((total - remaining) / total) * 100)));

export const renderSidebar = (
  root: HTMLElement,
  world: World,
  playerId: PlayerId,
  selectedText: string,
  onAction: (action: SidebarAction) => void
): void => {
  const player = world.players[numberId(playerId)]!;
  const faction = world.rules.factions.find((candidate) => candidate.id === player.faction)!;
  const netPower = player.powerProduced - player.powerConsumed;
  const powerClass = player.lowPower ? "danger" : "ok";
  const powerPct =
    player.powerProduced <= 0
      ? 0
      : Math.max(0, Math.min(100, Math.round((netPower / player.powerProduced) * 100)));
  const structureItem = player.structureQueue[0];
  const events = world.events
    .filter((event) => event.playerId === playerId)
    .slice(-4)
    .map((event) => `<div class="alert-line">${event.message}</div>`)
    .join("");

  root.innerHTML = `
    <div class="brand-panel">
      <div>
        <div class="brand-kicker">Local Skirmish</div>
        <div class="brand-title">Sunforge Command</div>
      </div>
      <div class="faction-mark" style="--faction:${faction.color}"></div>
    </div>

    <section class="hud-card faction-card">
      <div class="hud-title">${faction.name}</div>
      <div class="stat-grid">
        <div class="stat-card">
          <span>Credits</span>
          <strong>${player.credits}</strong>
        </div>
        <div class="stat-card ${powerClass}">
          <span>Power</span>
          <strong>${netPower}</strong>
        </div>
      </div>
      <div class="meter">
        <div class="meter-fill ${powerClass}" style="width:${powerPct}%"></div>
      </div>
      <div class="microcopy">Tick ${world.tick} / Hash ${world.currentHash}</div>
    </section>

    <section class="hud-card">
      <div class="section-row">
        <div class="hud-title">Construction</div>
        <div class="queue-count">${player.readyBuildings.length} ready</div>
      </div>
      <div data-kind="buildings"></div>
      ${
        structureItem === undefined
          ? `<div class="empty-state">Builder idle</div>`
          : `<div class="progress-row">
              <span>${world.ruleIndex.buildings[structureItem.id]?.name ?? structureItem.id}</span>
              <strong>${pct(structureItem.remainingTicks, structureItem.totalTicks)}%</strong>
              <div class="meter"><div class="meter-fill" style="width:${pct(
                structureItem.remainingTicks,
                structureItem.totalTicks
              )}%"></div></div>
            </div>`
      }
    </section>

    <section class="hud-card">
      <div class="section-row">
        <div class="hud-title">Production</div>
        <div class="queue-count">Units</div>
      </div>
      <div class="button-grid" data-kind="units"></div>
    </section>

    <section class="hud-card">
      <div class="section-row">
        <div class="hud-title">Superweapon</div>
        <div class="queue-count">Charge</div>
      </div>
      <div data-kind="super"></div>
    </section>

    <section class="hud-card">
      <div class="hud-title">Selection</div>
      <div class="selection-text">${selectedText}</div>
    </section>

    <section class="hud-card alerts">
      <div class="hud-title">Alerts</div>
      ${events || `<div class="empty-state">No active alerts</div>`}
    </section>
  `;

  const buildingGrid = root.querySelector<HTMLElement>('[data-kind="buildings"]')!;
  const readyGrid = document.createElement("div");
  readyGrid.className = "button-grid";
  for (const ready of player.readyBuildings) {
    const rule = world.ruleIndex.buildings[ready]!;
    readyGrid.appendChild(
      button(`Place ${rule.name}`, "Ready", () => onAction({ type: "placeReady", id: ready }), true)
    );
  }
  buildingGrid.appendChild(readyGrid);

  const buildGrid = document.createElement("div");
  buildGrid.className = "button-grid compact";
  for (const id of faction.buildings) {
    const rule = world.ruleIndex.buildings[id]!;
    if (rule.kind === "yard") {
      continue;
    }
    buildGrid.appendChild(
      button(rule.name, `${rule.cost}c / ${rule.power > 0 ? "+" : ""}${rule.power}p`, () =>
        onAction({ type: "queueBuilding", id })
      )
    );
  }
  buildingGrid.appendChild(buildGrid);

  const unitGrid = root.querySelector<HTMLElement>('[data-kind="units"]')!;
  for (const id of faction.units) {
    const rule = world.ruleIndex.units[id]!;
    unitGrid.appendChild(
      button(rule.name, `${rule.cost}c / ${rule.hp}hp`, () => onAction({ type: "queueUnit", id }))
    );
  }

  const superGrid = root.querySelector<HTMLElement>('[data-kind="super"]')!;
  let hasSuperweapon = false;
  for (const entity of world.entities) {
    const owner = world.components.owner[numberId(entity)];
    const superweapon = world.components.superweapon[numberId(entity)];
    if (owner?.playerId !== playerId || superweapon === undefined) {
      continue;
    }
    hasSuperweapon = true;
    const rule = world.rules.superweapons.find((candidate) => candidate.id === superweapon.superweaponId)!;
    const ready = superweapon.chargeTicks >= rule.chargeTicks;
    const charge = pct(rule.chargeTicks - superweapon.chargeTicks, rule.chargeTicks);
    const shell = document.createElement("div");
    shell.className = "super-card";
    shell.innerHTML = `
      <div class="section-row">
        <span>${rule.name}</span>
        <strong>${ready ? "READY" : `${charge}%`}</strong>
      </div>
      <div class="meter"><div class="meter-fill ${ready ? "ready" : ""}" style="width:${charge}%"></div></div>
    `;
    shell.appendChild(
      button(ready ? `Fire ${rule.name}` : "Charging", ready ? "Target" : "Stand by", () =>
        onAction({ type: "fireSuperweapon", id: String(entity) })
      )
    );
    superGrid.appendChild(shell);
  }
  if (!hasSuperweapon) {
    superGrid.innerHTML = `<div class="empty-state">Build a superweapon structure</div>`;
  }
};

const button = (
  label: string,
  meta: string,
  onClick: () => void,
  primary = false
): HTMLButtonElement => {
  const element = document.createElement("button");
  element.type = "button";
  element.className = primary ? "command-button primary" : "command-button";
  element.innerHTML = `<span>${label}</span><small>${meta}</small>`;
  element.addEventListener("click", onClick);
  return element;
};
