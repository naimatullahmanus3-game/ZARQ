import { MAP_HALF, RNG, angleDelta, clamp, dist2D, dist3D, formatClock } from "./core";
import { MATCH_CONFIG, LOOT_COUNT, SQUAD_CONFIG } from "./balance";
import { MatchModel, PERCEPTION, type SoundEvent } from "./ai";
import {
  damageBarrier,
  operatorFor,
  updateAbility,
  useAbility,
  type AbilityOutcome,
  type AbilityWorld,
} from "./ability";
import { barrierBox } from "./abilities";
import { BotController } from "./bots";
import { applyDamage, createWeaponState, spawnLoot } from "./combat";
import { ClipDetector, type Clip } from "./clips";
import {
  applyMovement,
  canSee,
  createEntity,
  currentSpread,
  createWeapon,
  eyeY,
  resolveShot,
  type HitResult,
  type MoveInput,
} from "./entity";
import { buildGreybox, type Greybox, type MapVariant } from "./map";
import type { Barrier, Box, Entity, LootItem, OperatorId, WeaponDef, WeaponState } from "./types";
import { Squad } from "./squad";
import { Storm } from "./storm";
import { Telemetry } from "./telemetry";
import { buildForecast, weatherAt, type ForecastEntry } from "./weather";
import { Zone } from "./zone";

