export type Material = "metal" | "concrete" | "wood" | "terrain" | "foliage";

export interface Box {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  material: Material;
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
}
