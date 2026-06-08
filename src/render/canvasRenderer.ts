import { assetManifest } from "../assets/manifest";
import type { TilePoint } from "../shared/commands";
import { TILE_SIZE } from "../shared/constants";
import type { EntityId, PlayerId } from "../shared/ids";
import type { BuildingRule, UnitRule } from "../shared/rules";
import { canPlaceBuilding, getEntityTile, type World } from "../sim/world";
import type { Camera } from "./camera";
import { tileToScreen } from "./camera";

export type RenderOptions = {
  readonly localPlayer: PlayerId;
  readonly selected: readonly EntityId[];
  readonly camera: Camera;
  readonly placement:
    | {
        readonly buildingId: string;
        readonly tile: TilePoint;
      }
    | undefined;
  readonly attackMove: boolean;
  readonly timeMs: number;
};

const numberId = (value: number): number => value;

const hashTile = (x: number, y: number): number => {
  let value = Math.imul(x + 31, 73856093) ^ Math.imul(y + 17, 19349663);
  value ^= value >>> 13;
  value = Math.imul(value, 1274126177);
  return (value >>> 0) / 4294967295;
};

const hexToRgb = (hex: string): { readonly r: number; readonly g: number; readonly b: number } => {
  const clean = hex.replace("#", "");
  return {
    r: Number.parseInt(clean.slice(0, 2), 16),
    g: Number.parseInt(clean.slice(2, 4), 16),
    b: Number.parseInt(clean.slice(4, 6), 16)
  };
};

const rgba = (hex: string, alpha: number): string => {
  const color = hexToRgb(hex);
  return `rgba(${color.r}, ${color.g}, ${color.b}, ${alpha})`;
};

