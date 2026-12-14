import { RNG, clamp, dist2D, dist3D, formatClock } from "./core";
import { MatchModel, type SoundEvent } from "./ai";
import { BotController } from "./bots";
import { applyDamage, createWeaponState, spawnLoot } from "./combat";
import {
  applyMovement,
  createEntity,
  createWeapon,
  eyeY,
  resolveShot,
  type HitResult,
  type MoveInput,
} from "./entity";
import { buildGreybox, type Greybox } from "./map";
import type { Entity, LootItem, WeaponDef, WeaponState } from "./types";
import { buildForecast, weatherAt, type ForecastEntry } from "./weather";
import { Zone } from "./zone";

export const BOT_COUNT = 15;
export const MATCH_SECONDS = 22 * 60;

export type MatchPhase = "drop" | "live" | "over";

export interface HitFeedback {
  kind: "hit" | "armour" | "kill";
  at: number;
}

export interface DamageIndicator {
  angle: number;
  at: number;
}

export interface KillFeedEntry {
  killer: string;
  victim: string;
  weapon: string;
  at: number;
}

export interface ObjectiveState {
  kind: "RECOVER";
  x: number;
  z: number;
  progress: number;
  complete: boolean;
  reward: string;
}

export interface CombatAnalysis {
  engagements: number;
  closeEngagements: number;
  averageEngagementRange: number;
  kills: number;
  deaths: number;
  damageDealt: number;
  damageTaken: number;
  headshotRate: number;
  longestKill: number;
  botAdaptation: string[];
}

export interface MatchEvents {
  onHit?: (feedback: HitFeedback) => void;
  onDamageTaken?: (indicator: DamageIndicator) => void;
  onKill?: (entry: KillFeedEntry) => void;
  onShot?: (shooter: Entity, weapon: WeaponDef, result: HitResult) => void;
  onMatchEnd?: (placement: number, analysis: CombatAnalysis) => void;
}

export interface PlayerInput extends MoveInput {
  yaw: number;
  pitch: number;
  fire: boolean;
  aim: boolean;
  reload: boolean;
  interact: boolean;
}

export interface MatchOptions {
  /** Headless mode: the player slot is driven by a bot brain (match simulation harness). */
  autoPilot?: boolean;
}

export class Match {
  readonly seed: number;
  readonly greybox: Greybox;
  readonly zone: Zone;
  readonly forecast: ForecastEntry[];
  readonly player: Entity;
  readonly entities: Entity[] = [];
  readonly bots: BotController[] = [];
  readonly loot: LootItem[];
  readonly matchModel = new MatchModel();
  phase: MatchPhase = "drop";
  elapsed = 0;
  dropTime = 12;
  playerInput: PlayerInput = {
    forward: 0,
    strafe: 0,
    jump: false,
    sprint: false,
    crouch: false,
    yaw: 0,
    pitch: 0,
    fire: false,
    aim: false,
    reload: false,
    interact: false,
  };
  objective: ObjectiveState | null = null;
  hitFeedback: HitFeedback[] = [];
  damageIndicators: DamageIndicator[] = [];
  killFeed: KillFeedEntry[] = [];
  remaining = BOT_COUNT + 1;
  events: MatchEvents = {};
  private rng: RNG;
  private nextId = 1;
  private lastFire = -999;
  private analysis: CombatAnalysis = {
    engagements: 0,
    closeEngagements: 0,
    averageEngagementRange: 0,
    kills: 0,
    deaths: 0,
    damageDealt: 0,
    damageTaken: 0,
    headshotRate: 0,
    longestKill: 0,
    botAdaptation: [],
  };
  private headshots = 0;
  private shotsFired = 0;
  private placement = 0;
  readonly autoPilot: boolean;
  /** Autopilot controller used when autoPilot is enabled. */
  private pilot: BotController | null = null;

