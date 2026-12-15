import { Match } from "../src/game/match";

/**
 * Camera alignment: does W move the player where the camera looks?
 *
 * Returns the alignment (cosine) between the direction the player travelled
 * and the camera's forward vector for each of four cardinal yaws. A value of
 * 1.0 means the controls are not mirrored; -1.0 means they are inverted.
 */
export function measureCameraAlignment(): { yaw: number; align: number }[] {
  const match = new Match(7, {}, { autoPilot: false });
  const p = match.player;
  const results: { yaw: number; align: number }[] = [];

  for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    p.x = 0;
    p.z = 0;
    p.vx = 0;
    p.vz = 0;
    p.yaw = yaw;
    match.playerInput.forward = 1;
    match.playerInput.strafe = 0;
    match.playerInput.yaw = yaw;
    for (let i = 0; i < 30; i++) match.update(1 / 60);
    const expected = { x: Math.sin(yaw), z: -Math.cos(yaw) };
    const actual = { x: p.x, z: p.z };
    const len = Math.hypot(actual.x, actual.z) || 1;
    const dot = (actual.x / len) * expected.x + (actual.z / len) * expected.z;
    results.push({ yaw, align: dot });
  }
  return results;
}

if (process.argv[1]?.endsWith("movement-check.ts")) {
  for (const r of measureCameraAlignment()) {
    console.log(`yaw ${r.yaw.toFixed(2)}  align ${r.align.toFixed(2)}`);
  }
}
