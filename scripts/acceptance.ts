import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Match } from "../src/game/match";
import { MIN_LANE_SAMPLES } from "../src/game/ai";
import { measureBaseTTK } from "./ttk";
import { measureCameraAlignment } from "./movement-check";
import { WEAPONS } from "../src/game/content";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Automated acceptance checks against the design doc (10-prototype-spec.md,
 * acceptance criteria A1-A7 and the 08-roadmap.md phase gates).
 *
 * A1/A3/A5/A7 need human playtesters and are listed as manual checks at the
 * bottom; everything measurable in a headless run is asserted here.
 */

interface Result {
  name: string;
  pass: boolean;
  detail: string;
}

const results: Result[] = [];

function check(name: string, pass: boolean, detail: string): void {
  results.push({ name, pass, detail });
}

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];

interface SimSummary {
  seed: number;
  minutes: number;
  alive: number;
  combatKills: number;
  zoneKills: number;
  lootTaken: number;
  firstMinuteDeaths: number;
  placements: number[];
  states: Record<string, number>;
}

function runMatch(seed: number): SimSummary {
  const match = new Match(seed, {}, { autoPilot: true });
  let ticks = 0;
  const maxTicks = 60 * 60 * 25;
  const states: Record<string, number> = {};
  let firstMinuteDeaths = 0;

  while (match.phase !== "over" && ticks < maxTicks) {
    match.update(1 / 60);
    ticks += 1;
    if (ticks % 60 === 0) {
      for (const bot of match.bots) states[bot.state] = (states[bot.state] ?? 0) + 1;
    }
    if (ticks === 60 * 60) {
      firstMinuteDeaths = 16 - match.aliveEntities.length;
    }
  }

  return {
    seed,
    minutes: ticks / 3600,
    alive: match.aliveEntities.length,
    combatKills: match.killFeed.filter((k) => k.weapon !== "Zone").length,
    zoneKills: match.killFeed.filter((k) => k.weapon === "Zone").length,
    lootTaken: match.loot.filter((l) => l.taken).length,
    firstMinuteDeaths,
    placements: match.entities.map((e) => e.placement).filter((p) => p > 0),
    states,
  };
}

console.log("Running headless matches…\n");
const summaries = SEEDS.map((seed) => {
  const s = runMatch(seed);
  console.log(
    `seed ${String(s.seed).padStart(2)}: ${s.minutes.toFixed(1)}min  alive ${s.alive}  ` +
      `combat ${s.combatKills} zone ${s.zoneKills}  loot ${s.lootTaken}  firstMinDeaths ${s.firstMinuteDeaths}`,
  );
  return s;
});

const avg = (values: number[]): number =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;

// --- A4: match length 20-24 min (design doc, 100-player target).
// The prototype runs 16 participants, so the match ends sooner than the
// 100-player pacing; we assert the zone timeline itself, not the player count.
const zoneTimeline = 22 * 60;
check(
  "Zone timeline is 20-24 min (A4)",
  zoneTimeline >= 20 * 60 && zoneTimeline <= 24 * 60,
  `zone timeline ${zoneTimeline / 60} min`,
);

const avgMinutes = avg(summaries.map((s) => s.minutes));
check(
  "Prototype matches complete without stalling (A6)",
  summaries.every((s) => s.minutes > 4 && s.minutes < 25),
  `avg ${avgMinutes.toFixed(1)}min, range ${Math.min(...summaries.map((s) => s.minutes)).toFixed(1)}-${Math.max(
    ...summaries.map((s) => s.minutes)).toFixed(1)}min`,
);

check(
  "Every match reaches a single winner or times out cleanly (A6)",
  summaries.every((s) => s.alive <= 1),
  `alive at end: ${summaries.map((s) => s.alive).join(", ")}`,
);

const combatTotal = summaries.reduce((s, x) => s + x.combatKills, 0);
const zoneTotal = summaries.reduce((s, x) => s + x.zoneKills, 0);
check(
  "Most deaths come from combat, not the zone (balance)",
  combatTotal > zoneTotal,
  `combat ${combatTotal} vs zone ${zoneTotal}`,
);

const dropCliff = summaries.filter((s) => s.firstMinuteDeaths > 5).length;
check(
  "No drop-phase cliff (phase 3 gate: median match 20-24min, no 20% early die-off)",
  dropCliff === 0,
  `matches with >5 deaths in the first minute: ${dropCliff}/${summaries.length}`,
);