  constructor(seed: number, events: MatchEvents = {}, options: MatchOptions = {}) {
    this.seed = seed;
    this.events = events;
    this.autoPilot = options.autoPilot ?? false;
    this.rng = new RNG(seed);
    this.greybox = buildGreybox(seed);
    this.zone = new Zone(seed);
    this.forecast = buildForecast(seed, 26);

    const spawn = { x: 0, z: 120 };
    this.player = createEntity(this.nextId++, "player", "You", spawn.x, spawn.z);
    this.player.primary = createWeapon("AR-4");
    this.player.secondary = createWeapon("P-Side");
    this.player.health.armour = 50;
    this.entities.push(this.player);

    const skillBands = [
      { count: 4, skill: 0.32 },
      { count: 6, skill: 0.48 },
      { count: 5, skill: 0.62 },
    ];
    let index = 0;
    for (const band of skillBands) {
      for (let i = 0; i < band.count; i++) {
        const pos = this.pickSpawn();
        const bot = createEntity(this.nextId++, "bot", `Operator-${index + 1}`, pos.x, pos.z);
        bot.primary = createWeapon(this.rng.pick(["AR-4", "AR-4", "SM-Vector", "DMR-Lance", "SG-12"]));
        const controller = new BotController(bot, seed + index * 7919, band.skill, bot.name);
        this.bots.push(controller);
        this.entities.push(bot);
        index += 1;
      }
    }

    this.loot = spawnLoot({ rng: this.rng, obstacles: this.greybox.obstacles, count: 190 });
    this.spawnObjective();

    if (this.autoPilot) {
      this.pilot = new BotController(this.player, seed + 104729, 0.55, "You");
    }
  }

  private pickSpawn(): { x: number; z: number } {
    for (let attempt = 0; attempt < 40; attempt++) {
      const region = this.rng.pick(this.greybox.regions);
      const angle = this.rng.range(0, Math.PI * 2);
      const r = Math.sqrt(this.rng.float()) * region.radius * 0.92;
      const x = region.cx + Math.cos(angle) * r;
      const z = region.cz + Math.sin(angle) * r;
      if (this.greybox.obstacles.some((o) => Math.hypot(x - o.x, z - o.z) < o.size + 2)) continue;
      return { x, z };
    }
    return { x: 0, z: 0 };
  }

  private spawnObjective(): void {
    const region = this.rng.pick(this.greybox.regions);
    const angle = this.rng.range(0, Math.PI * 2);
    const r = this.rng.range(10, region.radius * 0.8);
    this.objective = {
      kind: "RECOVER",
      x: region.cx + Math.cos(angle) * r,
      z: region.cz + Math.sin(angle) * r,
      progress: 0,
      complete: false,
      reward: "DMR-Lance",
    };
  }

  get weather() {
    return weatherAt(this.forecast, this.elapsed / 60);
  }

  get aliveEntities(): Entity[] {
    return this.entities.filter((e) => e.alive);
  }

  get playerAlive(): boolean {
    return this.player.alive;
  }

  update(dt: number): void {
    if (this.phase === "over") return;

    if (this.phase === "drop") {
      this.dropTime -= dt;
      if (this.dropTime <= 0) this.phase = "live";
    } else {
      this.elapsed += dt;
      this.zone.update(dt);
      this.updateZoneDamage(dt);
      this.updateObjective(dt);
    }

    this.updatePlayer(dt);
    this.updateBots(dt);
    this.updateHealth(dt);
    this.checkMatchEnd();
  }

  private updateZoneDamage(dt: number): void {
    if (this.zone.isFinal) return;
    for (const e of this.entities) {
      if (!e.alive) continue;
      if (!this.zone.contains(e.x, e.z)) {
        e.health.hp -= this.zone.damage * dt;
        if (e.health.hp <= 0) {
          e.alive = false;
          e.health.hp = 0;
          this.registerDeath(e, null, "Zone");
        }
      }
    }
  }

  private updateObjective(dt: number): void {
    if (!this.objective || this.objective.complete) return;
    const near = this.aliveEntities.filter(
      (e) => dist2D(e.x, e.z, this.objective!.x, this.objective!.z) < 12,
    );
    if (near.length > 0) {
      this.objective.progress = clamp(this.objective.progress + dt / 45, 0, 1);
      if (this.objective.progress >= 1) {
        this.objective.complete = true;
        for (const e of near) {
          e.primary = createWeapon(this.objective!.reward);
        }
      }
    } else {
      this.objective.progress = Math.max(0, this.objective.progress - dt / 120);
    }
  }

  private updatePlayer(dt: number): void {
    const p = this.player;
    if (!p.alive) return;

    if (this.pilot) return; // the pilot is driven by the bot loop below

    const input = this.playerInput;
    p.yaw = input.yaw;
    p.pitch = input.pitch;

    applyMovement(p, input, this.greybox.boxes, dt);

    const weapon = p.activeSlot === 0 ? p.primary : p.secondary;
    if (!weapon) return;

    if (input.reload && weapon.ammo < weapon.def.mag) {
      weapon.ammo = weapon.def.mag;
      weapon.reserve = Math.max(0, weapon.reserve - weapon.def.mag);
      this.emitSound(p, "reload", 12);
    }

    if (input.fire && weapon.ammo > 0) {
      const now = performance.now();
      const interval = 60 / weapon.def.rpm;
      if (now - this.lastFire >= interval * 1000) {
        this.lastFire = now;
        weapon.ammo -= 1;
        this.shotsFired += 1;
        this.firePlayerShot(weapon);
      }
    }
  }

