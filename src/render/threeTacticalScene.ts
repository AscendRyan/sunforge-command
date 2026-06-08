import * as THREE from "three";
import { TILE_SIZE } from "../shared/constants";
import type { EntityId } from "../shared/ids";
import type { BuildingRule, UnitRule } from "../shared/rules";
import type { World } from "../sim/world";
import type { Camera } from "./camera";

type EntityVisualKind = "unit" | "building" | "projectile";

type EntityVisual = {
  readonly root: THREE.Group;
  readonly kind: EntityVisualKind;
  readonly accent: THREE.Color;
  readonly baseScale: number;
};

const numberId = (value: number): number => value;

const tileX = (world: World, x: number): number => x - world.map.width / 2;
const tileZ = (world: World, y: number): number => y - world.map.height / 2;

const colorForEntity = (world: World, entity: EntityId): THREE.Color => {
  const owner = world.components.owner[numberId(entity)];
  if (owner === undefined) {
    return new THREE.Color("#8be9ff");
  }
  const faction = world.players[numberId(owner.playerId)]!.faction;
  return new THREE.Color(world.rules.factions.find((rule) => rule.id === faction)?.color ?? "#8be9ff");
};

export class ThreeTacticalScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(42, 1, 0.1, 260);
  private readonly boardGroup = new THREE.Group();
  private readonly entityGroup = new THREE.Group();
  private readonly clockTarget = new THREE.Vector3();
  private readonly lookTarget = new THREE.Vector3();
  private readonly entityVisuals = new Map<number, EntityVisual>();
  private mapSignature = "";
  private pointerX = 0;
  private pointerY = 0;
  private lastWidth = 0;
  private lastHeight = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: "high-performance"
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));

    this.scene.add(this.boardGroup);
    this.scene.add(this.entityGroup);
    this.scene.fog = new THREE.FogExp2(0x061014, 0.018);

    const ambient = new THREE.AmbientLight(0xb9d8d6, 0.55);
    this.scene.add(ambient);

    const key = new THREE.DirectionalLight(0xffffff, 1.35);
    key.position.set(-18, 26, 16);
    this.scene.add(key);

    const teal = new THREE.PointLight(0x5cf0c6, 2.4, 52);
    teal.position.set(-18, 10, -12);
    this.scene.add(teal);

    const amber = new THREE.PointLight(0xffb84a, 2.2, 48);
    amber.position.set(20, 9, 16);
    this.scene.add(amber);

    this.camera.position.set(0, 24, 28);
    this.camera.lookAt(0, 0, 0);
  }

  attachInteractiveSurface(surface: HTMLElement): void {
    surface.addEventListener("pointermove", (event) => {
      const rect = surface.getBoundingClientRect();
      this.pointerX = ((event.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
      this.pointerY = ((event.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2;
    });
    surface.addEventListener("pointerleave", () => {
      this.pointerX = 0;
      this.pointerY = 0;
    });
  }

  resize(): void {
    const parent = this.canvas.parentElement;
    const width = parent?.clientWidth ?? window.innerWidth;
    const height = parent?.clientHeight ?? window.innerHeight;
    if (width === this.lastWidth && height === this.lastHeight) {
      return;
    }
    this.lastWidth = width;
    this.lastHeight = height;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  render(world: World, camera2d: Camera, selected: readonly EntityId[], timeMs: number): void {
    this.resize();
    this.syncMap(world);
    this.syncEntities(world, selected, timeMs);
    this.animateBoard(timeMs);

    const centerX = tileX(world, camera2d.x + this.lastWidth / camera2d.tilePixels / 2);
    const centerZ = tileZ(world, camera2d.y + this.lastHeight / camera2d.tilePixels / 2);
    const detail = Math.max(0.82, Math.min(1.2, camera2d.tilePixels / 40));
    this.clockTarget.set(centerX + this.pointerX * 3.2, 19 * detail, centerZ + 20 * detail + this.pointerY * 1.6);
    this.lookTarget.set(centerX + this.pointerX * 4.5, 0.2, centerZ + this.pointerY * 3.5);
    this.camera.position.lerp(this.clockTarget, 0.08);
    this.camera.lookAt(this.lookTarget);
    this.renderer.render(this.scene, this.camera);
  }

  private syncMap(world: World): void {
    const signature = `${world.map.id}:${world.map.width}:${world.map.height}`;
    if (signature === this.mapSignature) {
      return;
    }
    this.mapSignature = signature;
    this.boardGroup.clear();

    const clearCount = world.map.terrain.filter((terrain) => terrain === "clear").length;
    const waterCount = world.map.terrain.filter((terrain) => terrain === "water").length;
    const cliffCount = world.map.terrain.filter((terrain) => terrain === "cliff").length;
    const oreCount = world.map.initialOre.filter((ore) => ore > 0).length;

    const tileGeometry = new THREE.BoxGeometry(0.98, 0.08, 0.98);
    const clearMesh = new THREE.InstancedMesh(
      tileGeometry,
      new THREE.MeshStandardMaterial({
        color: "#213129",
        roughness: 0.9,
        metalness: 0.08
      }),
      clearCount
    );
    const waterMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.98, 0.04, 0.98),
      new THREE.MeshStandardMaterial({
        color: "#123f52",
        emissive: "#0c5260",
        emissiveIntensity: 0.32,
        roughness: 0.45,
        metalness: 0.25
      }),
      waterCount
    );
    const cliffMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.98, 0.48, 0.98),
      new THREE.MeshStandardMaterial({
        color: "#5d574c",
        roughness: 0.82,
        metalness: 0.08
      }),
      cliffCount
    );
    const oreMesh = new THREE.InstancedMesh(
      new THREE.ConeGeometry(0.21, 0.66, 5),
      new THREE.MeshStandardMaterial({
        color: "#ffb84a",
        emissive: "#ff8f2b",
        emissiveIntensity: 1.05,
        roughness: 0.35,
        metalness: 0.55
      }),
      oreCount
    );

    let clearIndex = 0;
    let waterIndex = 0;
    let cliffIndex = 0;
    let oreIndex = 0;
    const matrix = new THREE.Matrix4();
    const rotation = new THREE.Quaternion();
    const scale = new THREE.Vector3(1, 1, 1);

    for (let y = 0; y < world.map.height; y += 1) {
      for (let x = 0; x < world.map.width; x += 1) {
        const index = y * world.map.width + x;
        const terrain = world.map.terrain[index]!;
        const pos = new THREE.Vector3(tileX(world, x) + 0.5, terrain === "cliff" ? 0.18 : 0, tileZ(world, y) + 0.5);
        matrix.compose(pos, rotation, scale);
        if (terrain === "water") {
          waterMesh.setMatrixAt(waterIndex, matrix);
          waterIndex += 1;
        } else if (terrain === "cliff") {
          cliffMesh.setMatrixAt(cliffIndex, matrix);
          cliffIndex += 1;
        } else {
          clearMesh.setMatrixAt(clearIndex, matrix);
          clearIndex += 1;
        }
        if (world.map.initialOre[index]! > 0) {
          const orePos = new THREE.Vector3(tileX(world, x) + 0.5, 0.42, tileZ(world, y) + 0.5);
          const oreRot = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, (x * 0.71 + y * 0.23) % Math.PI, 0));
          const oreScale = new THREE.Vector3(0.75, 0.75 + ((x + y) % 3) * 0.16, 0.75);
          matrix.compose(orePos, oreRot, oreScale);
          oreMesh.setMatrixAt(oreIndex, matrix);
          oreIndex += 1;
        }
      }
    }

    clearMesh.instanceMatrix.needsUpdate = true;
    waterMesh.instanceMatrix.needsUpdate = true;
    cliffMesh.instanceMatrix.needsUpdate = true;
    oreMesh.instanceMatrix.needsUpdate = true;

    this.boardGroup.add(clearMesh, waterMesh, cliffMesh, oreMesh);

    const grid = new THREE.GridHelper(Math.max(world.map.width, world.map.height), Math.max(world.map.width, world.map.height), 0x5cf0c6, 0x17413f);
    grid.position.set(0, 0.07, 0);
    const gridMaterial = grid.material;
    if (Array.isArray(gridMaterial)) {
      for (const material of gridMaterial) {
        material.transparent = true;
        material.opacity = 0.22;
      }
    } else {
      gridMaterial.transparent = true;
      gridMaterial.opacity = 0.22;
    }
    this.boardGroup.add(grid);
  }

  private animateBoard(timeMs: number): void {
    const pulse = Math.sin(timeMs / 680) * 0.5 + 0.5;
    for (const child of this.boardGroup.children) {
      if (child instanceof THREE.InstancedMesh && child.geometry.type === "ConeGeometry") {
        const material = child.material;
        if (!Array.isArray(material) && material instanceof THREE.MeshStandardMaterial) {
          material.emissiveIntensity = 0.9 + pulse * 0.55;
        }
      }
      if (child instanceof THREE.GridHelper) {
        child.position.y = 0.07 + pulse * 0.018;
      }
    }
  }

  private syncEntities(world: World, selected: readonly EntityId[], timeMs: number): void {
    const selectedIds = new Set<number>(selected.map(numberId));
    const liveIds = new Set<number>();

    for (const entity of world.entities) {
      const transform = world.components.transform[numberId(entity)];
      if (transform === undefined) {
        continue;
      }
      const visual = this.ensureEntityVisual(world, entity);
      if (visual === undefined) {
        continue;
      }
      liveIds.add(numberId(entity));

      visual.root.position.x = transform.x / TILE_SIZE - world.map.width / 2;
      visual.root.position.z = transform.y / TILE_SIZE - world.map.height / 2;
      const bob = Math.sin(timeMs / 260 + numberId(entity) * 0.9) * (visual.kind === "building" ? 0.015 : 0.09);
      visual.root.position.y = visual.kind === "building" ? 0.34 + bob : 0.72 + bob;
      visual.root.rotation.y += visual.kind === "unit" ? 0.006 : 0.0015;
      const scalePulse = selectedIds.has(numberId(entity)) ? 1.08 + Math.sin(timeMs / 180) * 0.035 : 1;
      visual.root.scale.setScalar(visual.baseScale * scalePulse);

      visual.root.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          const material = object.material;
          if (!Array.isArray(material) && material instanceof THREE.MeshStandardMaterial) {
            material.emissiveIntensity = selectedIds.has(numberId(entity)) ? 0.72 : 0.28;
          }
        }
      });
    }

    for (const [id, visual] of this.entityVisuals) {
      if (!liveIds.has(id)) {
        this.entityGroup.remove(visual.root);
        this.entityVisuals.delete(id);
      }
    }
  }

  private ensureEntityVisual(world: World, entity: EntityId): EntityVisual | undefined {
    const id = numberId(entity);
    const existing = this.entityVisuals.get(id);
    if (existing !== undefined) {
      return existing;
    }

    const color = colorForEntity(world, entity);
    const building = world.components.building[id];
    const unit = world.components.unit[id];
    const projectile = world.components.projectile[id];
    let visual: EntityVisual | undefined;
    if (building !== undefined) {
      const rule = world.ruleIndex.buildings[building.buildingId] as BuildingRule | undefined;
      if (rule !== undefined) {
        visual = this.createBuildingVisual(rule, color);
      }
    } else if (unit !== undefined) {
      const rule = world.ruleIndex.units[unit.unitId] as UnitRule | undefined;
      if (rule !== undefined) {
        visual = this.createUnitVisual(rule, color, world.components.harvester[id] !== undefined);
      }
    } else if (projectile !== undefined) {
      visual = this.createProjectileVisual(color);
    }

    if (visual !== undefined) {
      this.entityVisuals.set(id, visual);
      this.entityGroup.add(visual.root);
    }
    return visual;
  }

  private createBuildingVisual(rule: BuildingRule, color: THREE.Color): EntityVisual {
    const group = new THREE.Group();
    const baseMaterial = new THREE.MeshStandardMaterial({
      color: "#1d272b",
      emissive: color,
      emissiveIntensity: 0.24,
      roughness: 0.56,
      metalness: 0.48
    });
    const accentMaterial = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.7,
      roughness: 0.32,
      metalness: 0.62
    });
    const body = new THREE.Mesh(new THREE.BoxGeometry(rule.width * 0.86, 0.62, rule.height * 0.86), baseMaterial);
    body.position.y = 0.18;
    group.add(body);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(rule.width * 0.56, 0.16, rule.height * 0.56), accentMaterial);
    cap.position.y = 0.62;
    group.add(cap);

    if (rule.kind === "power" || rule.kind === "super") {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(Math.min(rule.width, rule.height) * 0.24, 0.025, 8, 32), accentMaterial);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.78;
      group.add(ring);
    }

    return { root: group, kind: "building", accent: color, baseScale: 1 };
  }

  private createUnitVisual(rule: UnitRule, color: THREE.Color, isHarvester: boolean): EntityVisual {
    const group = new THREE.Group();
    const material = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.34,
      roughness: 0.38,
      metalness: 0.58
    });
    const dark = new THREE.MeshStandardMaterial({
      color: "#10171a",
      emissive: color,
      emissiveIntensity: 0.18,
      roughness: 0.65,
      metalness: 0.36
    });

    if (isHarvester) {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.34, 0.62), material);
      group.add(body);
      const cargo = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.24, 0.42), new THREE.MeshStandardMaterial({
        color: "#ffb84a",
        emissive: "#ff8f2b",
        emissiveIntensity: 0.82,
        roughness: 0.35,
        metalness: 0.5
      }));
      cargo.position.y = 0.26;
      group.add(cargo);
    } else if (rule.armor === "heavyVehicle" || rule.armor === "lightVehicle") {
      const hull = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.52, 0.38, 6), material);
      hull.rotation.y = Math.PI / 6;
      group.add(hull);
      const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.78), dark);
      barrel.position.set(0, 0.18, -0.34);
      group.add(barrel);
    } else {
      const trooper = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.78, 6), material);
      trooper.position.y = 0.08;
      group.add(trooper);
      const visor = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), dark);
      visor.position.set(0, 0.48, -0.08);
      group.add(visor);
    }

    return { root: group, kind: "unit", accent: color, baseScale: 0.86 };
  }

  private createProjectileVisual(color: THREE.Color): EntityVisual {
    const group = new THREE.Group();
    const material = new THREE.MeshStandardMaterial({
      color: "#ffffff",
      emissive: color,
      emissiveIntensity: 1.6,
      roughness: 0.18,
      metalness: 0.2
    });
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.18, 14, 10), material);
    const trail = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.7, 10), material);
    trail.rotation.x = Math.PI / 2;
    trail.position.z = 0.38;
    group.add(core, trail);
    return { root: group, kind: "projectile", accent: color, baseScale: 1 };
  }
}
