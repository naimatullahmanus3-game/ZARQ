import type { ItemDef, WeaponDef } from "./types";

export const WEAPONS: Record<string, WeaponDef> = {
  "AR-4": {
    id: "AR-4",
    name: "AR-4",
    class: "rifle",
    bodyDamage: 12,
    armourDamage: 16,
    headMultiplier: 1.8,
    rpm: 640,
    mag: 30,
    reloadTime: 2.4,
    pellets: 1,
    spreadBase: 0.35,
    spreadMax: 3.2,
    spreadPerShot: 0.42,
    recoil: 0.55,
    range: 220,
    falloffStart: 55,
  },
  "SM-Vector": {
    id: "SM-Vector",
    name: "SM-Vector",
    class: "smg",
    bodyDamage: 9,
    armourDamage: 11,
    headMultiplier: 1.4,
    rpm: 900,
    mag: 35,
    reloadTime: 2.0,
    pellets: 1,
    spreadBase: 0.6,
    spreadMax: 4.4,
    spreadPerShot: 0.34,
    recoil: 0.36,
    range: 90,
    falloffStart: 22,
  },
  "DMR-Lance": {
    id: "DMR-Lance",
    name: "DMR-Lance",
    class: "dmr",
    bodyDamage: 26,
    armourDamage: 34,
    headMultiplier: 2.2,
    rpm: 280,
    mag: 20,
    reloadTime: 2.8,
    pellets: 1,
    spreadBase: 0.12,
    spreadMax: 1.6,
    spreadPerShot: 0.9,
    recoil: 1.35,
    range: 420,
    falloffStart: 160,
  },
  "SG-12": {
    id: "SG-12",
    name: "SG-12",
    class: "shotgun",
    bodyDamage: 11,
    armourDamage: 13,
    headMultiplier: 1.3,
    rpm: 90,
    mag: 6,
    reloadTime: 3.1,
    pellets: 8,
    spreadBase: 2.4,
    spreadMax: 5.5,
    spreadPerShot: 0.5,
    recoil: 1.6,
    range: 30,
    falloffStart: 8,
  },
  "P-Side": {
    id: "P-Side",
    name: "P-Side",
    class: "pistol",
    bodyDamage: 20,
    armourDamage: 26,
    headMultiplier: 1.6,
    rpm: 380,
    mag: 15,
    reloadTime: 1.5,
    pellets: 1,
    spreadBase: 0.4,
    spreadMax: 2.6,
    spreadPerShot: 0.5,
    recoil: 0.5,
    range: 70,
    falloffStart: 18,
  },
};

const RARITY_WEIGHT: Record<string, number> = {
  common: 46,
  rare: 27,
  military: 16,
  tech: 8,
  prototype: 3,
};

export const RARITY_COLORS: Record<string, string> = {
  common: "#9aa5ad",
  rare: "#4f9dff",
  military: "#c07cff",
  tech: "#ffb020",
  prototype: "#ff4d6d",
};

function weaponItem(id: string, rarity: string): ItemDef {
  const def = WEAPONS[id];
  return { id: `w_${id}`, name: def.name, kind: "weapon", rarity: rarity as ItemDef["rarity"], weaponId: id };
}

export const ITEM_DEFS: ItemDef[] = [
  weaponItem("P-Side", "common"),
  weaponItem("SM-Vector", "rare"),
  weaponItem("AR-4", "military"),
  weaponItem("DMR-Lance", "tech"),
  weaponItem("SG-12", "rare"),
  { id: "plate", name: "Armour Plate", kind: "armour", rarity: "common", amount: 50 },
  { id: "vest", name: "Armour Vest", kind: "armour", rarity: "rare", amount: 100 },
  { id: "bandage", name: "Bandage", kind: "heal", rarity: "common", healAmount: 45 },
  { id: "medkit", name: "Med Kit", kind: "heal", rarity: "military", healAmount: 100 },
  { id: "ammo", name: "Ammo Cache", kind: "ammo", rarity: "common", amount: 120 },
  { id: "scanner", name: "Scanner", kind: "scanner", rarity: "tech", amount: 1 },
  { id: "material", name: "Salvage", kind: "material", rarity: "common", amount: 1 },
];

export function lootTable(): { item: ItemDef; weight: number }[] {
  const table: { item: ItemDef; weight: number }[] = [];
  for (const def of ITEM_DEFS) {
    table.push({ item: def, weight: RARITY_WEIGHT[def.rarity] ?? 10 });
  }
  // Weapons are rarer than consumables.
  for (const entry of table) {
    if (entry.item.kind === "weapon") entry.weight *= 0.55;
    if (entry.item.kind === "scanner") entry.weight *= 0.3;
  }
  return table;
}