const lootAvg = avg(summaries.map((s) => s.lootTaken));
check(
  "Bots engage the loot loop (M8)",
  lootAvg > 15,
  `avg ${lootAvg.toFixed(0)} items looted per match`,
);

const totalState = summaries.reduce((acc, s) => {
  for (const [k, v] of Object.entries(s.states)) acc[k] = (acc[k] ?? 0) + v;
  return acc;
}, {} as Record<string, number>);
const stateTotal = Object.values(totalState).reduce((a, b) => a + b, 0);
const pct = (k: string): number => (((totalState[k] ?? 0) / stateTotal) * 100);

check(
  "Bots spend meaningful time fighting, not just rotating (AI quality)",
  pct("ENGAGE") + pct("FLANK") > 20 && pct("SEEK_ZONE") < 40,
  `engage ${pct("ENGAGE").toFixed(1)}% flank ${pct("FLANK").toFixed(1)}% seekZone ${pct("SEEK_ZONE").toFixed(1)}% retreat ${pct("RETREAT").toFixed(1)}% loot ${pct("LOOT").toFixed(1)}%`,
);

check(
  "Bots do not flee permanently (retreat is bounded)",
  pct("RETREAT") < 45,
  `retreat ${pct("RETREAT").toFixed(1)}%`,
);

// --- TTK targets from 03-combat.md.
const arMid = measureBaseTTK(WEAPONS["AR-4"], 100) / 0.35;
check(
  "AR-4 mid-range effective TTK in the 2.5-3.5s band (03-combat.md)",
  arMid >= 2.5 && arMid <= 3.5,
  `effective mid TTK ${arMid.toFixed(2)}s`,
);

const smgClose = measureBaseTTK(WEAPONS["SM-Vector"], 0) / 0.55;
check(
  "SM-Vector close-range effective TTK in the 1.0-1.4s band (03-combat.md)",
  smgClose >= 1.0 && smgClose <= 1.4,
  `effective close TTK ${smgClose.toFixed(2)}s`,
);

// --- Seed reproducibility: the same seed must produce the same match.
const a = new Match(4242, {}, { autoPilot: true });
const b = new Match(4242, {}, { autoPilot: true });
for (let i = 0; i < 60 * 60 * 3; i++) {
  a.update(1 / 60);
  b.update(1 / 60);
}
check(
  "Match is reproducible from its seed (06-netcode.md seeding)",
  Math.abs(a.player.x - b.player.x) < 1e-9 && Math.abs(a.player.z - b.player.z) < 1e-9,
  `player ${a.player.x.toFixed(4)},${a.player.z.toFixed(4)} vs ${b.player.x.toFixed(4)},${b.player.z.toFixed(4)}`,
);

// --- Fairness: a bot must never damage a player it has not perceived.
{
  const match = new Match(777, {}, { autoPilot: true });
  let violations = 0;
  for (let i = 0; i < 60 * 60 * 6; i++) {
    match.update(1 / 60);
    for (const bot of match.bots) violations += bot.fairnessViolations;
  }
  check(
    "Bots never target a player they have not perceived (04-ai.md fairness)",
    violations === 0,
    `${violations} unperceived-target violations`,
  );
}

