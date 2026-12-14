import { WEAPONS } from "./balance";
import type { ItemDef } from "./types";

export { WEAPONS };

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
