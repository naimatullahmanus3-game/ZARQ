import { RNG, angleDelta, clamp, damp, dist2D } from "./core";
import { BotBrain, PERCEPTION, type MatchModel, type SoundEvent } from "./ai";
import {
  canSee,
  moveEntity,
  resolveShot,
  SPRINT_SPEED,
  WALK_SPEED,
  type HitResult,
} from "./entity";
import { WEAPONS } from "./content";
import type { Box, Entity, LootItem, WeaponDef, WeaponState } from "./types";
import type { Zone } from "./zone";

export type BotState = "SEEK_ZONE" | "ENGAGE" | "FLANK" | "RETREAT" | "LOOT" | "ROTATE" | "OBJECTIVE";

export interface BotContext {
  boxes: Box[];
  zone: Zone;
  entities: Entity[];
  loot: LootItem[];
  objective: { x: number; z: number } | null;
  matchModel: MatchModel;
  time: number;
  playerEntity: Entity | null;
  onShot?: (shooter: Entity, weapon: WeaponDef, result: HitResult) => void;
}

export class BotController {
  readonly brain: BotBrain;
  state: BotState = "ROTATE";
  private rng: RNG;
  private stateTime = 0;
  private targetX = 0;
  private targetZ = 0;
  private strafeDir = 1;
  private strafeTimer = 0;
  private burstTimer = 0;
  private fireCooldown = 0;
  private lootTarget: LootItem | null = null;
  private flankTimer = 0;
  private pathX = 0;
  private pathZ = 0;
  private repathTimer = 0;
  private engageTargetId: number | null = null;
  private engageTimer = 0;
  private reloadTimer = 0;
  /** Per-bot damage bookkeeping for the adaptive model. */
  private dealtDamage = 0;
  private tookDamage = 0;
  lastEngagementDistance = 30;

  constructor(entity: Entity, seed: number, skill: number, name: string) {
    this.brain = new BotBrain(entity, seed, skill);
    this.rng = new RNG(seed ^ 0x9e3779b9);
    this.entity = entity;
    this.entity.name = name;
  }

  entity: Entity;

  get position() {
    return this.entity;
  }

  update(dt: number, ctx: BotContext): void {
    const e = this.entity;
    if (!e.alive) return;

    this.stateTime += dt;

    // Break off a fight that has lasted too long without damage.
    if (this.state === "ENGAGE" || this.state === "FLANK") {
      this.engageTimer += dt;
      if (this.engageTimer > 18) {
        this.engageTimer = 0;
        this.state = "ROTATE";
        this.brain.targetId = null;
        this.brain.targetConfidence = 0;
      }
    } else {
      this.engageTimer = 0;
    }
    this.strafeTimer -= dt;
    this.fireCooldown -= dt;
    this.repathTimer -= dt;
    this.brain.lostTargetFor += dt;

    const zoneSafe = ctx.zone.contains(e.x, e.z);
    const threat = this.findThreat(ctx);

    // Acquire nearby loot while unthreatened.
    if (!this.lootTarget || this.lootTarget.taken) {
      const found = this.findLoot(ctx, 30);
      if (found) this.lootTarget = found;
    }

    // Priority 1: never die to the zone.
    if (!zoneSafe) {
      this.state = "SEEK_ZONE";
    } else if (threat && e.health.hp < 35 && this.brain.skill > 0.35) {
      this.state = "RETREAT";
    } else if (threat) {
      this.state = this.shouldFlank(ctx, threat) ? "FLANK" : "ENGAGE";
    } else if (this.lootTarget && !this.lootTarget.taken) {
      this.state = "LOOT";
    } else if (ctx.objective && this.rng.chance(0.35)) {
      this.state = "OBJECTIVE";
    } else {
      this.state = "ROTATE";
    }

    switch (this.state) {
      case "SEEK_ZONE":
        this.doSeekZone(ctx);
        break;
      case "ENGAGE":
        this.doEngage(ctx, threat);
        break;
      case "FLANK":
        this.doFlank(ctx, threat);
        break;
      case "RETREAT":
        this.doRetreat(ctx, threat);
        break;
      case "LOOT":
        this.doLoot(ctx);
        break;
      case "OBJECTIVE":
        this.doObjective(ctx);
        break;
      default:
        this.doRotate(ctx);
        break;
    }

    this.threatEntity = threat;
    const wish = this.buildWish();
    moveEntity(e, wish.x, wish.z, wish.speed, ctx.boxes, dt);
    if (e.stamina <= 0) e.stamina = 0;

    if (this.state === "ENGAGE" || this.state === "FLANK") {
      this.aimAndShoot(dt, ctx, threat);
    }
  }