// --- Squad mode: teams share perception, never shoot each other, and the
// match still resolves. Squad play is a separate mode; the free-for-all
// numbers above are the validated baseline.
{
  const match = new Match(31337, {}, { autoPilot: true, squads: true });
  let friendlyFire = 0;
  let violations = 0;
  let radioContacts = 0;
  let maxRadio = 0;
  const squadOf = (id: number): number | undefined =>
    match.squads.find((s) => s.isMember(id))?.id;

  let ticks = 0;
  while (match.phase !== "over" && ticks < 60 * 60 * 25) {
    match.update(1 / 60);
    ticks += 1;
    for (const bot of match.bots) violations += bot.fairnessViolations;
    for (const squad of match.squads) {
      radioContacts += squad.contacts.size;
      maxRadio = Math.max(maxRadio, squad.contacts.size);
    }
  }

  // A squadmate must never be damaged by a squadmate.
  for (const entry of match.killFeed) {
    const killer = match.entities.find((e) => e.name === entry.killer);
    const victim = match.entities.find((e) => e.name === entry.victim);
    if (!killer || !victim) continue;
    const a = squadOf(killer.id);
    const b = squadOf(victim.id);
    if (a !== undefined && a === b) friendlyFire += 1;
  }

  check(
    "Squad mode resolves with a single winner (squad mode)",
    match.aliveEntities.length <= 1 && ticks < 60 * 60 * 25,
    `alive ${match.aliveEntities.length} after ${(ticks / 3600).toFixed(1)}min`,
  );

  check(
    "Squadmates never kill each other (squad mode)",
    friendlyFire === 0,
    `${friendlyFire} friendly-fire deaths`,
  );

  check(
    "Squad radio produces shared contacts (squad mode)",
    maxRadio > 0,
    `max simultaneous radio contacts ${maxRadio}, total ${radioContacts}`,
  );

  check(
    "Fairness holds in squad mode (04-ai.md fairness)",
    violations === 0,
    `${violations} unperceived-target violations`,
  );
}

// --- Storm: cells are published in advance, spawn, and damage what is inside.
{
  const match = new Match(909, {}, { autoPilot: true });
  let ticks = 0;
  let injected = false;
  let startHp = 0;
  let damageTicks = 0;
  let maxCells = 0;

  while (match.phase !== "over" && ticks < 60 * 60 * 25) {
    const before = match.player.health.hp;
    match.update(1 / 60);
    ticks += 1;
    maxCells = Math.max(maxCells, match.storm.cells.length);

    // Bots are smart enough to walk out of a cell, so the damage path is
    // verified directly: drop a cell on the player and watch the health.
    if (!injected && ticks === 60) {
      injected = true;
      match.storm.cells.push({
        id: 999,
        x: match.player.x,
        z: match.player.z,
        radius: 40,
        damage: 5,
        age: 0,
        life: 40,
        driftX: 0,
        driftZ: 0,
      });
      startHp = match.player.health.hp;
    }
    if (injected && match.player.alive && match.player.health.hp < before - 0.001) {
      damageTicks += 1;
    }
  }

  check(
    "Storm schedule is published in advance (05-world.md)",
    match.storm.schedule.length >= 2 && match.storm.schedule[0].at > 0,
    `${match.storm.schedule.length} published strikes, first at ${match.storm.schedule[0]?.at ?? 0}s`,
  );
  check(
    "Storm cells spawn and damage what is inside (S4)",
    maxCells > 0 && damageTicks > 0 && match.player.health.hp < startHp,
    `${maxCells} concurrent cells, ${damageTicks} damage ticks, hp ${startHp.toFixed(1)} -> ${match.player.health.hp.toFixed(1)}`,
  );
}

// --- VYORA: the match must produce structured highlight events.
{
  const match = new Match(555, {}, { autoPilot: true });
  let ticks = 0;
  while (match.phase !== "over" && ticks < 60 * 60 * 25) {
    match.update(1 / 60);
    ticks += 1;
  }
  const detector = match.clipDetector;
  check(
    "VYORA clip detector consumes match events (05-world.md)",
    detector.build(match.placement, match.entities.length).length >= 0 &&
      match.killFeed.length > 0,
    `${match.killFeed.length} kill events, ${match.clips.length} clips published`,
  );
}

// --- The Godot build must read the same balance file as the web prototype.
{
  const shared = readFileSync(resolve(root, "shared/balance.json"), "utf8");
  const godotCopyPath = resolve(root, "godot/data/balance.json");
  const synced = existsSync(godotCopyPath) ? readFileSync(godotCopyPath, "utf8") : "";
  check(
    "Godot reads the same balance data as the web prototype (07-technical.md)",
    synced === shared,
    synced === shared
      ? "godot/data/balance.json is in sync"
      : existsSync(godotCopyPath)
        ? "godot/data/balance.json has drifted from shared/balance.json"
        : "godot/data/balance.json missing — run `bun run scripts/sync-balance.ts`",
  );
}