  private firePlayerShot(weapon: WeaponState): void {
    const p = this.player;
    const spreadRad = (weapon.def.spreadBase + weapon.heat * 0.02) * (Math.PI / 180);
    const pellets = weapon.def.pellets;
    for (let i = 0; i < pellets; i++) {
      const yaw = p.yaw + this.rng.gaussian(0, spreadRad);
      const pitch = p.pitch + this.rng.gaussian(0, spreadRad * 0.8);
      const cp = Math.cos(pitch);
      const dx = Math.sin(yaw) * cp;
      const dy = Math.sin(pitch);
      const dz = -Math.cos(yaw) * cp;
      const result = resolveShot(p, dx, dy, dz, this.entities, this.greybox.boxes, weapon.def.range);
      this.events.onShot?.(p, weapon.def, result);
      if (result.hit && result.target) {
        const dealt = weapon.def.bodyDamage * (result.headshot ? weapon.def.headMultiplier : 1);
        const outcome = applyDamage(
          result.target,
          dealt,
          result.headshot,
          weapon.def.armourDamage * (result.headshot ? 1.5 : 1),
        );
        this.analysis.damageDealt += dealt;
        if (result.headshot) this.headshots += 1;
        const kind: "hit" | "armour" | "kill" = outcome.killed
          ? "kill"
          : result.target.health.armour > 0
            ? "armour"
            : "hit";
        this.hitFeedback.push({ kind, at: performance.now() });
        this.events.onHit?.({ kind, at: performance.now() });
        if (outcome.killed) this.registerDeath(result.target, p, weapon.def.name);
      }
    }
    weapon.heat = Math.min(10, weapon.heat + 1);
    this.emitSound(p, "gunshot", 60);
  }

  private updateBots(dt: number): void {
    const ctx = {
      boxes: this.greybox.boxes,
      zone: this.zone,
      entities: this.entities,
      loot: this.loot,
      objective: this.objective && !this.objective.complete
        ? { x: this.objective.x, z: this.objective.z }
        : null,
      matchModel: this.matchModel,
      time: this.elapsed,
      playerEntity: this.player,
      onShot: (shooter: Entity, weapon: WeaponDef, result: HitResult) => {
        this.events.onShot?.(shooter, weapon, result);
        if (result.hit && result.target) {
          const dealt = weapon.bodyDamage * (result.headshot ? weapon.headMultiplier : 1);
          const outcome = applyDamage(
            result.target,
            dealt,
            result.headshot,
            weapon.armourDamage * (result.headshot ? 1.5 : 1),
          );
          if (outcome.killed) {
            this.registerDeath(result.target, shooter, weapon.name);
          } else if (result.target.kind === "player") {
            this.analysis.damageTaken += dealt;
            const indicator = {
              angle: Math.atan2(shooter.x - this.player.x, -(shooter.z - this.player.z)),
              at: performance.now(),
            };
            this.damageIndicators.push(indicator);
            this.events.onDamageTaken?.(indicator);
            this.notifyDamaged(result.target, shooter, dealt);
          }
        }
      },
    };

    for (const bot of this.bots) {
      bot.perceive(ctx);
      bot.update(dt, ctx);
    }
    if (this.pilot) {
      this.pilot.perceive(ctx);
      this.pilot.update(dt, ctx);
    }
  }

  private notifyDamaged(target: Entity, from: Entity, amount: number): void {
    for (const bot of this.bots) {
      if (bot.position.id === target.id) bot.onDamaged(amount, from);
    }
  }

  private emitSound(source: Entity, kind: SoundEvent["kind"], radius: number): void {
    for (const bot of this.bots) {
      if (bot.position.id === source.id) continue;
      bot.hear({ x: source.x, y: source.y, z: source.z, radius, kind });
    }
  }

  private updateHealth(dt: number): void {
    const now = performance.now();
    for (const e of this.entities) {
      if (!e.alive) continue;
      if (e.health.bleed > 0) {
        e.health.hp -= e.health.bleed * dt * 0.2;
        if (e.health.hp <= 0) {
          e.alive = false;
          this.registerDeath(e, null, "Bleeding");
        }
      }
      if (now - e.health.lastDamageAt > 6000 && e.health.hp < e.health.maxHp) {
        e.health.hp = Math.min(75, e.health.hp + 2 * dt);
      }
    }
  }