export const BOT_COUNT = MATCH_CONFIG.botCount;
/** Drop phase + full zone timeline + endgame buffer. */
export const MATCH_SECONDS = MATCH_CONFIG.matchSeconds;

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
  /**
   * Squad mode: bots are organised into teams of three that share perception
   * over the radio, never shoot each other, and split roles on contact.
   * Off by default — the free-for-all pacing is the validated baseline, and
   * squad mode has its own acceptance checks.
   */
  squads?: boolean;
  /** Which greybox map to play. */
  map?: MapVariant;
  /** Which operator the player fights as. */
  operator?: OperatorId;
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
  readonly storm: Storm;
  readonly squads: Squad[] = [];
  readonly clipDetector = new ClipDetector();
  /**
   * The live world geometry: static greybox plus any deployable barriers.
   * Bots receive this array by reference, so a wall that goes up mid-fight is
   * immediately visible to every line-of-sight and bullet test.
   */
  readonly boxes: Box[];
  /** Deployable hardlight walls. */
  readonly barriers: Barrier[] = [];
  /** Enemies revealed by a scan, with the time the reveal expires. */
  readonly reveals = new Map<number, { x: number; z: number; until: number }>();
  /** Structured match event stream (JSONL) for telemetry and balance analysis. */
  readonly telemetry = new Telemetry();
  /** VYORA highlights produced by this match. */
  clips: Clip[] = [];
  phase: MatchPhase = "drop";
  elapsed = 0;
  /** Monotonic match clock in seconds. All gameplay timing uses this, never
   *  wall-clock time, so a seed reproduces a match exactly. */
  clock = 0;
  dropTime = 12;
  /** Candidate drop points shown during the drop phase (press 1/2/3). */
  readonly dropOptions: { label: string; x: number; z: number }[] = [];
  dropSelected = false;
  dropIndex = 0;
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
  /** Wall-clock time of the last player shot, kept separately from match time
   *  because firing cadence is a client-side feel concern. */
  private lastFireWall = -999;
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
  private placementValue = 0;
  readonly autoPilot: boolean;
  /** True once the player is dead and the camera follows a surviving bot. */
  spectating = false;
  /** Autopilot controller used when autoPilot is enabled. */
  private pilot: BotController | null = null;

  constructor(seed: number, events: MatchEvents = {}, options: MatchOptions = {}) {
    this.seed = seed;
    this.events = events;
    this.autoPilot = options.autoPilot ?? false;
    this.rng = new RNG(seed);
    this.greybox = buildGreybox(seed, options.map ?? "quartermaster");
    // The live box list is a copy of the static greybox: barriers are added to
    // and removed from it as they are deployed and destroyed.
    this.boxes = this.greybox.boxes.map((b) => ({ ...b }));
    this.zone = new Zone(seed);
    this.forecast = buildForecast(seed, 26);

    const spawn = { x: 0, z: 120 };
    this.player = createEntity(this.nextId++, "player", "You", spawn.x, spawn.z);
    this.player.primary = createWeapon("AR-4");
    this.player.secondary = createWeapon("P-Side");
    this.player.health.armour = 50;
    this.entities.push(this.player);

    // Bots are organised into squads: they spawn together, share perception
    // over the radio, never shoot each other, and split roles on contact.
    const squadMode = options.squads ?? false;
    const squadCount = squadMode ? Math.ceil(BOT_COUNT / SQUAD_CONFIG.size) : 0;
    for (let i = 0; i < squadCount; i++) {
      this.squads.push(new Squad(i, `Bravo-${String.fromCharCode(65 + i)}`));
    }

    const skills: number[] = [];
    for (const band of MATCH_CONFIG.skillBands) {
      for (let i = 0; i < band.count; i++) skills.push(band.skill);
    }

    let index = 0;
    if (squadMode) {
      for (const squad of this.squads) {
        const anchor = this.pickSquadAnchor();
        for (let m = 0; m < SQUAD_CONFIG.size && index < BOT_COUNT; m++) {
          const pos = this.pickSquadMemberSpawn(anchor);
          const bot = createEntity(this.nextId++, "bot", `Operator-${index + 1}`, pos.x, pos.z);
          bot.primary = createWeapon(this.rng.pick(["AR-4", "AR-4", "SM-Vector", "DMR-Lance", "SG-12"]));
          const controller = new BotController(bot, seed + index * 7919, skills[index] ?? 0.4, bot.name);
          controller.squad = squad;
          squad.memberIds.push(bot.id);
          this.bots.push(controller);
          this.entities.push(bot);
          index += 1;
        }
      }
    } else {
      for (let i = 0; i < BOT_COUNT; i++) {
        const pos = this.pickSpawn();
        const bot = createEntity(this.nextId++, "bot", `Operator-${index + 1}`, pos.x, pos.z);
        bot.primary = createWeapon(this.rng.pick(["AR-4", "AR-4", "SM-Vector", "DMR-Lance", "SG-12"]));
        const controller = new BotController(bot, seed + index * 7919, skills[index] ?? 0.4, bot.name);
        this.bots.push(controller);
        this.entities.push(bot);
        index += 1;
      }
    }

    this.storm = new Storm(seed, MATCH_SECONDS);
    this.storm.onCellSpawned = (entry) => {
      this.telemetry.record("storm_cell", this.elapsed, {
        x: Math.round(entry.x),
        z: Math.round(entry.z),
      });
    };
    this.loot = spawnLoot({ rng: this.rng, obstacles: this.greybox.obstacles, count: LOOT_COUNT });
    this.spawnObjective();
    this.buildDropOptions();

    this.telemetry.record("match_start", 0, {
      seed,
      map: options.map ?? "quartermaster",
      squads: options.squads ?? false,
      operators: BOT_COUNT + 1,
    });

    if (this.autoPilot) {
      this.pilot = new BotController(this.player, seed + 104729, 0.55, "You");
    }
  }

  private pickSpawn(): { x: number; z: number } {
    // Spread bots across the whole map rather than clustering them in regions:
    // the opening minute should not be a bloodbath.
    for (let attempt = 0; attempt < 120; attempt++) {
      const angle = this.rng.range(0, Math.PI * 2);
      const r = Math.sqrt(this.rng.float()) * (MAP_HALF - 30);
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;
      if (Math.abs(x) > MAP_HALF - 20 || Math.abs(z) > MAP_HALF - 20) continue;
      if (this.greybox.obstacles.some((o) => Math.hypot(x - o.x, z - o.z) < o.size + 2)) continue;
      let tooClose = false;
      for (const other of this.entities) {
        if (Math.hypot(x - other.x, z - other.z) < 160) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;
      return { x, z };
    }
    return { x: 0, z: 0 };
  }

  /** Pick a landing point for a squad: far from every other squad. */
  private pickSquadAnchor(): { x: number; z: number } {
    for (let attempt = 0; attempt < 200; attempt++) {
      const angle = this.rng.range(0, Math.PI * 2);
      const r = Math.sqrt(this.rng.float()) * (MAP_HALF - 60);
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;
      if (this.greybox.obstacles.some((o) => Math.hypot(x - o.x, z - o.z) < o.size + 6)) continue;
      let tooClose = false;
      for (const other of this.entities) {
        if (Math.hypot(x - other.x, z - other.z) < 220) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;
      return { x, z };
    }
    return { x: 0, z: 0 };
  }

  /** A squad member lands close to the squad anchor, but not inside geometry. */
  private pickSquadMemberSpawn(anchor: { x: number; z: number }): { x: number; z: number } {
    for (let attempt = 0; attempt < 40; attempt++) {
      const angle = this.rng.range(0, Math.PI * 2);
      const r = this.rng.range(6, SQUAD_CONFIG.spawnRadius);
      const x = anchor.x + Math.cos(angle) * r;
      const z = anchor.z + Math.sin(angle) * r;
      if (Math.abs(x) > MAP_HALF - 20 || Math.abs(z) > MAP_HALF - 20) continue;
      if (this.greybox.obstacles.some((o) => Math.hypot(x - o.x, z - o.z) < o.size + 2)) continue;
      return { x, z };
    }
    return { x: anchor.x, z: anchor.z };
  }

  /**
   * Three drop candidates, one per region. The design doc requires drop quality
   * to be normalised, so each option offers a different risk profile rather
   * than "one hot spot".
   */
  private buildDropOptions(): void {
    this.greybox.regions.forEach((region, i) => {
      const angle = this.rng.range(0, Math.PI * 2);
      const r = this.rng.range(0.35, 0.8) * region.radius;
      this.dropOptions.push({
        label: region.label,
        x: region.cx + Math.cos(angle) * r,
        z: region.cz + Math.sin(angle) * r,
      });
    });
  }

  /** Choose a drop point (index 0..2). */
  selectDrop(index: number): void {
    const option = this.dropOptions[index];
    if (!option) return;
    this.player.x = option.x;
    this.player.z = option.z;
    this.dropSelected = true;
    this.dropIndex = index;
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
    this.clock += dt;

    if (this.phase === "drop") {
      this.dropTime -= dt;
      if (this.dropTime <= 0) this.phase = "live";
    } else {
      this.elapsed += dt;
      this.zone.update(dt);
      this.updateZoneDamage(dt);
      this.updateStorm(dt);
      this.updateObjective(dt);
      this.recordZoneStep();
    }

    this.updatePlayer(dt);
    this.updatePlayerPerception(this.clock * 1000);
    this.updateBots(dt);
    this.updateSquads();
    this.observePlayerHabits(dt);
    this.updateHealth(dt);
    this.checkMatchEnd();
  }

  /**
   * The match-level model of the player's habits, shared by every bot.
   *
   * The model only learns from what a bot could plausibly have seen: a sample
   * is recorded only while some bot is holding a live perception of the
   * player. It never reads the player's position directly, so it cannot grant
   * a bot knowledge the bot did not earn.
   */
  private observePlayerHabits(dt: number): void {
    const p = this.player;
    if (!p.alive) return;
    this.habitTimer -= dt;
    if (this.habitTimer > 0) return;
    this.habitTimer = 0.5;

    // Only learn while the player is actually perceived by the lobby.
    let perceived = false;
    for (const bot of this.bots) {
      const contact = bot.brain.contacts.get(p.id);
      if (contact && this.clock * 1000 - contact.seenAt < 2000) {
        perceived = true;
        break;
      }
    }
    if (!perceived) return;

    if (p.speed > 1.2) this.matchModel.recordPlayerMovement(p.vx, p.vz);
    this.matchModel.recordPlayerPressure(p.x, p.z);
  }

  private habitTimer = 0;

  /** Storm cells damage anything that stands in them. */
  private updateStorm(dt: number): void {
    this.storm.spawnDue(this.elapsed);
    this.storm.update(dt, this.elapsed);
    for (const e of this.entities) {
      if (!e.alive) continue;
      const dps = this.storm.damageAt(e.x, e.z);
      if (dps <= 0) continue;
      e.health.hp -= dps * dt;
      e.health.lastDamageAt = this.clock;
      if (e.health.hp <= 0) {
        e.alive = false;
        e.health.hp = 0;
        this.registerDeath(e, null, "Storm");
      }
    }
  }

  /** Squad radio: share perception, decay stale contacts, assign roles. */
  private updateSquads(): void {
    // In the final circle a squad falls apart: the alliance that made sense
    // across the map no longer does when only a handful of operators are
    // left. Dissolving it also guarantees the match can always be resolved —
    // two squadmates can never finish each other.
    if (!this.squadsDissolved && this.aliveEntities.length <= 6) {
      this.squadsDissolved = true;
      for (const squad of this.squads) {
        for (const id of squad.memberIds) {
          const bot = this.bots.find((b) => b.position.id === id);
          if (bot) bot.squad = null;
        }
        squad.memberIds.length = 0;
        squad.contacts.clear();
        squad.focusId = null;
        squad.pointId = null;
      }
    }
    const now = this.clock * 1000;
    for (const squad of this.squads) {
      const members = squad.memberIds.map((id) => {
        const entity = this.entities.find((e) => e.id === id);
        return entity
          ? { id: entity.id, x: entity.x, z: entity.z, alive: entity.alive }
          : { id, x: 0, z: 0, alive: false };
      });
      squad.update(now, members);
    }
  }

  private squadsDissolved = false;

  /** Log a telemetry event each time the zone advances a step. */
  private lastZoneStep = 0;

  private recordZoneStep(): void {
    if (this.zone.step === this.lastZoneStep) return;
    this.lastZoneStep = this.zone.step;
    this.telemetry.record("zone_step", this.elapsed, {
      step: this.zone.step,
      scale: Number(this.zone.scaleFraction.toFixed(3)),
      damage: Number(this.zone.damage.toFixed(2)),
    });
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
        this.clipDetector.recordObjective(this.clock);
        this.telemetry.record("objective", this.clock, {
          kind: this.objective.kind,
          reward: this.objective.reward,
        });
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

    // Reload takes time and interrupts firing.
    if (weapon.reloading > 0) {
      weapon.reloading -= dt;
      if (weapon.reloading <= 0) {
        const take = Math.min(weapon.def.mag - weapon.ammo, weapon.reserve);
        weapon.ammo += take;
        weapon.reserve -= take;
        weapon.reloading = 0;
      }
    } else if (input.reload && weapon.ammo < weapon.def.mag && weapon.reserve > 0) {
      weapon.reloading = weapon.def.reloadTime;
      this.emitSound(p, "reload", 12);
    }

    // Recoil heat decays when the player stops shooting.
    weapon.heat = Math.max(0, weapon.heat - dt * 0.55);

    if (input.fire && weapon.ammo > 0 && weapon.reloading <= 0 && this.phase === "live") {
      const now = performance.now();
      const interval = 60 / weapon.def.rpm;
      if (now - this.lastFireWall >= interval * 1000) {
        this.lastFireWall = now;
        weapon.ammo -= 1;
        this.shotsFired += 1;
        this.firePlayerShot(weapon);
      }
    }
  }

  private firePlayerShot(weapon: WeaponState): void {
    const p = this.player;
    const spreadRad = currentSpread(weapon) * (Math.PI / 180);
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
          this.clock,
        );
        this.analysis.damageDealt += dealt;
        if (result.headshot) this.headshots += 1;
        const kind: "hit" | "armour" | "kill" = outcome.killed
          ? "kill"
          : result.target.health.armour > 0
            ? "armour"
            : "hit";
        this.hitFeedback.push({ kind, at: this.clock * 1000 });
        this.events.onHit?.({ kind, at: this.clock * 1000 });
        if (outcome.killed) {
          this.registerDeath(result.target, p, weapon.def.name, {
            headshot: result.headshot,
            distance: dist2D(p.x, p.z, result.target.x, result.target.z),
            inStorm: this.storm.damageAt(result.target.x, result.target.z) > 0,
          });
        }
      }
    }
    weapon.heat = Math.min(1, weapon.heat + weapon.def.spreadPerShot / Math.max(0.5, weapon.def.spreadMax - weapon.def.spreadBase));
    this.emitSound(p, "gunshot", 60);
  }

  private updateBots(dt: number): void {
    const ctx = {
      combatEnabled: this.phase === "live",
      boxes: this.greybox.boxes,
      zone: this.zone,
      storm: this.storm,
      entities: this.entities,
      loot: this.loot,
      objective: this.objective && !this.objective.complete
        ? { x: this.objective.x, z: this.objective.z }
        : null,
      matchModel: this.matchModel,
      time: this.clock,
      playerEntity: this.player,
      onShot: (shooter: Entity, weapon: WeaponDef, result: HitResult) => {
        this.events.onShot?.(shooter, weapon, result);
        if (result.hit && result.target) {
          // Squadmates never take damage from each other.
          const shooterSquad = this.squadOf(shooter.id);
          const targetSquad = this.squadOf(result.target.id);
          if (shooterSquad && targetSquad && shooterSquad === targetSquad) return;
          const dealt = weapon.bodyDamage * (result.headshot ? weapon.headMultiplier : 1);
          const outcome = applyDamage(
            result.target,
            dealt,
            result.headshot,
            weapon.armourDamage * (result.headshot ? 1.5 : 1),
            this.clock,
          );
          if (outcome.killed) {
            this.registerDeath(result.target, shooter, weapon.name, {
              headshot: result.headshot,
              distance: dist2D(shooter.x, shooter.z, result.target.x, result.target.z),
              inStorm: this.storm.damageAt(result.target.x, result.target.z) > 0,
            });
          } else {
            // Every victim is told who hit them — bots included. Without this
            // bots never learn anything about the players they fight.
            this.notifyDamaged(result.target, shooter, dealt);
          }
          if (result.target.kind === "player") {
            this.analysis.damageTaken += dealt;
            const indicator = {
              angle: Math.atan2(shooter.x - this.player.x, -(shooter.z - this.player.z)),
              at: this.clock * 1000,
            };
            this.damageIndicators.push(indicator);
            this.events.onDamageTaken?.(indicator);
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
    // Match clock is in seconds; health timestamps are seconds too.
    const now = this.clock;
    for (const e of this.entities) {
      if (!e.alive) continue;
      if (e.health.bleed > 0) {
        e.health.hp -= e.health.bleed * dt * 0.2;
        if (e.health.hp <= 0) {
          e.alive = false;
          this.registerDeath(e, null, "Bleeding");
        }
      }
      // Regeneration tops up to 75 hp, never above and never downward.
      if (now - e.health.lastDamageAt > 6 && e.health.hp < 75) {
        e.health.hp = Math.min(75, e.health.hp + 2 * dt);
      }
    }
  }

  private squadOf(entityId: number): Squad | undefined {
    for (const squad of this.squads) {
      if (squad.isMember(entityId)) return squad;
    }
    return undefined;
  }

  private registerDeath(
    victim: Entity,
    killer: Entity | null,
    weapon: string,
    meta?: { headshot?: boolean; distance?: number; inStorm?: boolean },
  ): void {
    this.remaining = this.aliveEntities.length;
    victim.placement = this.remaining + 1;
    if (killer && killer.kind === "player") {
      killer.kills += 1;
      this.analysis.kills += 1;
    }
    // VYORA clip detection: every kill is an event the publishing service
    // can consume, not just something that happened.
    if (killer) {
      this.clipDetector.recordKill({
        at: this.clock,
        killer: killer.name,
        victim: victim.name,
        weapon,
        distance: meta?.distance ?? dist2D(killer.x, killer.z, victim.x, victim.z),
        headshot: meta?.headshot ?? false,
        inStorm: meta?.inStorm ?? this.storm.damageAt(victim.x, victim.z) > 0,
        final: this.aliveEntities.length <= 1,
      });
      this.telemetry.record("kill", this.clock, {
        killer: killer.name,
        victim: victim.name,
        weapon,
        distance: Math.round(meta?.distance ?? dist2D(killer.x, killer.z, victim.x, victim.z)),
        headshot: meta?.headshot ?? false,
        inStorm: meta?.inStorm ?? this.storm.damageAt(victim.x, victim.z) > 0,
        remaining: this.remaining,
      });
    } else {
      this.telemetry.record("kill", this.clock, {
        killer: "Zone",
        victim: victim.name,
        weapon,
        remaining: this.remaining,
      });
    }
    if (victim.kind === "player") {
      this.analysis.deaths += 1;
      this.placementValue = this.remaining + 1;
      this.spectating = true;
    }
    this.killFeed.push({
      killer: killer?.name ?? "Zone",
      victim: victim.name,
      weapon,
      at: this.clock * 1000,
    });
    this.events.onKill?.({
      killer: killer?.name ?? "Zone",
      victim: victim.name,
      weapon,
      at: this.clock * 1000,
    });
  }

  private checkMatchEnd(): void {
    if (this.phase === "over") return;
    if (this.phase !== "live") return;
    // The match only ends when one player is left standing. The player's own
    // death drops them into spectator mode instead of ending the match.
    if (this.aliveEntities.length <= 1) {
      this.phase = "over";
      if (this.player.alive) this.placementValue = 1;
      this.finalise();
    }
  }

  private finalise(): void {
    if (this.placementValue === 0) this.placementValue = this.aliveEntities.length + 1;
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

    const lane = this.matchModel.laneSummary();
    if (lane) {
      adaptation.push(
        `You push ${lane.name} ${Math.round(lane.share * 100)}% of the time (${lane.samples} sightings) — bots moved into that lane to cut you off.`,
      );
    }
    if (!aggressive && !camper && !skilled) {
      adaptation.push("Bots kept their default posture: your engagement profile matched no clear pattern.");
    }
    adaptation.push("Bot knowledge is per-match only — no profile persists between matches.");

    this.analysis.averageEngagementRange = average;
    this.analysis.engagements = engagementRanges.length;
    this.analysis.closeEngagements = Math.round(closeRatio * Math.max(1, engagementRanges.length));
    this.analysis.headshotRate = this.shotsFired > 0 ? this.headshots / this.shotsFired : 0;
    this.analysis.botAdaptation = adaptation;
    this.clips = this.clipDetector.build(this.placementValue, this.entities.length);
    this.telemetry.record("match_end", this.elapsed, {
      placement: this.placementValue,
      duration: Math.round(this.elapsed),
      kills: this.analysis.kills,
      deaths: this.analysis.deaths,
      lane: this.matchModel.laneSummary()?.name ?? null,
    });
    this.events.onMatchEnd?.(this.placementValue, this.analysis);
  }

  get matchClock(): string {
    return formatClock(MATCH_SECONDS - this.elapsed);
  }

  /** Final placement of the player (1 = win). 0 until the match resolves. */
  get placement(): number {
    return this.placementValue;
  }

  get playerPosition(): { x: number; y: number; z: number } {
    return { x: this.player.x, y: this.player.y, z: this.player.z };
  }

  get aimOrigin(): { x: number; y: number; z: number } {
    return { x: this.player.x, y: eyeY(this.player), z: this.player.z };
  }

  /**
   * Entities the player has actually perceived: within view range, inside the
   * view cone, and with clear line of sight. This is the only source the
   * minimap is allowed to draw enemies from.
   */
  readonly playerContacts = new Map<number, { x: number; z: number; at: number }>();

  private updatePlayerPerception(now: number): void {
    const p = this.player;
    if (!p.alive) return;
    const seen = new Set<number>();
    for (const other of this.entities) {
      if (!other.alive || other.id === p.id) continue;
      const dx = other.x - p.x;
      const dz = other.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d > PERCEPTION.viewRange) continue;
      const angle = Math.atan2(dx, -dz);
      const off = Math.abs(angleDelta(p.yaw, angle));
      const allowedFov = PERCEPTION.fov + Math.min(Math.PI / 2, d / PERCEPTION.viewRange) * 0.8;
      if (off > allowedFov) continue;
      if (!canSee(p, other, this.greybox.boxes)) continue;
      seen.add(other.id);
      this.playerContacts.set(other.id, { x: other.x, z: other.z, at: now });
    }
    // Contacts decay: last known position, not live tracking.
    for (const [id, contact] of this.playerContacts) {
      if (!seen.has(id) && now - contact.at > 6000) this.playerContacts.delete(id);
    }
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