export class CanvasRenderer {
  private readonly context: CanvasRenderingContext2D;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const context = canvas.getContext("2d");
    if (context === null) {
      throw new Error("Canvas2D is unavailable");
    }
    this.context = context;
  }

  resize(): void {
    const parent = this.canvas.parentElement;
    const width = parent?.clientWidth ?? window.innerWidth;
    const height = parent?.clientHeight ?? window.innerHeight;
    const ratio = window.devicePixelRatio || 1;
    this.canvas.width = Math.max(1, Math.floor(width * ratio));
    this.canvas.height = Math.max(1, Math.floor(height * ratio));
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.context.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  render(world: World, options: RenderOptions): void {
    const ctx = this.context;
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    ctx.clearRect(0, 0, width, height);
    this.drawWorldBackdrop(width, height);
    this.drawTerrain(world, options.camera, width, height, options.timeMs);
    this.drawOre(world, options.camera, options.timeMs);
    this.drawProjectiles(world, options);
    this.drawEntities(world, options);
    this.drawPlacement(world, options);
    this.drawFog(world, options.localPlayer, options.camera, width, height);
    this.drawTacticalOverlay(options.camera, width, height, options.attackMove, options.timeMs);
    this.drawMinimap(world, options.localPlayer, width, height);
  }

  private drawWorldBackdrop(width: number, height: number): void {
    const ctx = this.context;
    const gradient = ctx.createLinearGradient(0, 0, width, height);
    gradient.addColorStop(0, "#111a18");
    gradient.addColorStop(0.5, "#0b1214");
    gradient.addColorStop(1, "#090c10");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
  }

  private drawTerrain(
    world: World,
    camera: Camera,
    width: number,
    height: number,
    timeMs: number
  ): void {
    const ctx = this.context;
    const startX = Math.max(0, Math.floor(camera.x) - 1);
    const startY = Math.max(0, Math.floor(camera.y) - 1);
    const endX = Math.min(world.map.width, Math.ceil(camera.x + width / camera.tilePixels) + 1);
    const endY = Math.min(world.map.height, Math.ceil(camera.y + height / camera.tilePixels) + 1);

    for (let y = startY; y < endY; y += 1) {
      for (let x = startX; x < endX; x += 1) {
        const terrain = world.map.terrain[y * world.map.width + x]!;
        const screen = tileToScreen(camera, { x, y });
        const noise = hashTile(x, y);
        const tile = camera.tilePixels;

        const wave = Math.sin(timeMs / 780 + x * 0.8 + y * 0.35) * 0.5 + 0.5;

        if (terrain === "water") {
          const water = ctx.createLinearGradient(screen.x, screen.y, screen.x + tile, screen.y + tile);
          water.addColorStop(0, "#123f52");
          water.addColorStop(1, "#0a2736");
          ctx.fillStyle = water;
          ctx.fillRect(screen.x, screen.y, tile, tile);
          ctx.strokeStyle = `rgba(102, 228, 233, ${0.1 + wave * 0.12})`;
          ctx.beginPath();
          ctx.moveTo(screen.x + tile * 0.15, screen.y + tile * (0.25 + noise * 0.25));
          ctx.lineTo(screen.x + tile * 0.85, screen.y + tile * (0.32 + noise * 0.2 + wave * 0.08));
          ctx.stroke();
        } else if (terrain === "cliff") {
          const cliff = ctx.createLinearGradient(screen.x, screen.y, screen.x, screen.y + tile);
          cliff.addColorStop(0, "#5b564b");
          cliff.addColorStop(1, "#2c2b29");
          ctx.fillStyle = cliff;
          ctx.fillRect(screen.x, screen.y, tile, tile);
          ctx.fillStyle = `rgba(255, 238, 190, ${0.07 + noise * 0.06})`;
          ctx.beginPath();
          ctx.moveTo(screen.x + tile * 0.12, screen.y + tile * 0.28);
          ctx.lineTo(screen.x + tile * 0.72, screen.y + tile * 0.12);
          ctx.lineTo(screen.x + tile * 0.88, screen.y + tile * 0.58);
          ctx.closePath();
          ctx.fill();
        } else {
          const ground = ctx.createLinearGradient(screen.x, screen.y, screen.x + tile, screen.y + tile);
          ground.addColorStop(0, noise > 0.52 ? "#334332" : "#2c3a2e");
          ground.addColorStop(1, noise > 0.62 ? "#26352d" : "#203026");
          ctx.fillStyle = ground;
          ctx.fillRect(screen.x, screen.y, tile, tile);
          if (noise > 0.72) {
            ctx.fillStyle = "rgba(145, 168, 116, 0.09)";
            ctx.fillRect(screen.x + tile * 0.2, screen.y + tile * 0.5, tile * 0.55, 2);
          }
        }

        ctx.strokeStyle = "rgba(104, 232, 212, 0.035)";
        ctx.strokeRect(screen.x, screen.y, tile, tile);
      }
    }
  }

  private drawOre(world: World, camera: Camera, timeMs: number): void {
    const ctx = this.context;
    for (let index = 0; index < world.ore.length; index += 1) {
      const amount = world.ore[index]!;
      if (amount <= 0) {
        continue;
      }
      const x = index % world.map.width;
      const y = Math.floor(index / world.map.width);
      const screen = tileToScreen(camera, { x, y });
      const tile = camera.tilePixels;
      const centerX = screen.x + tile / 2;
      const centerY = screen.y + tile / 2;
      const pulse = Math.sin(timeMs / 620 + x * 0.7 + y * 0.45) * 0.5 + 0.5;
      const glow = Math.max(0.12, Math.min(0.62, amount / 1600 + pulse * 0.08));
      const radius = Math.max(7, Math.min(tile * 0.55, amount / 52));

      const radial = ctx.createRadialGradient(centerX, centerY, 2, centerX, centerY, radius * 1.7);
      radial.addColorStop(0, `rgba(255, 185, 72, ${glow})`);
      radial.addColorStop(1, "rgba(255, 132, 36, 0)");
      ctx.fillStyle = radial;
      ctx.beginPath();
      ctx.arc(centerX, centerY, radius * 1.7, 0, Math.PI * 2);
      ctx.fill();

      for (let shard = 0; shard < 3; shard += 1) {
        const offset = (hashTile(x + shard, y - shard) - 0.5) * tile * 0.34;
        const height = radius * (0.55 + shard * 0.18 + pulse * 0.06);
        ctx.fillStyle = shard === 0 ? "#ffc15a" : "#d9852e";
        ctx.beginPath();
        ctx.moveTo(centerX + offset, centerY - height * 0.72);
        ctx.lineTo(centerX + offset + radius * 0.28, centerY + height * 0.26);
        ctx.lineTo(centerX + offset - radius * 0.28, centerY + height * 0.28);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "rgba(255, 244, 190, 0.45)";
        ctx.stroke();
      }
    }
  }

  private drawProjectiles(world: World, options: RenderOptions): void {
    const ctx = this.context;
    for (const id of [...world.entities].sort((a, b) => numberId(a) - numberId(b))) {
      const projectile = world.components.projectile[numberId(id)];
      const transform = world.components.transform[numberId(id)];
      if (projectile === undefined || transform === undefined) {
        continue;
      }
      const weapon = world.ruleIndex.weapons[projectile.weaponId];
      const x = (transform.x / TILE_SIZE - options.camera.x) * options.camera.tilePixels;
      const y = (transform.y / TILE_SIZE - options.camera.y) * options.camera.tilePixels;
      const color = weapon?.warhead === "explosive" ? "#ff9c45" : "#8be9ff";
      ctx.shadowColor = color;
      ctx.shadowBlur = 12;
      ctx.strokeStyle = rgba(color, 0.55);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x - 8, y + 4);
      ctx.lineTo(x + 4, y - 2);
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  }

  private drawEntities(world: World, options: RenderOptions): void {
    const selectedSet = new Set<number>(options.selected.map(numberId));
    for (const id of [...world.entities].sort((a, b) => numberId(a) - numberId(b))) {
      const owner = world.components.owner[numberId(id)];
      const transform = world.components.transform[numberId(id)];
      if (owner === undefined || transform === undefined) {
        continue;
      }
      const tile = getEntityTile(world, id);
      const fogState = world.fog[numberId(options.localPlayer)]![tile.y * world.map.width + tile.x];
      if (fogState !== 2 && owner.playerId !== options.localPlayer) {
        continue;
      }
      const building = world.components.building[numberId(id)];
      const unit = world.components.unit[numberId(id)];
      const faction = world.players[numberId(owner.playerId)]!.faction;
      const color = assetManifest.factionColors[faction];
      const screen = {
        x: (transform.x / TILE_SIZE - options.camera.x) * options.camera.tilePixels,
        y: (transform.y / TILE_SIZE - options.camera.y) * options.camera.tilePixels
      };
      if (building !== undefined) {
        this.drawBuilding(world, options.camera, building.buildingId, building.topLeft, color, options.timeMs);
      } else if (unit !== undefined) {
        this.drawUnit(world, options.camera, id, unit.unitId, screen, color, options.timeMs);
      }
      this.drawHealthAndSelection(world, options, id, screen, building, selectedSet.has(numberId(id)), color);
    }
  }

  private drawHealthAndSelection(
    world: World,
    options: RenderOptions,
    id: EntityId,
    screen: { readonly x: number; readonly y: number },
    building: { readonly topLeft: TilePoint; readonly width: number; readonly height: number } | undefined,
    selected: boolean,
    color: string
  ): void {
    const ctx = this.context;
    const health = world.components.health[numberId(id)];
    if (health !== undefined) {
      const width = building !== undefined ? building.width * options.camera.tilePixels : 28;
      const barX =
        building !== undefined ? tileToScreen(options.camera, building.topLeft).x : screen.x - width / 2;
      const barY =
        building !== undefined ? tileToScreen(options.camera, building.topLeft).y - 8 : screen.y - 20;
      ctx.fillStyle = "rgba(5, 9, 11, 0.78)";
      this.roundRect(barX, barY, width, 5, 2);
      ctx.fill();
      const ratio = Math.max(0, health.hp / health.maxHp);
      ctx.fillStyle = ratio > 0.55 ? "#7bf29f" : ratio > 0.25 ? "#ffd166" : "#ff5f5f";
      this.roundRect(barX + 1, barY + 1, Math.max(1, (width - 2) * ratio), 3, 2);
      ctx.fill();
    }

    if (!selected) {
      return;
    }

    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = 12;
    ctx.strokeStyle = "#e9fbff";
    ctx.lineWidth = 2;
    if (building !== undefined) {
      const topLeft = tileToScreen(options.camera, building.topLeft);
      this.roundRect(
        topLeft.x - 4,
        topLeft.y - 4,
        building.width * options.camera.tilePixels + 8,
        building.height * options.camera.tilePixels + 8,
        4
      );
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.ellipse(screen.x, screen.y + 7, 18, 10, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(screen.x, screen.y, 20, 0.15, 1.2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawBuilding(
    world: World,
    camera: Camera,
    buildingId: string,
    topLeft: TilePoint,
    color: string,
    timeMs: number
  ): void {
    const ctx = this.context;
    const rule = world.ruleIndex.buildings[buildingId] as BuildingRule;
    const screen = tileToScreen(camera, topLeft);
    const width = rule.width * camera.tilePixels;
    const height = rule.height * camera.tilePixels;
    const inset = 5;

    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.65)";
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 8;
    ctx.fillStyle = "#0b1012";
    this.roundRect(screen.x + 2, screen.y + 3, width - 4, height - 4, 6);
    ctx.fill();
    ctx.restore();

    const shell = ctx.createLinearGradient(screen.x, screen.y, screen.x + width, screen.y + height);
    shell.addColorStop(0, "#313a3e");
    shell.addColorStop(0.45, "#1b2428");
    shell.addColorStop(1, "#0f1518");
    ctx.fillStyle = shell;
    this.roundRect(screen.x, screen.y, width, height, 5);
    ctx.fill();

    ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
    ctx.lineWidth = 1;
    this.roundRect(screen.x + 0.5, screen.y + 0.5, width - 1, height - 1, 5);
    ctx.stroke();

    ctx.fillStyle = rgba(color, 0.78);
    this.roundRect(screen.x + inset, screen.y + inset, width - inset * 2, height - inset * 2, 4);
    ctx.fill();

    ctx.fillStyle = "rgba(3, 7, 8, 0.36)";
    ctx.beginPath();
    ctx.moveTo(screen.x + inset, screen.y + height - inset);
    ctx.lineTo(screen.x + width - inset, screen.y + inset);
    ctx.lineTo(screen.x + width - inset, screen.y + height - inset);
    ctx.closePath();
    ctx.fill();

    const pulse = Math.sin(timeMs / 740 + topLeft.x * 0.37 + topLeft.y * 0.21) * 0.5 + 0.5;
    const accent = rule.kind === "power" || rule.kind === "super" ? "#ffd36b" : "#82f6df";
    ctx.shadowColor = accent;
    ctx.shadowBlur = rule.kind === "super" ? 16 + pulse * 14 : 6 + pulse * 7;
    ctx.fillStyle = accent;
    if (rule.kind === "power") {
      ctx.beginPath();
      ctx.arc(screen.x + width * 0.5, screen.y + height * 0.5, Math.min(width, height) * 0.22, 0, Math.PI * 2);
      ctx.fill();
    } else if (rule.kind === "defense") {
      ctx.fillRect(screen.x + width * 0.42, screen.y + height * 0.18, width * 0.16, height * 0.64);
      ctx.fillRect(screen.x + width * 0.22, screen.y + height * 0.42, width * 0.56, height * 0.12);
    } else if (rule.kind === "super") {
      ctx.beginPath();
      ctx.arc(
        screen.x + width * 0.5,
        screen.y + height * 0.5,
        Math.min(width, height) * (0.2 + pulse * 0.06),
        0,
        Math.PI * 2
      );
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillRect(screen.x + width * 0.46, screen.y + height * 0.18, width * 0.08, height * 0.64);
      ctx.fillRect(screen.x + width * 0.18, screen.y + height * 0.46, width * 0.64, height * 0.08);
    } else {
      ctx.fillRect(screen.x + inset + 4, screen.y + inset + 4, width - inset * 2 - 8, 3);
      ctx.fillRect(screen.x + inset + 4, screen.y + height - inset - 7, width - inset * 2 - 8, 3);
    }
    ctx.shadowBlur = 0;

    ctx.fillStyle = "rgba(234, 249, 255, 0.88)";
    ctx.font = "700 9px Inter, system-ui";
    ctx.fillText(rule.name.slice(0, 14).toUpperCase(), screen.x + 7, screen.y + height - 9);
  }

  private drawUnit(
    world: World,
    camera: Camera,
    id: EntityId,
    unitId: string,
    screen: { readonly x: number; readonly y: number },
    color: string,
    timeMs: number
  ): void {
    const ctx = this.context;
    const rule = world.ruleIndex.units[unitId] as UnitRule;
    const radius = Math.max(8, Math.floor((rule.radiusSubunits / TILE_SIZE) * camera.tilePixels));
    const isHarvester = world.components.harvester[numberId(id)] !== undefined;
    const isVehicle = rule.armor === "lightVehicle" || rule.armor === "heavyVehicle";
    const bob = Math.sin(timeMs / 260 + numberId(id) * 1.7) * (isVehicle ? 0.5 : 1.4);
    const drawY = screen.y + bob;

    ctx.save();
    ctx.fillStyle = "rgba(0, 0, 0, 0.42)";
    ctx.beginPath();
    ctx.ellipse(screen.x + 2, screen.y + 9, radius * 1.22, radius * 0.56, 0, 0, Math.PI * 2);
    ctx.fill();

    const body = ctx.createLinearGradient(screen.x - radius, screen.y - radius, screen.x + radius, screen.y + radius);
    body.addColorStop(0, rgba(color, 1));
    body.addColorStop(1, "#11171a");
    ctx.fillStyle = body;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
    ctx.lineWidth = 1;

    if (isHarvester) {
      this.roundRect(screen.x - radius * 1.05, drawY - radius * 0.72, radius * 2.1, radius * 1.44, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#ffc15a";
      ctx.fillRect(screen.x - radius * 0.45, drawY - radius * 0.25, radius * 0.9, radius * 0.5);
      ctx.fillStyle = "rgba(255, 220, 116, 0.55)";
      ctx.fillRect(screen.x - radius * 0.75, drawY + radius * 0.35, radius * 1.5, 2);
    } else if (isVehicle) {
      ctx.beginPath();
      ctx.moveTo(screen.x, drawY - radius);
      ctx.lineTo(screen.x + radius * 1.1, drawY - radius * 0.15);
      ctx.lineTo(screen.x + radius * 0.72, drawY + radius * 0.82);
      ctx.lineTo(screen.x - radius * 0.72, drawY + radius * 0.82);
      ctx.lineTo(screen.x - radius * 1.1, drawY - radius * 0.15);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#101619";
      ctx.fillRect(screen.x - radius * 0.72, drawY + radius * 0.45, radius * 1.44, radius * 0.22);
      ctx.fillStyle = "#cdeef3";
      ctx.fillRect(screen.x - 2, drawY - radius * 1.15, 4, radius * 1.05);
    } else {
      ctx.beginPath();
      ctx.arc(screen.x, drawY, radius * 0.82, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#101619";
      ctx.fillRect(screen.x - radius * 0.18, drawY - radius * 1.18, radius * 0.36, radius * 1.05);
      ctx.fillStyle = "#e8fbff";
      ctx.beginPath();
      ctx.arc(screen.x, drawY - radius * 0.08, radius * 0.22, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.shadowColor = color;
    ctx.shadowBlur = 8;
    ctx.strokeStyle = rgba(color, 0.45);
    ctx.beginPath();
    ctx.arc(screen.x, drawY, radius + 4, 0.2, Math.PI * 1.45);
    ctx.stroke();
    ctx.restore();
  }

  private drawPlacement(world: World, options: RenderOptions): void {
    const placement = options.placement;
    if (placement === undefined) {
      return;
    }
    const rule = world.ruleIndex.buildings[placement.buildingId];
    if (rule === undefined) {
      return;
    }
    const valid = canPlaceBuilding(world, options.localPlayer, placement.buildingId, placement.tile);
    const screen = tileToScreen(options.camera, placement.tile);
    const width = rule.width * options.camera.tilePixels;
    const height = rule.height * options.camera.tilePixels;
    const color = valid ? assetManifest.ui.placementValid : assetManifest.ui.placementInvalid;
    this.context.fillStyle = color;
    this.roundRect(screen.x, screen.y, width, height, 4);
    this.context.fill();
    this.context.strokeStyle = valid ? "#7bf29f" : "#ff6a5f";
    this.context.lineWidth = 2;
    this.roundRect(screen.x + 1, screen.y + 1, width - 2, height - 2, 4);
    this.context.stroke();
  }

  private drawFog(
    world: World,
    player: PlayerId,
    camera: Camera,
    width: number,
    height: number
  ): void {
    const ctx = this.context;
    const startX = Math.max(0, Math.floor(camera.x) - 1);
    const startY = Math.max(0, Math.floor(camera.y) - 1);
    const endX = Math.min(world.map.width, Math.ceil(camera.x + width / camera.tilePixels) + 1);
    const endY = Math.min(world.map.height, Math.ceil(camera.y + height / camera.tilePixels) + 1);
    const fog = world.fog[numberId(player)]!;
    for (let y = startY; y < endY; y += 1) {
      for (let x = startX; x < endX; x += 1) {
        const state = fog[y * world.map.width + x]!;
        if (state === 2) {
          continue;
        }
        const screen = tileToScreen(camera, { x, y });
        ctx.fillStyle = state === 0 ? assetManifest.ui.shroud : assetManifest.ui.fog;
        ctx.fillRect(screen.x, screen.y, camera.tilePixels + 1, camera.tilePixels + 1);
      }
    }

    const vignette = ctx.createRadialGradient(width / 2, height / 2, height * 0.15, width / 2, height / 2, height * 0.78);
    vignette.addColorStop(0, "rgba(0, 0, 0, 0)");
    vignette.addColorStop(1, "rgba(0, 0, 0, 0.36)");
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, width, height);
  }

  private drawTacticalOverlay(
    camera: Camera,
    width: number,
    height: number,
    attackMove: boolean,
    timeMs: number
  ): void {
    const ctx = this.context;
    ctx.strokeStyle = "rgba(98, 242, 221, 0.06)";
    ctx.lineWidth = 1;
    for (let x = -((camera.x * camera.tilePixels) % (camera.tilePixels * 4)); x < width; x += camera.tilePixels * 4) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = -((camera.y * camera.tilePixels) % (camera.tilePixels * 4)); y < height; y += camera.tilePixels * 4) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    ctx.fillStyle = "rgba(255, 255, 255, 0.018)";
    const scanOffset = Math.floor((timeMs / 40) % 6);
    for (let y = scanOffset; y < height; y += 6) {
      ctx.fillRect(0, y, width, 1);
    }

    if (!attackMove) {
      return;
    }
    ctx.fillStyle = "rgba(12, 16, 18, 0.68)";
    this.roundRect(16, 16, 156, 34, 6);
    ctx.fill();
    ctx.strokeStyle = "#ffd166";
    ctx.stroke();
    ctx.fillStyle = "#ffd166";
    ctx.font = "700 12px Inter, system-ui";
    ctx.fillText("TARGETING MODE", 30, 38);

    const ring = 13 + Math.sin(timeMs / 160) * 3;
    ctx.strokeStyle = "rgba(255, 209, 102, 0.52)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(148, 33, ring, 0, Math.PI * 2);
    ctx.stroke();
  }

  private drawMinimap(world: World, player: PlayerId, width: number, height: number): void {
    const ctx = this.context;
    const scale = 4;
    const mapW = world.map.width * scale;
    const mapH = world.map.height * scale;
    const x0 = 18;
    const y0 = height - mapH - 18;

    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
    ctx.shadowBlur = 16;
    ctx.fillStyle = "rgba(7, 11, 13, 0.84)";
    this.roundRect(x0 - 10, y0 - 30, mapW + 20, mapH + 42, 8);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = "#9fb6c2";
    ctx.font = "700 10px Inter, system-ui";
    ctx.fillText("TACTICAL MAP", x0 - 2, y0 - 12);
    ctx.strokeStyle = "rgba(120, 248, 224, 0.28)";
    this.roundRect(x0 - 5, y0 - 5, mapW + 10, mapH + 10, 4);
    ctx.stroke();

    const fog = world.fog[numberId(player)]!;
    for (let y = 0; y < world.map.height; y += 1) {
      for (let x = 0; x < world.map.width; x += 1) {
        const index = y * world.map.width + x;
        const terrain = world.map.terrain[index]!;
        const visible = fog[index] === 2;
        const explored = fog[index] !== 0;
        ctx.fillStyle = !explored
          ? "#050607"
          : visible
            ? assetManifest.terrain[terrain]
            : "#252b2e";
        ctx.fillRect(x0 + x * scale, y0 + y * scale, scale, scale);
      }
    }
    for (const id of world.entities) {
      const owner = world.components.owner[numberId(id)];
      const transform = world.components.transform[numberId(id)];
      if (owner === undefined || transform === undefined) {
        continue;
      }
      const tile = getEntityTile(world, id);
      if (fog[tile.y * world.map.width + tile.x] !== 2 && owner.playerId !== player) {
        continue;
      }
      ctx.fillStyle =
        owner.playerId === player
          ? assetManifest.factionColors[world.players[numberId(owner.playerId)]!.faction]
          : assetManifest.ui.enemy;
      ctx.fillRect(x0 + tile.x * scale, y0 + tile.y * scale, scale + 1, scale + 1);
    }
  }

  private roundRect(x: number, y: number, width: number, height: number, radius: number): void {
    const ctx = this.context;
    const r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + width - r, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + r);
    ctx.lineTo(x + width, y + height - r);
    ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
    ctx.lineTo(x + r, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
}