  private registerDeath(victim: Entity, killer: Entity | null, weapon: string): void {
    this.remaining = this.aliveEntities.length;
    victim.placement = this.remaining + 1;
    if (killer && killer.kind === "player") {
      killer.kills += 1;
      this.analysis.kills += 1;
    }
    if (victim.kind === "player") {
      this.analysis.deaths += 1;
      this.placement = this.remaining + 1;
    }
    this.killFeed.push({
      killer: killer?.name ?? "Zone",
      victim: victim.name,
      weapon,
      at: performance.now(),
    });
    this.events.onKill?.({
      killer: killer?.name ?? "Zone",
      victim: victim.name,
      weapon,
      at: performance.now(),
    });
  }

  private checkMatchEnd(): void {
    if (this.phase === "over") return;
    if (this.phase !== "live") return;
    if (!this.player.alive) {
      this.phase = "over";
      this.finalise();
      return;
    }
    if (this.aliveEntities.length <= 1) {
      this.phase = "over";
      this.placement = 1;
      this.finalise();
    }
  }

  private finalise(): void {
    if (this.placement === 0) this.placement = this.aliveEntities.length + 1;
    const engagementRanges: number[] = [];
    for (const bot of this.bots) {
      if (bot.brain.model.engagements > 0) {
        engagementRanges.push(bot.brain.model.preferredRange);
      }
    }
    const average = engagementRanges.length
      ? engagementRanges.reduce((s, v) => s + v, 0) / engagementRanges.length
      : 30;
    const closeRatio = engagementRanges.length
      ? engagementRanges.filter((r) => r < 25).length / engagementRanges.length
      : 0;

    const adaptation: string[] = [];
    const aggressive = this.bots.some((b) => b.brain.playerAggressive);
    const camper = this.bots.some((b) => b.brain.playerCamper);
    const skilled = this.bots.some((b) => b.brain.playerSkilled);
    if (aggressive) {
      adaptation.push(
        `You fought ${Math.round(closeRatio * 100)}% of engagements within 25m — bots adjusted to hold range and pre-aim your push lanes.`,
      );
    }
    if (camper) adaptation.push("You broke line of sight often — bots rotated to flanking routes to deny your angles.");
    if (skilled) adaptation.push("Your hit rate was high — bots broke contact more often and prioritised the zone over the fight.");
    if (adaptation.length === 0) adaptation.push("Bots kept their default posture: your engagement profile matched no clear pattern.");
    adaptation.push("Bot knowledge is per-match only — no profile persists between matches.");

    this.analysis.averageEngagementRange = average;
    this.analysis.engagements = engagementRanges.length;
    this.analysis.closeEngagements = Math.round(closeRatio * Math.max(1, engagementRanges.length));
    this.analysis.headshotRate = this.shotsFired > 0 ? this.headshots / this.shotsFired : 0;
    this.analysis.botAdaptation = adaptation;
    this.events.onMatchEnd?.(this.placement, this.analysis);
  }

  get clock(): string {
    return formatClock(MATCH_SECONDS - this.elapsed);
  }

  get playerPosition(): { x: number; y: number; z: number } {
    return { x: this.player.x, y: this.player.y, z: this.player.z };
  }

  get aimOrigin(): { x: number; y: number; z: number } {
    return { x: this.player.x, y: eyeY(this.player), z: this.player.z };
  }

  /** Nearest loot the player is looking at, for the interact prompt. */
  get lootInReach(): LootItem | null {
    const p = this.player;
    let best: LootItem | null = null;
    let bestScore = Infinity;
    for (const item of this.loot) {
      if (item.taken) continue;
      const d = dist3D(p.x, p.y, p.z, item.x, item.y, item.z);
      if (d > 2.4) continue;
      const ang = Math.abs(
        Math.atan2(item.x - p.x, -(item.z - p.z)) - p.yaw,
      );
      const wrapped = Math.min(ang, Math.PI * 2 - ang);
      if (wrapped > 1.2) continue;
      const score = d + wrapped;
      if (score < bestScore) {
        bestScore = score;
        best = item;
      }
    }
    return best;
  }

  pickup(item: LootItem): void {
    item.taken = true;
    const p = this.player;
    if (item.item.kind === "weapon" && item.item.weaponId) {
      const created = createWeapon(item.item.weaponId);
      if (!p.primary) p.primary = created;
      else {
        p.secondary = p.primary;
        p.primary = created;
      }
      p.activeSlot = 0;
    } else if (item.item.kind === "armour") {
      p.health.armour = Math.min(p.health.maxArmour, p.health.armour + (item.item.amount ?? 50));
    } else if (item.item.kind === "heal") {
      p.health.hp = Math.min(p.health.maxHp, p.health.hp + (item.item.healAmount ?? 40));
    }
  }
}
