import { Match } from "../src/game/match";

const match = new Match(909, {}, { autoPilot: true });
let ticks = 0;
while (match.phase !== "over" && ticks < 60 * 60 * 25) {
  match.update(1 / 60);
  ticks += 1;
  const cell = match.storm.cells[0];
  if (cell) {
    match.player.x = cell.x;
    match.player.z = cell.z;
    if (ticks % 30 === 0) {
      console.log(
        `t=${(ticks / 60).toFixed(1)}s cells=${match.storm.cells.length} r=${cell.radius.toFixed(1)} dmg=${match.storm.damageAt(cell.x, cell.z).toFixed(2)} hp=${match.player.health.hp.toFixed(1)}`,
      );
    }
  }
  if (ticks > 60 * 60 * 12) break;
}
console.log("storm schedule", match.storm.schedule);
