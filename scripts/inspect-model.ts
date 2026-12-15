import { Match } from "../src/game/match";

const match = new Match(4242, {}, { autoPilot: true });
let perceivedTicks = 0;
let ticks = 0;
while (match.phase !== "over" && ticks < 60 * 60 * 25) {
  match.update(1 / 60);
  ticks += 1;
  let perceived = false;
  for (const bot of match.bots) {
    const c = bot.brain.contacts.get(match.player.id);
    if (c && match.clock * 1000 - c.seenAt < 2000) {
      perceived = true;
      break;
    }
  }
  if (perceived) perceivedTicks += 1;
}
console.log("ticks", ticks, "perceivedTicks", perceivedTicks);
console.log("model samples", match.matchModel.samples);
console.log("lane", match.matchModel.laneSummary());
console.log("pressure sector", match.matchModel.dominantPressureSector());