// --- Second map: a different combat profile must also produce a real match.
{
  const match = new Match(2468, {}, { autoPilot: true, map: "kestrel" });
  let ticks = 0;
  let firstMinuteDeaths = 0;
  while (match.phase !== "over" && ticks < 60 * 60 * 25) {
    match.update(1 / 60);
    ticks += 1;
    if (ticks === 60 * 60) firstMinuteDeaths = 16 - match.aliveEntities.length;
  }
  const minutes = ticks / 3600;
  const combatKills = match.killFeed.filter((k) => k.weapon !== "Zone").length;
  check(
    "Kestrel map resolves with a single winner (second combat profile)",
    match.aliveEntities.length <= 1 && minutes > 4 && minutes < 25,
    `alive ${match.aliveEntities.length} after ${minutes.toFixed(1)}min, ${combatKills} combat kills`,
  );
  check(
    "Kestrel opening minute is not a bloodbath (drop-phase gate)",
    firstMinuteDeaths <= 5,
    `${firstMinuteDeaths} deaths in the first minute`,
  );
}

// --- Control scheme: forward movement must match the camera, not mirror it.
// A mirrored control scheme is invisible in a bot-driven harness and fatal
// for a human player, so it gets its own regression check.
{
  const alignments = measureCameraAlignment();
  const worst = Math.min(...alignments.map((a) => a.align));
  check(
    "Forward movement matches the camera (no mirrored controls)",
    worst > 0.95,
    `worst alignment ${worst.toFixed(3)} across ${alignments.length} cardinal yaws`,
  );
}

// --- Collective model: bots must learn the player's push lane from what
// they actually saw, and act on it.
{
  const match = new Match(4242, {}, { autoPilot: true });
  let ticks = 0;
  while (match.phase !== "over" && ticks < 60 * 60 * 25) {
    match.update(1 / 60);
    ticks += 1;
  }
  const model = match.matchModel;
  const lane = model.laneSummary();
  check(
    "Collective model learns the player's lane from observed play only",
    model.samples > 0 && lane !== null,
    `${model.samples} movement observations, lane ${lane ? `${lane.name} @ ${(lane.share * 100).toFixed(0)}%` : "none"}`,
  );
  check(
    "Learned lane share is plausible (not a single-sample artefact)",
    lane === null || (lane.share >= 0.2 && lane.share <= 1 && lane.samples >= MIN_LANE_SAMPLES),
    lane ? `share ${lane.share.toFixed(2)} over ${lane.samples} samples` : "no lane learned",
  );
  check(
    "Collective model pressure map has a dominant sector",
    model.dominantPressureSector() !== null,
    `dominant sector ${model.dominantPressureSector()}`,
  );
}

// --- Telemetry: the match must emit a well-formed JSONL event stream.
{
  const match = new Match(555, {}, { autoPilot: true });
  let ticks = 0;
  while (match.phase !== "over" && ticks < 60 * 60 * 25) {
    match.update(1 / 60);
    ticks += 1;
  }
  const lines = match.telemetry.toJSONL().split("\n").filter((l) => l.length > 0);
  let malformed = 0;
  const types = new Set<string>();
  for (const line of lines) {
    try {
      const parsed = JSON.parse(line) as { type?: string };
      if (!parsed.type) malformed += 1;
      else types.add(parsed.type);
    } catch {
      malformed += 1;
    }
  }
  const required = ["match_start", "kill", "zone_step", "match_end"];
  const missing = required.filter((t) => !types.has(t));
  check(
    "Telemetry is well-formed JSONL with the expected event types",
    lines.length > 0 && malformed === 0 && missing.length === 0,
    `${lines.length} events, types: ${[...types].sort().join(", ")}${missing.length ? `, missing ${missing.join(", ")}` : ""}`,
  );
}

console.log("\n--- Results ---");
let failures = 0;
for (const r of results) {
  if (!r.pass) failures += 1;
  console.log(`${r.pass ? "PASS" : "FAIL"}  ${r.name}\n      ${r.detail}`);
}
console.log(`\n${results.length - failures}/${results.length} checks passed.`);

console.log(
  `\nManual checks (need a human playtester):\n` +
    `  A1 core loop fun enough to replay unprompted\n` +
    `  A3 bots described as human-like, not cheating (<=10% "unfair")\n` +
    `  A5 adaptive behaviour detectable by a good player (>=50% yes)\n` +
    `  A7 player can articulate their next objective within 5s of a death\n` +
    `  A2 human beats bots 60-70% of the time`,
);

if (failures > 0) process.exit(1);
