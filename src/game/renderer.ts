import * as THREE from "three";
import { MAP_HALF } from "./core";
import type { Greybox } from "./map";
import type { Match } from "./match";
import type { Entity, LootItem } from "./types";
import { WEAPONS } from "./content";

const MATERIAL_COLORS: Record<string, number> = {
  metal: 0x6b7480,
  concrete: 0x8c8578,
  wood: 0x8a6b45,
  terrain: 0x6f7a63,
  foliage: 0x4e6b45,
};

const SQUAD_COLORS = [0x4f8ff0, 0x39c07a, 0xf0a44f, 0xb06ff0, 0xf05f7a];

export class Renderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  private entityMeshes = new Map<number, THREE.Group>();
  private lootMeshes = new Map<number, THREE.Mesh>();
  private tracerLines: THREE.Line[] = [];
  private zoneMesh: THREE.Mesh | null = null;
  private objectiveMesh: THREE.Mesh | null = null;
  private hemisphere: THREE.HemisphereLight;
  private sun: THREE.DirectionalLight;
  private greybox: Greybox;

  constructor(canvas: HTMLCanvasElement, greybox: Greybox) {
    this.greybox = greybox;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene.background = new THREE.Color(0x87ceeb);
    this.scene.fog = new THREE.Fog(0x87ceeb, 60, 420);

    this.camera = new THREE.PerspectiveCamera(80, window.innerWidth / window.innerHeight, 0.05, 900);

    this.hemisphere = new THREE.HemisphereLight(0xbcd7f0, 0x404038, 1.1);
    this.scene.add(this.hemisphere);
    this.sun = new THREE.DirectionalLight(0xfff4e0, 2.0);
    this.sun.position.set(80, 140, 60);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const cam = this.sun.shadow.camera;
    cam.left = -120;
    cam.right = 120;
    cam.top = 120;
    cam.bottom = -120;
    cam.near = 1;
    cam.far = 400;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    this.buildWorld(greybox);
  }

  private buildWorld(greybox: Greybox): void {
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(MAP_HALF * 2, MAP_HALF * 2),
      new THREE.MeshStandardMaterial({ color: 0x5d6a4e, roughness: 1 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Region tinting so each region reads differently, as the design doc requires.
    const regionColors = [0x6a5f52, 0x7b6f63, 0x5f6b52];
    for (let i = 0; i < greybox.regions.length; i++) {
      const region = greybox.regions[i];
      const disc = new THREE.Mesh(
        new THREE.CircleGeometry(region.radius, 48),
        new THREE.MeshBasicMaterial({
          color: regionColors[i % regionColors.length],
          transparent: true,
          opacity: 0.16,
          depthWrite: false,
        }),
      );
      disc.rotation.x = -Math.PI / 2;
      disc.position.set(region.cx, 0.02, region.cz);
      this.scene.add(disc);
    }

    const byMaterial = new Map<string, THREE.MeshStandardMaterial>();
    for (const box of greybox.boxes) {
      let material = byMaterial.get(box.material);
      if (!material) {
        material = new THREE.MeshStandardMaterial({
          color: MATERIAL_COLORS[box.material] ?? 0x777777,
          roughness: box.material === "metal" ? 0.45 : 0.9,
          metalness: box.material === "metal" ? 0.65 : 0.05,
        });
        byMaterial.set(box.material, material);
      }
      const sx = box.maxX - box.minX;
      const sy = box.maxY - box.minY;
      const sz = box.maxZ - box.minZ;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), material);
      mesh.position.set((box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2, (box.minZ + box.maxZ) / 2);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    }

    const rainGeo = new THREE.BufferGeometry();
    const count = 2600;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 120;
      positions[i * 3 + 1] = Math.random() * 40;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 120;
    }
    rainGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    this.rain = new THREE.Points(
      rainGeo,
      new THREE.PointsMaterial({ color: 0xbcd3e6, size: 0.12, transparent: true, opacity: 0.55 }),
    );
    this.scene.add(this.rain);
  }

  private rain: THREE.Points | null = null;

  syncEntities(match: Match): void {
    for (const entity of match.entities) {
      if (!entity.alive) {
        const mesh = this.entityMeshes.get(entity.id);
        if (mesh) {
          this.scene.remove(mesh);
          this.entityMeshes.delete(entity.id);
        }
        continue;
      }
      let group = this.entityMeshes.get(entity.id);
      if (!group) {
        group = new THREE.Group();
        const body = new THREE.Mesh(
          new THREE.CapsuleGeometry(0.34, 0.9, 4, 10),
          new THREE.MeshStandardMaterial({ color: 0x8a4b3a, roughness: 0.8 }),
        );
        body.position.y = 1.0;
        body.castShadow = true;
        const head = new THREE.Mesh(
          new THREE.SphereGeometry(0.18, 12, 10),
          new THREE.MeshStandardMaterial({ color: 0xd9b48f, roughness: 0.9 }),
        );
        head.position.y = 1.68;
        head.castShadow = true;
        group.add(body);
        group.add(head);
        // A small light so squad members read as a team at a glance.
        const marker = new THREE.Mesh(
          new THREE.SphereGeometry(0.09, 8, 6),
          new THREE.MeshBasicMaterial({ color: 0xffffff }),
        );
        marker.position.y = 2.1;
        group.add(marker);
        this.scene.add(group);
        this.entityMeshes.set(entity.id, group);
      }
      const squad = match.squads.find((s) => s.isMember(entity.id));
      const marker = group.children[2] as THREE.Mesh;
      const body = group.children[0] as THREE.Mesh;
      if (entity.kind === "player") {
        (body.material as THREE.MeshStandardMaterial).color.setHex(0x2f6f4f);
        marker.visible = false;
      } else if (squad) {
        (body.material as THREE.MeshStandardMaterial).color.setHex(SQUAD_COLORS[squad.id % SQUAD_COLORS.length]);
        (marker.material as THREE.MeshBasicMaterial).color.setHex(SQUAD_COLORS[squad.id % SQUAD_COLORS.length]);
        marker.visible = true;
      } else {
        (body.material as THREE.MeshStandardMaterial).color.setHex(0x8a4b3a);
        marker.visible = false;
      }
      group.position.set(entity.x, entity.y, entity.z);
      group.rotation.y = entity.yaw;
    }
  }

  /** Storm cells: a red area of denial that anyone can see coming. */
  syncStorm(match: Match): void {
    const cells = match.storm.cells;
    const seen = new Set<number>();
    for (const cell of cells) {
      seen.add(cell.id);
      let mesh = this.stormMeshes.get(cell.id);
      if (!mesh) {
        mesh = new THREE.Mesh(
          new THREE.CircleGeometry(1, 40),
          new THREE.MeshBasicMaterial({
            color: 0xff4d6d,
            transparent: true,
            opacity: 0.22,
            depthWrite: false,
            side: THREE.DoubleSide,
          }),
        );
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.y = 0.08;
        this.scene.add(mesh);
        this.stormMeshes.set(cell.id, mesh);
      }
      mesh.scale.setScalar(cell.radius);
      mesh.position.x = cell.x;
      mesh.position.z = cell.z;
      const material = mesh.material as THREE.MeshBasicMaterial;
      material.opacity = 0.16 + Math.min(0.2, cell.age / cell.life) * 0.5;
    }
    for (const [id, mesh] of this.stormMeshes) {
      if (!seen.has(id)) {
        this.scene.remove(mesh);
        mesh.geometry.dispose();
        this.stormMeshes.delete(id);
      }
    }
  }

  private stormMeshes = new Map<number, THREE.Mesh>();

  syncLoot(loot: LootItem[]): void {
    const seen = new Set<number>();
    for (const item of loot) {
      if (item.taken) continue;
      seen.add(item.uid);
      let mesh = this.lootMeshes.get(item.uid);
      if (!mesh) {
        mesh = new THREE.Mesh(
          new THREE.BoxGeometry(0.42, 0.28, 0.42),
          new THREE.MeshStandardMaterial({ color: 0xffd24a, emissive: 0x402a00, roughness: 0.6 }),
        );
        mesh.castShadow = true;
        this.scene.add(mesh);
        this.lootMeshes.set(item.uid, mesh);
      }
      mesh.position.set(item.x, item.y, item.z);
      mesh.rotation.y += 0.01;
    }
    for (const [uid, mesh] of this.lootMeshes) {
      if (!seen.has(uid)) {
        this.scene.remove(mesh);
        this.lootMeshes.delete(uid);
      }
    }
  }

  syncZone(match: Match): void {
    const polygon = match.zone.polygon();
    if (polygon.length < 3) return;
    const shape = new THREE.Shape();
    shape.moveTo(polygon[0].x, polygon[0].z);
    for (let i = 1; i < polygon.length; i++) shape.lineTo(polygon[i].x, polygon[i].z);
    shape.closePath();

    const geometry = new THREE.ShapeGeometry(shape);
    geometry.rotateX(Math.PI / 2);
    const material = new THREE.MeshBasicMaterial({
      color: 0x3a6ad8,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    if (this.zoneMesh) {
      this.zoneMesh.geometry.dispose();
      this.zoneMesh.geometry = geometry;
    } else {
      this.zoneMesh = new THREE.Mesh(geometry, material);
      this.zoneMesh.position.y = 0.05;
      this.scene.add(this.zoneMesh);
    }

    const linePoints = polygon.map((p) => new THREE.Vector3(p.x, 12, p.z));
    linePoints.push(linePoints[0].clone());
    if (this.zoneLine) {
      this.zoneLine.geometry.dispose();
      this.zoneLine.geometry = new THREE.BufferGeometry().setFromPoints(linePoints);
    } else {
      this.zoneLine = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(linePoints),
        new THREE.LineBasicMaterial({ color: 0x6f9bff, transparent: true, opacity: 0.8 }),
      );
      this.scene.add(this.zoneLine);
    }
  }

  private zoneLine: THREE.Line | null = null;

  syncObjective(match: Match): void {
    if (!match.objective) return;
    if (!this.objectiveMesh) {
      const mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(1.6, 1.6, 14, 16, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xffb020, transparent: true, opacity: 0.3, side: THREE.DoubleSide }),
      );
      this.scene.add(mesh);
      this.objectiveMesh = mesh;
    }
    this.objectiveMesh.position.set(match.objective.x, 7, match.objective.z);
    this.objectiveMesh.visible = !match.objective.complete;
  }

  applyWeather(match: Match): void {
    const weather = match.weather;
    const fogColor = new THREE.Color(weather.ambient);
    this.scene.background = fogColor;
    this.scene.fog = new THREE.Fog(fogColor, 30, 320 * weather.visibility + 40);
    this.sun.intensity = weather.kind === "night" ? 0.35 : weather.kind === "fog" ? 0.9 : 2.0;
    this.hemisphere.intensity = weather.kind === "night" ? 0.5 : 1.1;
    if (this.rain) {
      const rainy = weather.kind === "rain" || weather.kind === "heavyRain" || weather.kind === "thunderstorm";
      this.rain.visible = rainy;
      const mat = this.rain.material as THREE.PointsMaterial;
      mat.opacity = weather.kind === "heavyRain" ? 0.8 : 0.5;
    }
  }

  addTracer(from: THREE.Vector3, to: THREE.Vector3): void {
    const geometry = new THREE.BufferGeometry().setFromPoints([from, to]);
    const material = new THREE.LineBasicMaterial({ color: 0xfff2b0, transparent: true, opacity: 0.9 });
    const line = new THREE.Line(geometry, material);
    this.scene.add(line);
    this.tracerLines.push(line);
  }

  updateEffects(dt: number): void {
    for (let i = this.tracerLines.length - 1; i >= 0; i--) {
      const line = this.tracerLines[i];
      const material = line.material as THREE.LineBasicMaterial;
      material.opacity = Math.max(0, material.opacity - dt * 6);
      if (material.opacity <= 0.02) {
        this.scene.remove(line);
        line.geometry.dispose();
        this.tracerLines.splice(i, 1);
      }
    }
    if (this.rain) {
      const pos = this.rain.geometry.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        let y = pos.getY(i) - dt * 42;
        if (y < 0) y += 40;
        pos.setY(i, y);
      }
      pos.needsUpdate = true;
    }
  }

  updateCamera(match: Match, thirdPerson: boolean): void {
    // Spectator mode: after the player dies, follow a surviving bot but keep
    // the mouse-driven look so the player can still observe the endgame.
    const p = match.player;
    const spectating = !p.alive;
    const focus = spectating ? (match.aliveEntities[0] ?? p) : p;
    const eye = focus.y + (focus.crouching ? 1.0 : 1.62);
    const dir = new THREE.Vector3(
      Math.sin(p.yaw) * Math.cos(p.pitch),
      Math.sin(p.pitch),
      -Math.cos(p.yaw) * Math.cos(p.pitch),
    );
    if (thirdPerson) {
      const back = dir.clone().multiplyScalar(-3.4);
      this.camera.position.set(focus.x + back.x, eye + back.y + 0.4, focus.z + back.z);
    } else {
      this.camera.position.set(focus.x, eye, focus.z);
    }
    this.camera.lookAt(
      this.camera.position.x + dir.x,
      this.camera.position.y + dir.y,
      this.camera.position.z + dir.z,
    );
    this.sun.position.set(focus.x + 90, 160, focus.z + 70);
    this.sun.target.position.set(focus.x, 0, focus.z);
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  resize(): void {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }
}

export function weaponForEntity(entity: Entity) {
  const w = entity.activeSlot === 0 ? entity.primary : entity.secondary;
  return w ? WEAPONS[w.def.id] : null;
}
