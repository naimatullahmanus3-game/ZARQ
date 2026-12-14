import { RNG, angleDelta, clamp, damp, dist2D, dist3D } from "./core";
import { PERCEPTION_CONFIG } from "./balance";
import { hasLineOfSight } from "./map";
import type { Box, Entity } from "./types";

export interface Contact {
  entityId: number;
  x: number;
  z: number;
  /** 0..1 — decays as the contact ages. */
  confidence: number;
  /** Timestamp of the observation. */
  seenAt: number;
}

export interface PlayerModel {
  /** EMA of engagement distance, metres. */
  preferredRange: number;
  /** 0..1, higher = pushes into fights. */
  aggression: number;
  /** 0..1, higher = lands hits. */
  skill: number;
  /** 0..1, higher = breaks line of sight and repositions. */
  discipline: number;
  engagements: number;
  closeEngagements: number;
}

export interface PerceptionConfig {
  fov: number;
  viewRange: number;
  hearing: number;
}

export const PERCEPTION: PerceptionConfig = {
  fov: Math.PI * (PERCEPTION_CONFIG.fovDeg / 180),
  viewRange: PERCEPTION_CONFIG.viewRange,
  hearing: PERCEPTION_CONFIG.hearing,
};

export function newPlayerModel(): PlayerModel {
  return { preferredRange: 30, aggression: 0.5, skill: 0.5, discipline: 0.5, engagements: 0, closeEngagements: 0 };
}

/** Hearing events raised by the world (gunshots, footsteps, reloads). */
export interface SoundEvent {
  x: number;
  y: number;
  z: number;
  radius: number;
  kind: "gunshot" | "footstep" | "reload";
}

export class BotBrain {
  readonly entity: Entity;
  skill: number;
  contacts = new Map<number, Contact>();
  model = newPlayerModel();
  targetId: number | null = null;
  targetConfidence = 0;
  lastKnownX = 0;
  lastKnownZ = 0;
  /** Time since the bot last saw its target. */
  lostTargetFor = 0;
  /** Burst fire state. */
  private burstShots = 0;
  private burstCooldown = 0;
  private aimErrorY = 0;
  private aimErrorX = 0;
  private aimSettle = 0;
  private rng: RNG;
  /** Flank side preference, -1 or 1. */
  flankSide: number;
  /** Behaviour state, exposed for the debug overlay. */
  state = "LOOT";
  /** Distance the bot wants to hold from its target. */
  preferredRange: number;
  engaging = false;

  constructor(entity: Entity, seed: number, skill: number) {
    this.entity = entity;
    this.rng = new RNG(seed);
    this.skill = skill;
    this.flankSide = this.rng.chance(0.5) ? -1 : 1;
    this.preferredRange = this.rng.range(18, 34);
  }

  hear(event: SoundEvent): void {
    const d = dist2D(this.entity.x, this.entity.z, event.x, event.z);
    if (d > event.radius) return;
    const existing = this.contacts.get(-1);
    const confidence = clamp(1 - d / event.radius, 0.15, 0.7);
    this.lastKnownX = event.x + this.rng.range(-8, 8);
    this.lastKnownZ = event.z + this.rng.range(-8, 8);
    this.targetConfidence = Math.max(this.targetConfidence, confidence);
    this.lostTargetFor = 0;
    if (existing) existing.confidence = confidence;
  }

  /** Vision update: only entities actually perceived create contacts. */
  perceive(
    entities: Entity[],
    boxes: Box[],
    now: number,
    /** Entities that should never become contacts (e.g. squadmates). */
    skip?: (entityId: number) => boolean,
  ): void {
    const eyeY = this.entity.y + 1.55;
    for (const other of entities) {
      if (!other.alive || other.id === this.entity.id) continue;
      if (skip?.(other.id)) continue;
      const dx = other.x - this.entity.x;
      const dz = other.z - this.entity.z;
      const d = Math.hypot(dx, dz);
      if (d > PERCEPTION.viewRange) continue;
      const angle = Math.atan2(dx, -dz);
      const off = Math.abs(angleDelta(this.entity.yaw, angle));
      const allowedFov = PERCEPTION.fov + Math.min(Math.PI / 2, d / PERCEPTION.viewRange) * 0.8;
      if (!hasLineOfSight(this.entity.x, eyeY, this.entity.z, other.x, other.y + 1.1, other.z, boxes)) continue;

      // Peripheral awareness: something in clear line of sight is always
      // perceived, but a target outside the cone is much less certain.
      const confidence = off > allowedFov ? 0.25 : clamp(1 - off / allowedFov, 0.3, 1);
      this.contacts.set(other.id, { entityId: other.id, x: other.x, z: other.z, confidence, seenAt: now });
      if (this.targetId === null || confidence > this.targetConfidence) {
        this.targetId = other.id;
        this.targetConfidence = confidence;
        this.lastKnownX = other.x;
        this.lastKnownZ = other.z;
        this.lostTargetFor = 0;
        this.aimSettle = 0;
      }
    }

    for (const [id, contact] of this.contacts) {
      const age = now - contact.seenAt;
      contact.confidence = Math.max(0, contact.confidence - age / 6000);
      if (contact.confidence <= 0) this.contacts.delete(id);
    }
  }

