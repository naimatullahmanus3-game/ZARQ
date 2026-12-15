import { RNG, angleDelta, clamp, damp, dist2D } from "./core";
import {
  BotBrain,
  MIN_LANE_SHARE,
  PERCEPTION,
  type Contact,
  type MatchModel,
  type SoundEvent,
} from "./ai";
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
import type { Storm } from "./storm";
import type { Squad } from "./squad";
import type { Zone } from "./zone";

export type BotState =
  | "SEEK_ZONE"
  | "EVADE"
  | "ENGAGE"
  | "FLANK"
  | "RETREAT"
  | "LOOT"
  | "ROTATE"
  | "OBJECTIVE";

export interface BotContext {
  /** False during the drop phase: bots move and loot but do not fight. */
  combatEnabled: boolean;
  boxes: Box[];
  zone: Zone;
  storm: Storm;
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
  /** Seconds since this bot last took damage. */
  private timeSinceDamage = 99;
  /** Total time spent retreating in this encounter. */
  private retreatTime = 0;
  /** Per-bot damage bookkeeping for the adaptive model. */
  private dealtDamage = 0;
  private tookDamage = 0;
  lastEngagementDistance = 30;
  /** Squad membership, if any. Squads share perception and split roles. */
  squad: Squad | null = null;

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
    this.timeSinceDamage += dt;
    if (this.lootPriority > 0) this.lootPriority -= dt;

    // A retreating bot regroups after a while rather than fleeing forever.
    if (this.state === "RETREAT") {
      this.retreatTime += dt;
      if (this.stateTime > 5) {
        this.state = "ROTATE";
        this.stateTime = 0;
      }
    } else {
      this.retreatTime = 0;
    }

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
    const stormClearance = ctx.storm.clearance(e.x, e.z);
    let threat = this.findThreat(ctx);

    // Acquire nearby loot while unthreatened. Ammunition takes priority when
    // the bot is running dry.
    if (!this.lootTarget || this.lootTarget.taken) {
      const weapon = e.primary ?? e.secondary;
      const needsAmmo = weapon !== null && weapon.reserve < weapon.def.mag;
      const found = this.findLoot(ctx, needsAmmo ? 120 : 30, needsAmmo ? "ammo" : undefined);
      if (found) this.lootTarget = found;
    }