  /** Engagement range per weapon class: bots do not brawl across the map. */
  private engageRange(): number {
    const weapon = this.entity.primary ?? this.entity.secondary;
    if (!weapon) return 40;
    if (weapon.def.class === "dmr") return 140;
    if (weapon.def.class === "shotgun") return 26;
    if (weapon.def.class === "smg") return 55;
    return 75;
  }

  private findThreat(ctx: BotContext): Entity | null {
    const e = this.entity;
    let best: Entity | null = null;
    let bestScore = -Infinity;
    const range = this.engageRange();
    const now = ctx.time * 1000;

    for (const other of ctx.entities) {
      if (!other.alive || other.id === e.id) continue;
      const contact = this.brain.contacts.get(other.id);
      const d = dist2D(e.x, e.z, other.x, other.z);
      const visible = d <= range && canSee(e, other, ctx.boxes);
      // A fading contact beyond engagement range is not a threat to fight.
      const stale = !contact || ctx.time * 1000 - contact.seenAt > 4000;
      if (!visible && (stale || !contact)) continue;
      if (!visible && d > range * 1.4) continue;
      const score = (visible ? 1000 : contact!.confidence * 500) - d;
      if (score > bestScore) {
        bestScore = score;
        best = other;
      }
    }
    void now;
    return best;
  }

  private shouldFlank(ctx: BotContext, threat: Entity): boolean {
    if (!threat) return false;
    const model = this.brain.model;
    // Campers get flanked; aggressive players get met head-on.
    if (this.brain.playerCamper && this.brain.skill > 0.3) return true;
    if (model.engagements > 2 && this.brain.playerAggressive && this.rng.chance(0.4)) return true;
    return false;
  }

  private buildWish(): { x: number; z: number; speed: number } {
    const e = this.entity;
    const dx = this.targetX - e.x;
    const dz = this.targetZ - e.z;
    const len = Math.hypot(dx, dz) || 1;

    // Strafing in a fight: move perpendicular to the threat.
    let wishX = dx / len;
    let wishZ = dz / len;
    if (this.state === "ENGAGE" && this.engageTargetId !== null) {
      const threat = this.threatEntity;
      if (threat) {
        const tx = threat.x - e.x;
        const tz = threat.z - e.z;
        const tLen = Math.hypot(tx, tz) || 1;
        const wantRange = this.brain.desiredRange();
        const gap = tLen - wantRange;
        // Close the gap if too far, back off if too close, otherwise strafe.
        if (Math.abs(gap) > 6) {
          wishX = tx / tLen;
          wishZ = tz / tLen;
        } else {
          wishX = (-tz / tLen) * this.strafeDir;
          wishZ = (tx / tLen) * this.strafeDir;
        }
      }
    }

    const sprint = this.state === "SEEK_ZONE" || (this.state === "ROTATE" && len > 25);
    return { x: wishX, z: wishZ, speed: sprint ? SPRINT_SPEED : WALK_SPEED };
  }

  private threatEntity: Entity | null = null;

  private doSeekZone(ctx: BotContext): void {
    const e = this.entity;
    if (this.repathTimer <= 0) {
      this.repathTimer = 1.2;
      // Aim for a point inside the polygon that is not the exact centre.
      const centre = ctx.zone.centroid();
      const a = this.rng.range(0, Math.PI * 2);
      const r = this.rng.range(0, Math.max(12, 40 * (1 - ctx.zone.scaleFraction)));
      this.targetX = centre.x + Math.cos(a) * r;
      this.targetZ = centre.z + Math.sin(a) * r;
    }
    if (dist2D(e.x, e.z, this.targetX, this.targetZ) < 6) this.repathTimer = 0;
  }