  /** Update the model of a player this bot has fought. */
  updateModel(target: Entity, distance: number, dealt: number, took: number): void {
    const m = this.model;
    m.engagements += 1;
    if (distance < 25) m.closeEngagements += 1;
    m.preferredRange = damp(m.preferredRange, distance, 0.4, 1);
    m.aggression = clamp(damp(m.aggression, took > dealt ? 0.3 : 0.7, 0.25, 1), 0, 1);
    m.skill = clamp(damp(m.skill, dealt > 0 ? 0.75 : 0.35, 0.3, 1), 0, 1);
    m.discipline = clamp(damp(m.discipline, took > 0 ? 0.7 : 0.3, 0.2, 1), 0, 1);
  }

  /** Aim point with a human-like error model (never a perfect lock). */
  aimAt(targetX: number, targetY: number, targetZ: number, dt: number): { yaw: number; pitch: number } {
    const acquisition = 0.3 + (1 - this.skill) * 0.45;
    this.aimSettle = Math.min(1, this.aimSettle + dt / acquisition);
    // Error floor in radians: a settled bot still misses, but not by much.
    const floor = 0.012 + (1 - this.skill) * 0.045;
    const error = floor + (1 - this.aimSettle) * 0.07;

    const desiredYaw = Math.atan2(targetX - this.entity.x, -(targetZ - this.entity.z));
    const desiredPitch = Math.atan2(targetY - (this.entity.y + 1.5), Math.hypot(targetX - this.entity.x, targetZ - this.entity.z));

    if (this.rng.chance(dt * 2.4)) {
      this.aimErrorY = this.rng.gaussian(0, error);
      this.aimErrorX = this.rng.gaussian(0, error);
    }
    this.aimErrorY = damp(this.aimErrorY, 0, 3, dt);
    this.aimErrorX = damp(this.aimErrorX, 0, 3, dt);

    return {
      yaw: desiredYaw + this.aimErrorY,
      pitch: desiredPitch + this.aimErrorX,
    };
  }

  /** Whether the bot should pull the trigger this tick. */
  wantsToFire(dt: number, suppressed: boolean): boolean {
    if (this.burstCooldown > 0) {
      this.burstCooldown -= dt;
      return false;
    }
    if (this.burstShots >= (suppressed ? 3 : 5)) {
      this.burstShots = 0;
      this.burstCooldown = (suppressed ? 0.55 : 0.35) + this.rng.range(0, 0.25);
      return false;
    }
    this.burstShots += 1;
    return true;
  }

  /** The bot's preferred engagement range given what it has learned. */
  desiredRange(): number {
    const m = this.model;
    let range = this.preferredRange;
    if (m.aggression > 0.62) {
      // Player pushes close: hold distance and use cover.
      range = Math.min(60, range + 12);
    } else if (m.aggression < 0.35) {
      range = Math.max(14, range - 8);
    }
    if (m.skill > 0.65) {
      // Player is dangerous: break contact more, favour the zone.
      range = Math.min(70, range + 6);
    }
    return range;
  }

  get playerAggressive(): boolean {
    return this.model.aggression > 0.62;
  }

  get playerCamper(): boolean {
    return this.model.discipline > 0.66 && this.model.preferredRange > 34;
  }

  get playerSkilled(): boolean {
    return this.model.skill > 0.65;
  }
}

/** Shared match-level read on how the players are fighting. */
export class MatchModel {
  frequentVectors = new Map<string, number>();

  recordVector(fromX: number, fromZ: number, toX: number, toZ: number): void {
    const angle = Math.round((Math.atan2(toX - fromX, -(toZ - fromZ)) * 180) / Math.PI / 45) * 45;
    const key = String(angle);
    this.frequentVectors.set(key, (this.frequentVectors.get(key) ?? 0) + 1);
  }

  crowdedApproach(): number {
    let best = 0;
    for (const count of this.frequentVectors.values()) best = Math.max(best, count);
    return best;
  }
}
