import { Match } from "../src/game/match";

const seeds = [123456, 4242, 999, 31337];
for (const seed of seeds) {
  const match = new Match(seed, {}, { autoPilot: true });
  let ticks = 0;
  const maxTicks = 60 * 60 * 25;
  const stateCount: Record<string, number> = {};
  while (match.phase !== "over" && ticks < maxTicks) {
    match.update(1 / 60);
    ticks++;
    if (ticks % 60 === 0) for (const b of match.bots) stateCount[b.state] = (stateCount[b.state] ?? 0) + 1;
  }
  const kills = match.killFeed.filter((k) => k.weapon !== "Zone").length;
  const zoneKills = match.killFeed.filter((k) => k.weapon === "Zone").length;
  const total = Object.values(stateCount).reduce((s, v) => s + v, 0);
  const pct = (k: string) => (((stateCount[k] ?? 0) / total) * 100).toFixed(1);
  console.log(
    `seed ${seed}: mins ${(ticks / 3600).toFixed(1)} alive ${match.aliveEntities.length} ` +
      `combatKills ${kills} zoneKills ${zoneKills} loot ${match.loot.filter((l) => l.taken).length}/${match.loot.length} ` +
      `states ENG ${pct("ENGAGE")} FLK ${pct("FLANK")} RET ${pct("RETREAT")} ZONE ${pct("SEEK_ZONE")} LOOT ${pct("LOOT")} ROT ${pct("ROTATE")}`,
  );
}
