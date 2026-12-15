export type Material = "metal" | "concrete" | "wood" | "terrain" | "foliage" | "barrier";

export interface Box {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  material: Material;
  /** Set when this box is a deployable barrier, so shots can damage it. */
  barrierId?: number;
}

export interface CoverPoint {
  x: number;
  z: number;
  /** Direction the cover faces; an occupant hides behind it. */
  nx: number;
  nz: number;
}

export type WeatherKind = "clear" | "overcast" | "rain" | "heavyRain" | "fog" | "sandstorm" | "thunderstorm" | "night";

export interface WeatherProfile {
  kind: WeatherKind;
  label: string;
  visibility: number;
  footstepMask: number;
  handling: number;
  ambient: string;
}

export type Rarity = "common" | "rare" | "military" | "tech" | "prototype";

export interface WeaponDef {
  id: string;
  name: string;
  class: "rifle" | "smg" | "dmr" | "shotgun" | "pistol";
  bodyDamage: number;
  armourDamage: number;
  headMultiplier: number;
  rpm: number;
  mag: number;
  reloadTime: number;
  pellets: number;
  spreadBase: number;
  spreadMax: number;
  spreadPerShot: number;
  recoil: number;
  range: number;
  falloffStart: number;
}

export interface ItemDef {
  id: string;
  name: string;
  kind: "weapon" | "armour" | "heal" | "ammo" | "scanner" | "material";
  rarity: Rarity;
  weaponId?: string;
  amount?: number;
  healAmount?: number;
}

export interface LootItem {
  uid: number;
  item: ItemDef;
  x: number;
  y: number;
  z: number;
  taken: boolean;
}

export type EntityKind = "player" | "bot";

/** Operator ids from the shared balance file. */
export type OperatorId = "vanguard" | "phantom" | "medic" | "runner";

export type AbilityId = "barrier" | "scan" | "traumakit" | "adrenaline";

export interface OperatorDef {
  id: OperatorId;
  name: string;
  role: string;
  ability: AbilityId;
  cooldown: number;
  duration: number;
  summary: string;
}

export interface Health {
  hp: number;
  maxHp: number;
  armour: number;
  maxArmour: number;
  plates: number;
  bleed: number;
  lastDamageAt: number;
}

export interface WeaponState {
  def: WeaponDef;
  ammo: number;
  reserve: number;
  lastShot: number;
  /** 0..1 accumulated recoil heat; decays over time. */
  heat: number;
  /** Seconds remaining on a reload. */
  reloading: number;
}

export interface Entity {
  id: number;
  kind: EntityKind;
  name: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  health: Health;
  primary: WeaponState | null;
  secondary: WeaponState | null;
  activeSlot: 0 | 1;
  stamina: number;
  crouching: boolean;
  alive: boolean;
  kills: number;
  placement: number;
  /** Distance travelled this tick, used for footstep audio events. */
  speed: number;
  /** Which operator this entity fights as. */
  operator: OperatorId;
  /** Seconds until the operator's active ability can be used again. */
  abilityCooldown: number;
  /** Match time when the current ability effect expires. */
  effectUntil: number;
  /** Multiplier on movement speed while an effect is active. */
  speedMultiplier: number;
  /** Multiplier on reload time while an effect is active. */
  reloadMultiplier: number;
}

/**
 * A deployable hardlight wall. It blocks bullets and line of sight for a
 * limited time, and can be shot down — the counter-play to a bot that has
 * learned your push lane.
 */
export interface Barrier {
  id: number;
  x: number;
  z: number;
  /** Facing of the wall's long axis, in radians. */
  yaw: number;
  width: number;
  height: number;
  thickness: number;
  hp: number;
  maxHp: number;
  /** Match time the barrier expires. */
  expiresAt: number;
  /** Entity that deployed it. */
  ownerId: number;
}
