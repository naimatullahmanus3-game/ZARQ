import { Match } from "../src/game/match";

let botShots = 0;
let botHits = 0;

const m = new Match(
  5,
  {
    onShot: (_s, _w, r) => {
      if (_s.kind === "bot") {
        botShots++;
        if (r.hit) botHits++;
      }
    },
  },
  { autoPilot: true },
);

let ticks = 0;
while (m.phase !== "over" && ticks < 60 * 60 * 26) {
  m.update(1 / 60);
  ticks++;
}

console.log(
  `ended after ${(ticks / 3600).toFixed(1)} min; alive ${m.aliveEntities.length}; bot shots ${botShots}; bot hits ${botHits}; hit rate ${((botHits / Math.max(1, botShots)) * 100).toFixed(1)}%`,
);

for (const b of m.bots.slice(10, 15)) {
  console.log(
    `${b.position.name} ${b.state} hp${Math.round(b.position.health.hp)} ammo${b.position.primary?.ammo} pos ${b.position.x.toFixed(0)},${b.position.z.toFixed(0)} contacts ${b.brain.contacts.size} target ${b.brain.targetId}`,
  );
}