  private doRotate(ctx: BotContext): void {
    const e = this.entity;
    if (this.repathTimer <= 0) {
      this.repathTimer = 2.5;
      const centre = ctx.zone.centroid();
      const a = this.rng.range(0, Math.PI * 2);
      const r = this.rng.range(20, 90);
      this.targetX = centre.x + Math.cos(a) * r;
      this.targetZ = centre.z + Math.sin(a) * r;
    }
  }

  private doLoot(ctx: BotContext): void {
    if (!this.lootTarget || this.lootTarget.taken) {
      this.state = "ROTATE";
      return;
    }
    this.targetX = this.lootTarget.x;
    this.targetZ = this.lootTarget.z;
    if (dist2D(this.entity.x, this.entity.z, this.lootTarget.x, this.lootTarget.z) < 1.8) {
      this.lootTarget.taken = true;
      this.applyLoot(this.lootTarget);
      this.lootTarget = null;
      this.state = "ROTATE";
    }
  }

  private doObjective(ctx: BotContext): void {
    if (!ctx.objective) {
      this.state = "ROTATE";
      return;
    }
    this.targetX = ctx.objective.x;
    this.targetZ = ctx.objective.z;
  }

  private findLoot(ctx: BotContext, radius: number): LootItem | null {
    const e = this.entity;
    let best: LootItem | null = null;
    let bestD = radius;
    for (const item of ctx.loot) {
      if (item.taken) continue;
      const d = dist2D(e.x, e.z, item.x, item.z);
      if (d < bestD) {
        bestD = d;
        best = item;
      }
    }
    return best;
  }

  private applyLoot(item: LootItem): void {
    const e = this.entity;
    if (item.item.kind === "weapon" && item.item.weaponId) {
      const weapon = item.item.weaponId;
      const current = e.primary?.def.id;
      if (!current || current === "P-Side" || WEAPONS[weapon].bodyDamage > WEAPONS[current].bodyDamage) {
        const created = createWeaponFor(weapon);
        if (e.primary && e.primary.def.id !== weapon) e.secondary = e.primary;
        e.primary = created;
      }
    } else if (item.item.kind === "armour") {
      e.health.armour = Math.min(e.health.maxArmour, e.health.armour + (item.item.amount ?? 50));
    } else if (item.item.kind === "heal") {
      e.health.hp = Math.min(e.health.maxHp, e.health.hp + (item.item.healAmount ?? 40));
    }
  }

  private doEngage(ctx: BotContext, threat: Entity | null): void {
    const e = this.entity;
    if (!threat) {
      this.state = "ROTATE";
      return;
    }
    this.engageTargetId = threat.id;
    const d = dist2D(e.x, e.z, threat.x, threat.z);
    this.lastEngagementDistance = d;
    const desired = this.brain.desiredRange();

    // Strafe to break the other player's aim.
    if (this.strafeTimer <= 0) {
      this.strafeTimer = this.rng.range(0.6, 1.6);
      this.strafeDir = this.rng.chance(0.5) ? -1 : 1;
    }

    const aim = this.brain.aimAt(threat.x, threat.y + 1.2, threat.z, 1 / 60);
    e.yaw = aim.yaw;
    e.pitch = aim.pitch;

    if (d > desired * 1.3) {
      this.targetX = threat.x;
      this.targetZ = threat.z;
    } else if (d < desired * 0.6) {
      this.targetX = e.x - (threat.x - e.x);
      this.targetZ = e.z - (threat.z - e.z);
    } else {
      // Hold position and strafe.
      this.targetX = e.x + this.strafeDir * 6;
      this.targetZ = e.z;
    }
  }