    // Priority 1: never die to the zone.
    // Priority 2: never stand in a storm cell — it is the fastest way to die.
    if (!zoneSafe) {
      this.state = "SEEK_ZONE";
    } else if (stormClearance < 0) {
      this.state = "EVADE";
      threat = null;
    } else if (stormClearance < 45 && this.rng.chance(0.5)) {
      // A cell is forming nearby: start moving away before it lands rather
      // than waiting for the damage.
      this.state = "EVADE";
      threat = null;
    } else if (!ctx.combatEnabled) {
      // During the drop phase nobody shoots.
      this.state = this.lootTarget && !this.lootTarget.taken ? "LOOT" : "ROTATE";
      threat = null;
    } else if (
      threat &&
      e.health.hp < 32 &&
      this.brain.skill > 0.35 &&
      this.timeSinceDamage < 4 &&
      this.retreatTime < 6
    ) {
      this.state = "RETREAT";
    } else if (threat) {
      const weapon = e.primary ?? e.secondary;
      const reloading = weapon !== null && weapon.ammo <= 0;
      this.state = reloading ? "ROTATE" : this.shouldFlank(ctx, threat) ? "FLANK" : "ENGAGE";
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
      case "EVADE":
        this.doEvade(ctx);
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
    this.updateHealing(dt, threat);
    const wish = this.buildWish();
    const steered = this.avoidObstacles(e, wish, ctx.boxes);
    moveEntity(e, steered.x, steered.z, steered.speed, ctx.boxes, dt);
    if (e.stamina <= 0) e.stamina = 0;

    if (this.state === "ENGAGE" || this.state === "FLANK" || this.state === "RETREAT") {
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
    let range = this.engageRange();
    // During the opening phase bots are looting, not hunting: they only react
    // to something that comes close.
    if (this.lootPriority > 0) range = Math.min(range, 30);
    const now = ctx.time * 1000;

    for (const other of ctx.entities) {
      if (!other.alive || other.id === e.id) continue;
      // Squadmates are allies. They are never valid targets.
      if (this.squad?.isMember(other.id)) continue;
      // Only a perceived target can be engaged — this is the fairness
      // contract. A squad radio contact counts: some member of the squad
      // actually saw this enemy, so the knowledge is earned, not invented.
      const personal = this.brain.contacts.get(other.id);
      const radio = this.squad?.radioContact(other.id);
      const contact = personal ?? radio;
      if (!contact) continue;
      // Radio knowledge is shared but not acted on from far away: a squadmate
      // calling "contact at the containers" is a hint, not a teleport order.
      if (!personal && dist2D(e.x, e.z, other.x, other.z) > 70) continue;
      const d = dist2D(e.x, e.z, other.x, other.z);
      const visible = d <= range && canSee(e, other, ctx.boxes);
      const stale = now - contact.seenAt > 4000;
      if (!visible && stale) continue;
      if (!visible && d > range * 1.4) continue;
      const score = (visible ? 1000 : contact.confidence * 500) - d;
      if (score > bestScore) {
        bestScore = score;
        best = other;
      }
    }
    return best;
  }

  /** True if this bot or its squad has perceived the given enemy. */
  private knowsTarget(targetId: number): boolean {
    if (this.brain.contacts.has(targetId)) return true;
    return this.squad?.radioContact(targetId) !== undefined;
  }

  /** True if this bot is not the squad's point man on the current contact. */
  private squadHoldsFire(targetId: number): boolean {
    const squad = this.squad;
    if (!squad) return false;
    if (squad.focusId !== targetId) return false;
    if (squad.pointId === null) return false;
    return squad.pointId !== this.entity.id;
  }

  private shouldFlank(ctx: BotContext, threat: Entity): boolean {
    if (!threat) return false;
    // Squad play: one member takes the point, the rest take the flanks.
    if (this.squad && this.squad.focusId === threat.id) {
      return this.squad.pointId !== null && this.squad.pointId !== this.entity.id;
    }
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
  /** Healing items carried by the bot. */
  private medkits = 0;
  /** Seconds spent using a medkit (vulnerable while healing). */
  private healTimer = 0;
  /** Bots loot before they fight for the opening of a match. */
  lootPriority = 45;
  /** Count of shots fired at a target the bot had not perceived. Must stay 0. */
  fairnessViolations = 0;

  private doSeekZone(ctx: BotContext): void {
    const e = this.entity;
    if (this.repathTimer <= 0) {
      this.repathTimer = 1.2;
      // Aim for a point inside the polygon that is not the exact centre.
      const centre = ctx.zone.centroid();
      const a = this.rng.range(0, Math.PI * 2);
      // In the endgame, converge on the centre so the match cannot stall.
      const radius = ctx.zone.isFinal ? 6 : Math.max(12, 40 * (1 - ctx.zone.scaleFraction));
      const r = this.rng.range(0, radius);
      this.targetX = centre.x + Math.cos(a) * r;
      this.targetZ = centre.z + Math.sin(a) * r;
    }
    if (dist2D(e.x, e.z, this.targetX, this.targetZ) < 6) this.repathTimer = 0;
  }

  private doRotate(ctx: BotContext): void {
    if (this.repathTimer <= 0) {
      this.repathTimer = 2.5;
      // Squads stick together: drift toward the squad before scattering.
      const anchor = this.squadAnchor(ctx);
      if (anchor) {
        this.targetX = anchor.x;
        this.targetZ = anchor.z;
        return;
      }
      const centre = ctx.zone.centroid();
      const a = this.rng.range(0, Math.PI * 2);
      const r = this.rng.range(20, 90);
      this.targetX = centre.x + Math.cos(a) * r;
      this.targetZ = centre.z + Math.sin(a) * r;
    }
  }

  /**
   * Where this bot should regroup with its squad: the centroid of its living
   * squadmates, but only once it has drifted too far away.
   */
  private squadAnchor(ctx: BotContext): { x: number; z: number } | null {
    if (!this.squad) return null;
    let sx = 0;
    let sz = 0;
    let count = 0;
    for (const other of ctx.entities) {
      if (!other.alive || !this.squad.isMember(other.id)) continue;
      sx += other.x;
      sz += other.z;
      count += 1;
    }
    if (count < 2) return null;
    const cx = sx / count;
    const cz = sz / count;
    const distance = dist2D(this.entity.x, this.entity.z, cx, cz);
    if (distance < 90) return null;
    return { x: cx, z: cz };
  }

  /** Run away from the nearest storm cell. */
  private doEvade(ctx: BotContext): void {
    const e = this.entity;
    const cell = ctx.storm.nearestCell(e.x, e.z);
    if (!cell) {
      this.state = "ROTATE";
      return;
    }
    const dx = e.x - cell.x;
    const dz = e.z - cell.z;
    const len = Math.hypot(dx, dz) || 1;
    this.targetX = e.x + (dx / len) * 40;
    this.targetZ = e.z + (dz / len) * 40;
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

  /** Use a medkit when hurt and not currently being shot at. */
  private updateHealing(dt: number, threat: Entity | null): void {
    const e = this.entity;
    if (this.healTimer > 0) {
      this.healTimer -= dt;
      if (this.healTimer <= 0) {
        e.health.hp = Math.min(e.health.maxHp, e.health.hp + 45);
        this.medkits = Math.max(0, this.medkits - 1);
      }
      return;
    }
    const safe = !threat || dist2D(e.x, e.z, threat.x, threat.z) > 55;
    if (safe && this.medkits > 0 && e.health.hp < 55) {
      this.healTimer = 3.2;
    }
  }

  /**
   * Cheap obstacle avoidance: if the path ahead is blocked, slide along the
   * obstacle. Without this, bots wedge themselves on buildings and never
   * reach the zone, which stalls the match.
   */
  private avoidObstacles(
    e: Entity,
    wish: { x: number; z: number; speed: number },
    boxes: Box[],
  ): { x: number; z: number; speed: number } {
    const probe = 4.5;
    const aheadX = e.x + wish.x * probe;
    const aheadZ = e.z + wish.z * probe;
    const blocked = (x: number, z: number): boolean =>
      boxes.some(
        (b) =>
          x > b.minX - 0.8 &&
          x < b.maxX + 0.8 &&
          z > b.minZ - 0.8 &&
          z < b.maxZ + 0.8 &&
          b.minY < e.y + 1.6,
      );

    if (!blocked(aheadX, aheadZ)) return wish;

    // Try both sidesteps and take the one that is clear.
    const base = Math.atan2(wish.x, wish.z);
    for (const offset of [0.9, -0.9, 1.6, -1.6, 2.4, -2.4]) {
      const a = base + offset;
      const sx = Math.sin(a);
      const sz = Math.cos(a);
      if (!blocked(e.x + sx * probe, e.z + sz * probe)) {
        return { x: sx, z: sz, speed: wish.speed };
      }
    }
    // Fully boxed in: back away from the obstacle.
    return { x: -wish.x, z: -wish.z, speed: wish.speed };
  }

  private findLoot(ctx: BotContext, radius: number, kind?: "ammo"): LootItem | null {
    const e = this.entity;
    let best: LootItem | null = null;
    let bestD = radius;
    for (const item of ctx.loot) {
      if (item.taken) continue;
      if (kind && item.item.kind !== kind) continue;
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
      this.medkits += 1;
    } else if (item.item.kind === "ammo") {
      const weapon = e.primary ?? e.secondary;
      if (weapon) weapon.reserve += item.item.amount ?? 60;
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
      const lane = this.learnedLane(ctx, threat);
      if (lane) {
        // The collective model says the player keeps pushing this way. Stand
        // in that lane instead of coming at them from wherever we happened to
        // be facing: the cut-off is visible, so being caught by it reads as
        // being out-read rather than ambushed.
        const side = this.squad?.flankSide ?? this.brain.flankSide;
        const perpX = -lane.z * side * 0.45;
        const perpZ = lane.x * side * 0.45;
        this.targetX = threat.x + lane.x * 26 + perpX;
        this.targetZ = threat.z + lane.z * 26 + perpZ;
      } else {
        // Squads flank from a chosen side so they converge instead of
        // circling from both directions at once.
        const side = this.squad?.flankSide ?? this.brain.flankSide;
        const ang = Math.atan2(threat.x - e.x, -(threat.z - e.z)) + (side * Math.PI) / 2.2;
        const r = 26;
        this.targetX = threat.x + Math.sin(ang) * r;
        this.targetZ = threat.z - Math.cos(ang) * r;
      }
    }
    const aim = this.brain.aimAt(threat.x, threat.y + 1.2, threat.z, 1 / 60);
    e.yaw = aim.yaw;
    e.pitch = aim.pitch;
  }

  /**
   * The lane the player pushes down, if the collective model is confident
   * enough to act on. Returns a unit vector in the direction of travel.
   *
   * The model only holds observations that some bot actually perceived, so
   * acting on it grants no information a bot did not earn.
   */
  private learnedLane(ctx: BotContext, threat: Entity): { x: number; z: number } | null {
    if (!ctx.playerEntity || threat.id !== ctx.playerEntity.id) return null;
    const angle = ctx.matchModel.dominantPlayerVector();
    if (angle === null) return null;
    if (ctx.matchModel.dominantVectorShare() < MIN_LANE_SHARE) return null;
    return { x: Math.sin(angle), z: -Math.cos(angle) };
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
    const weapon = e.primary ?? e.secondary;
    if (!weapon) return;

    // Reload when dry or nearly dry, threat or not: a bot with an empty
    // magazine can never win a fight and can never resolve the endgame.
    const wantsReload = weapon.ammo <= 0 || (weapon.ammo < weapon.def.mag * 0.25 && weapon.reserve > 0);
    if (wantsReload && weapon.reserve > 0) {
      if (this.reloadTimer <= 0) this.reloadTimer = weapon.def.reloadTime;
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        const take = Math.min(weapon.def.mag - weapon.ammo, weapon.reserve);
        weapon.ammo += take;
        weapon.reserve -= take;
        this.reloadTimer = 0;
      }
      if (!threat) return;
      return;
    }
    if (!threat) return;

    const d = dist2D(e.x, e.z, threat.x, threat.z);
    if (d > weapon.def.range) return;
    if (weapon.ammo <= 0) return;
    if (this.fireCooldown > 0) return;
    // Squad discipline: only the point man shoots while the squad is working
    // a contact. The others are setting the flank. Without this, a squad
    // focus-fires and the match collapses to a four-minute blob fight.
    if (this.squadHoldsFire(threat.id)) return;

    const suppressed = e.health.hp < 45;
    if (!this.brain.wantsToFire(dt, suppressed)) return;

    const interval = 60 / weapon.def.rpm;
    const now = ctx.time * 1000;
    if (now - weapon.lastShot < interval * 1000) return;
    weapon.lastShot = now;
    weapon.ammo -= 1;

    // Accuracy: the aim error model plus a skill-scaled dispersion.
    const aim = this.brain.aimAt(threat.x, threat.y + 1.25, threat.z, dt);
    const spread = 0.006 + (1 - this.brain.skill) * 0.022;
    const yaw = aim.yaw + this.rng.gaussian(0, spread);
    const pitch = aim.pitch + this.rng.gaussian(0, spread * 0.6);
    const cp = Math.cos(pitch);
    const dx = Math.sin(yaw) * cp;
    const dy = Math.sin(pitch);
    const dz = -Math.cos(yaw) * cp;

    const result = resolveShot(e, dx, dy, dz, ctx.entities, ctx.boxes, weapon.def.range);
    if (result.hit && result.target) {
      // Squadmates are never shot: friendly fire inside a squad is not a
      // mechanic anyone wants. This is not a fairness violation — the bot
      // knew exactly who it was shooting at.
      if (this.squad?.isMember(result.target.id)) {
        weapon.ammo += 1;
        return;
      }
      // Fairness contract: never damage a target that neither this bot nor its
      // squad has perceived. If the round would catch someone nobody has seen,
      // it holds fire.
      if (!this.knowsTarget(result.target.id)) {
        this.fairnessViolations += 1;
        weapon.ammo += 1;
        return;
      }
      const dealt = weapon.def.bodyDamage * (result.headshot ? weapon.def.headMultiplier : 1);
      this.dealtDamage += dealt;
      this.brain.updateModel(result.target, d, dealt, this.tookDamage);
    }
    ctx.onShot?.(e, weapon.def, result);
  }

  /** Called by the simulation when this bot takes damage. */
  onDamaged(amount: number, from: Entity | null): void {
    this.tookDamage += amount;
    this.timeSinceDamage = 0;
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
    // Contact timestamps are in milliseconds, matching the squad radio and
    // the match clock. Storing seconds here made every contact look stale
    // the instant it was made.
    this.brain.perceive(ctx.entities, ctx.boxes, ctx.time * 1000, (id) => this.squad?.isMember(id) ?? false);
    // Squadmates never become contacts — they are allies. Everything the bot
    // sees about enemies goes onto the squad radio.
    if (this.squad) {
      const enemies = new Map<number, Contact>();
      for (const [id, contact] of this.brain.contacts) {
        if (this.squad.isMember(id)) continue;
        enemies.set(id, contact);
      }
      this.squad.publish(enemies, this.entity.id, ctx.time * 1000);
    }
  }
}

function createWeaponFor(weaponId: string): WeaponState {
  const def = WEAPONS[weaponId];
  return { def, ammo: def.mag, reserve: def.mag * 3, lastShot: -9999, heat: 0, reloading: 0 };
}
