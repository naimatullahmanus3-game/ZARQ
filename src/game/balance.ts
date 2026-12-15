import raw from "../../shared/balance.json";
import type { OperatorDef, WeaponDef } from "./types";

/**
 * Balance lives in one JSON file so the web prototype and the Godot build
 * cannot drift apart (build log, next step 3). This module is the typed view
 * of that file; nothing else in the codebase should hard-code a tuning
 * number.
 */

interface BalanceFile {
  version: number;
  map: { size: number; lootCount: number };
  operators: OperatorDef[];
  ability: {
    barrier: {
      width: number;
      height: number;
      thickness: number;
      hp: number;
      ttl: number;
      offset: number;
      damageMultiplier: number;
    };
    scan: { radius: number };
    traumakit: { heal: number; armour: number };
    adrenaline: { speedMultiplier: number; reloadMultiplier: number };
  };
  match: {
    botCount: number;
    matchSeconds: number;
    dropSeconds: number;
    skillBands: { count: number; skill: number }[];
  };
  zone: {
    steps: { wait: number; shrink: number; damage: number }[];
    targetScale: number[];
  };
  perception: { fovDeg: number; viewRange: number; hearing: number };
  squad: { size: number; cohesionRadius: number; radioRange: number; spawnRadius: number };
  storm: {
    firstStrikeAt: number;
    interval: number;
    radius: number;
    radiusGrowth: number;
    damagePerSecond: number;
    damageRamp: number;
    lifetime: number;
    driftSpeed: number;
  };
  weapons: Record<string, WeaponDef>;
}

const data = raw as unknown as BalanceFile;

export const BALANCE_VERSION = data.version;

export const MAP_SIZE = data.map.size;
export const LOOT_COUNT = data.map.lootCount;

export const OPERATORS = data.operators;
export const ABILITY = data.ability;

export const MATCH_CONFIG = data.match;
export const ZONE_STEPS = data.zone.steps;
export const ZONE_TARGET_SCALE = data.zone.targetScale;
export const PERCEPTION_CONFIG = data.perception;
export const SQUAD_CONFIG = data.squad;
export const STORM_CONFIG = data.storm;

export const WEAPONS: Record<string, WeaponDef> = data.weapons;