  private doFlank(ctx: BotContext, threat: Entity | null): void {
    const e = this.entity;
    if (!threat) {
      this.state = "ROTATE";
      return;
    }
    if (this.flankTimer <= 0) {
      this.flankTimer = 3.5;
      const side = this.brain.flankSide;
      const ang = Math.atan2(threat.x - e.x, -(threat.z - e.z)) + (side * Math.PI) / 2.2;
      const r = 26;
      this.targetX = threat.x + Math.sin(ang) * r;
      this.targetZ = threat.z - Math.cos(ang) * r;
    }
    const aim = this.brain.aimAt(threat.x, threat.y + 1.2, threat.z, 1 / 60);
    e.yaw = aim.yaw;
    e.pitch = aim.pitch;
  }

  private doRetreat(ctx: BotContext, threat: Entity | null): void {
    const e = this.entity;
    if (!threat) {
      this.state = "ROTATE";
      return;
    }
    const away = Math.atan2(e.x - threat.x, -(e.z - threat.z));
    this.targetX = e.x + Math.sin(away) * 18;
    this.targetZ = e.z - Math.cos(away) * 18;
  }

  private aimAndShoot(dt: number, ctx: BotContext, threat: Entity | null): void {
    const e = this.entity;
    if (!threat) return;
    const weapon = e.primary ?? e.secondary;
    if (!weapon) return;

    // Reload when dry; the bot is vulnerable while reloading.
    if (weapon.ammo <= 0) {
      if (this.reloadTimer <= 0) {
        this.reloadTimer = weapon.def.reloadTime;
        weapon.reserve = Math.max(0, weapon.reserve - 1);
      }
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        const take = Math.min(weapon.def.mag - weapon.ammo, weapon.reserve);
        weapon.ammo += take;
        weapon.reserve -= take;
        this.reloadTimer = 0;
      }
      return;
    }

    const d = dist2D(e.x, e.z, threat.x, threat.z);
    if (d > weapon.def.range) return;
    if (weapon.ammo <= 0) return;
    if (this.fireCooldown > 0) return;

    const suppressed = e.health.hp < 45;
    if (!this.brain.wantsToFire(dt, suppressed)) return;

    const interval = 60 / weapon.def.rpm;
    const now = performance.now();
    if (now - weapon.lastShot < interval * 1000) return;
    weapon.lastShot = now;
    weapon.ammo -= 1;

    // Accuracy: the aim error model plus a skill-scaled dispersion.
    const aim = this.brain.aimAt(threat.x, threat.y + 1.25, threat.z, dt);
    const spread = (1 - this.brain.skill) * 0.045;
    const yaw = aim.yaw + this.rng.gaussian(0, spread);
    const pitch = aim.pitch + this.rng.gaussian(0, spread * 0.6);
    const cp = Math.cos(pitch);
    const dx = Math.sin(yaw) * cp;
    const dy = Math.sin(pitch);
    const dz = -Math.cos(yaw) * cp;

    const result = resolveShot(e, dx, dy, dz, ctx.entities, ctx.boxes, weapon.def.range);
    if (result.hit && result.target) {
      const dealt = weapon.def.bodyDamage * (result.headshot ? weapon.def.headMultiplier : 1);
      this.dealtDamage += dealt;
      this.brain.updateModel(result.target, d, dealt, this.tookDamage);
    }
    ctx.onShot?.(e, weapon.def, result);
  }

  /** Called by the simulation when this bot takes damage. */
  onDamaged(amount: number, from: Entity | null): void {
    this.tookDamage += amount;
    if (from) {
      this.brain.updateModel(from, dist2D(this.entity.x, this.entity.z, from.x, from.z), 0, amount);
      this.brain.lastKnownX = from.x;
      this.brain.lastKnownZ = from.z;
      this.brain.targetConfidence = Math.max(this.brain.targetConfidence, 0.7);
      this.brain.lostTargetFor = 0;
    }
  }

  hear(sound: SoundEvent): void {
    this.brain.hear(sound);
  }

  perceive(ctx: BotContext): void {
    this.brain.perceive(ctx.entities, ctx.boxes, ctx.time);
  }
}

function createWeaponFor(weaponId: string): WeaponState {
  const def = WEAPONS[weaponId];
  return { def, ammo: def.mag, reserve: def.mag * 3, lastShot: -9999, heat: 0 };
}
