"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { Match, type CombatAnalysis } from "./match";
import { Renderer } from "./renderer";
import { MAP_HALF } from "./core";
import { RARITY_COLORS } from "./content";
import type { Clip } from "./clips";
import type { MapVariant } from "./map";

interface HudState {
  hp: number;
  armour: number;
  ammo: number;
  mag: number;
  reserve: number;
  weapon: string;
  reloading: boolean;
  alive: boolean;
  kills: number;
  remaining: number;
  clock: string;
  zonePhase: string;
  zoneSeconds: number;
  weather: string;
  prompt: string;
  zoneDamage: number;
  dropPhase: boolean;
  dropOptions: string[];
  selectedDrop: boolean;
  dropIndex: number;
  /** Storm warning: distance to the nearest cell edge, negative = inside. */
  stormClearance: number;
  stormEta: number;
  squads: { name: string; alive: number; focus: boolean }[];
}

const EMPTY_HUD: HudState = {
  hp: 100,
  armour: 0,
  ammo: 0,
  mag: 30,
  reserve: 90,
  weapon: "AR-4",
  reloading: false,
  alive: true,
  kills: 0,
  remaining: 16,
  clock: "22:00",
  zonePhase: "Waiting",
  zoneSeconds: 60,
  weather: "Clear",
  prompt: "",
  zoneDamage: 0.4,
  dropPhase: true,
  dropOptions: [],
  selectedDrop: false,
  dropIndex: 0,
  stormClearance: 999,
  stormEta: -1,
  squads: [],
};

export default function GameClient() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const matchRef = useRef<Match | null>(null);
  const rendererRef = useRef<Renderer | null>(null);
  const keysRef = useRef<Set<string>>(new Set());
  const mouseRef = useRef({ left: false, right: false, dx: 0, dy: 0 });
  const pointerLockedRef = useRef(false);
  const thirdPersonRef = useRef(false);
  const [hud, setHud] = useState<HudState>(EMPTY_HUD);
  const [started, setStarted] = useState(false);
  const [debug, setDebug] = useState(false);
  const [hitmarker, setHitmarker] = useState<"hit" | "armour" | "kill" | null>(null);
  const [damageArcs, setDamageArcs] = useState<{ id: number; angle: number }[]>([]);
  const [killFeed, setKillFeed] = useState<{ id: number; text: string }[]>([]);
  const [result, setResult] = useState<{ placement: number; analysis: CombatAnalysis; clips: Clip[] } | null>(null);
  const [pointerLockBlocked, setPointerLockBlocked] = useState(false);
  const [debugLines, setDebugLines] = useState<string[]>([]);
  const [squadMode, setSquadMode] = useState(false);
  const [mapVariant, setMapVariant] = useState<MapVariant>("quartermaster");

  const startGame = useCallback(
    (squads: boolean, map: MapVariant) => {
      if (matchRef.current) return;
      const canvas = canvasRef.current;
      if (!canvas) return;

      const seed = Math.floor(Math.random() * 1_000_000);
      const match = new Match(
        seed,
        {
          onHit: (feedback) => {
            setHitmarker(feedback.kind);
            window.setTimeout(() => setHitmarker(null), 140);
          },
          onDamageTaken: (indicator) => {
            setDamageArcs((prev) => [...prev.slice(-4), { id: Date.now() + Math.random(), angle: indicator.angle }]);
            window.setTimeout(() => setDamageArcs((prev) => prev.slice(1)), 1400);
          },
          onKill: (entry) => {
            setKillFeed((prev) => [
              ...prev.slice(-4),
              { id: Date.now() + Math.random(), text: `${entry.killer} ▸ ${entry.victim} [${entry.weapon}]` },
            ]);
            window.setTimeout(() => setKillFeed((prev) => prev.slice(1)), 6000);
          },
          onShot: (shooter, _weapon, result) => {
            const renderer = rendererRef.current;
            if (!renderer) return;
            const eye = new THREE.Vector3(shooter.x, shooter.y + 1.62, shooter.z);
            const end = new THREE.Vector3(result.pointX, result.pointY, result.pointZ);
            renderer.addTracer(eye, end);
          },
          onMatchEnd: (placement, analysis) => {
            setResult({ placement, analysis, clips: match.clips });
            document.exitPointerLock?.();
          },
        },
        { squads, map },
      );
      matchRef.current = match;
      rendererRef.current = new Renderer(canvas, match.greybox);
      setStarted(true);
    },
    [],
  );

  useEffect(() => {
    if (!started) return;
    const canvas = canvasRef.current;
    const match = matchRef.current;
    const renderer = rendererRef.current;
    if (!canvas || !match || !renderer) return;

    const onKeyDown = (e: KeyboardEvent) => {
      keysRef.current.add(e.code);
      if (e.code === "Tab") {
        e.preventDefault();
        thirdPersonRef.current = !thirdPersonRef.current;
      }
      if (e.code === "KeyR") match.playerInput.reload = true;
      if (e.code === "KeyF") match.playerInput.interact = true;
      if (e.code === "F3") setDebug((d) => !d);
      if (e.code === "Digit1") match.selectDrop(0);
      if (e.code === "Digit2") match.selectDrop(1);
      if (e.code === "Digit3") match.selectDrop(2);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code);
      if (e.code === "KeyR") match.playerInput.reload = false;
      if (e.code === "KeyF") match.playerInput.interact = false;
    };
    const onMouseDown = (e: MouseEvent) => {
      if (e.button === 0) mouseRef.current.left = true;
      if (e.button === 2) mouseRef.current.right = true;
    };
    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 0) mouseRef.current.left = false;
      if (e.button === 2) mouseRef.current.right = false;
    };
    const onMouseMove = (e: MouseEvent) => {
      if (pointerLockedRef.current) {
        mouseRef.current.dx += e.movementX;
        mouseRef.current.dy += e.movementY;
      }
    };
    const onContext = (e: Event) => e.preventDefault();
    const onResize = () => renderer.resize();
    const onPointerLockChange = () => {
      pointerLockedRef.current = document.pointerLockElement === canvas;
      if (!pointerLockedRef.current) {
        mouseRef.current.left = false;
        mouseRef.current.right = false;
      }
    };
    const onLockError = () => setPointerLockBlocked(true);

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mouseup", onMouseUp);
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("resize", onResize);
    document.addEventListener("pointerlockchange", onPointerLockChange);
    document.addEventListener("pointerlockerror", onLockError);
    canvas.addEventListener("contextmenu", onContext);

    let raf = 0;
    let last = performance.now();
    let acc = 0;
    const FIXED = 1 / 60;

    const frame = () => {
      raf = requestAnimationFrame(frame);
      const now = performance.now();
      let dt = (now - last) / 1000;
      last = now;
      if (dt > 0.25) dt = 0.25;
      acc += dt;

      const input = match.playerInput;
      const keys = keysRef.current;
      input.forward = (keys.has("KeyW") ? 1 : 0) - (keys.has("KeyS") ? 1 : 0);
      input.strafe = (keys.has("KeyD") ? 1 : 0) - (keys.has("KeyA") ? 1 : 0);
      input.jump = keys.has("Space");
      input.sprint = keys.has("ShiftLeft") || keys.has("ShiftRight");
      input.crouch = keys.has("ControlLeft") || keys.has("KeyC");
      input.fire = mouseRef.current.left;
      input.aim = mouseRef.current.right;
      // Mouse look: moving the mouse right must turn the view right, which
      // means the yaw has to increase (the camera direction is
      // (sin yaw, -cos yaw) and its screen-right is (cos yaw, sin yaw)).
      input.yaw += mouseRef.current.dx * 0.0022;
      input.pitch = Math.max(-1.4, Math.min(1.4, input.pitch - mouseRef.current.dy * 0.0022));
      mouseRef.current.dx = 0;
      mouseRef.current.dy = 0;

      let steps = 0;
      while (acc >= FIXED && steps < 5) {
        match.update(FIXED);
        acc -= FIXED;
        steps += 1;
      }
      if (steps === 5) acc = 0;

      renderer.syncEntities(match);
      renderer.syncLoot(match.loot);
      renderer.syncZone(match);
      renderer.syncStorm(match);
      renderer.syncObjective(match);
      renderer.applyWeather(match);
      renderer.updateCamera(match, thirdPersonRef.current);
      renderer.updateEffects(dt);
      renderer.render();

      // Interaction prompt.
      const reach = match.lootInReach;
      if (reach && match.playerInput.interact) {
        match.pickup(reach);
        match.playerInput.interact = false;
      }
    };
    raf = requestAnimationFrame(frame);

    const hudInterval = window.setInterval(() => {
      const p = match.player;
      const weapon = p.activeSlot === 0 ? p.primary : p.secondary;
      setHud({
        hp: Math.max(0, Math.round(p.health.hp)),
        armour: Math.round(p.health.armour),
        ammo: weapon?.ammo ?? 0,
        mag: weapon?.def.mag ?? 30,
        reserve: weapon?.reserve ?? 0,
        reloading: (weapon?.reloading ?? 0) > 0,
        weapon: weapon?.def.name ?? "-",
        alive: p.alive,
        kills: p.kills,
        remaining: match.aliveEntities.length,
        clock: match.matchClock,
        zonePhase: match.zone.phase === "shrinking" ? "Shrinking" : match.zone.isFinal ? "Final" : "Waiting",
        zoneSeconds: Math.round(match.zone.secondsRemaining),
        weather: match.weather.label,
        prompt: match.lootInReach ? "F — pick up" : "",
        zoneDamage: match.zone.damage,
        dropPhase: match.phase === "drop",
        dropOptions: match.dropOptions.map((o) => o.label),
        selectedDrop: match.dropSelected,
        dropIndex: match.dropIndex,
        stormClearance: match.storm.clearance(p.x, p.z),
        stormEta: match.storm.secondsUntilNext(match.elapsed),
        squads: match.squads.map((squad) => ({
          name: squad.name,
          alive: squad.memberIds.filter((id) => match.entities.some((e) => e.id === id && e.alive)).length,
          focus: squad.focusId !== null,
        })),
      });
      if (debug) {
        const lines: string[] = [];
        lines.push(`seed ${match.seed}`);
        lines.push(`phase ${match.phase}  t ${match.elapsed.toFixed(1)}`);
        lines.push(`zone step ${match.zone.step} scale ${match.zone.scaleFraction.toFixed(2)}`);
        lines.push(`weather ${match.weather.label} vis ${match.weather.visibility}`);
        lines.push(`alive ${match.aliveEntities.length}  storm cells ${match.storm.cells.length}`);
        for (const squad of match.squads) {
          lines.push(
            `${squad.name} focus ${squad.focusId ?? "-"} point ${squad.pointId ?? "-"} radio ${squad.contacts.size} flank ${squad.flankSide}`,
          );
        }
        for (const bot of match.bots.slice(0, 6)) {
          lines.push(
            `${bot.position.name} ${bot.state} hp${Math.round(bot.position.health.hp)} conf${bot.brain.targetConfidence.toFixed(2)} ` +
              `range${bot.brain.model.preferredRange.toFixed(0)} aggr${bot.brain.model.aggression.toFixed(2)} skl${bot.brain.model.skill.toFixed(2)} ` +
              `cont${bot.brain.contacts.size}`,
          );
        }
        setDebugLines(lines);
      }
    }, 250);

    return () => {
      cancelAnimationFrame(raf);
      window.clearInterval(hudInterval);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mouseup", onMouseUp);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("pointerlockchange", onPointerLockChange);
      document.removeEventListener("pointerlockerror", onLockError);
      canvas.removeEventListener("contextmenu", onContext);
    };
  }, [started, debug]);

  const requestLock = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const request = canvas.requestPointerLock() as unknown as Promise<void> | undefined;
    if (request && typeof request.catch === "function") {
      request.catch(() => setPointerLockBlocked(true));
    }
  };

  const restart = () => {
    matchRef.current = null;
    rendererRef.current = null;
    setResult(null);
    setStarted(false);
  };

  const downloadFeed = () => {
    if (!result) return;
    const payload = {
      title: "ZARQ — match highlights",
      match: {
        seed: matchRef.current?.seed ?? 0,
        placement: result.placement,
        operators: matchRef.current?.entities.length ?? 0,
        kills: result.analysis.kills,
        deaths: result.analysis.deaths,
        damageDealt: Math.round(result.analysis.damageDealt),
        damageTaken: Math.round(result.analysis.damageTaken),
        headshotRate: result.analysis.headshotRate,
        averageEngagementRange: result.analysis.averageEngagementRange,
      },
      clips: result.clips,
      botAdaptation: result.analysis.botAdaptation,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `zarq-highlights-${matchRef.current?.seed ?? 0}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const downloadTelemetry = () => {
    const match = matchRef.current;
    if (!match) return;
    const blob = new Blob([match.telemetry.toJSONL()], { type: "application/x-ndjson" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `zarq-telemetry-${match.seed}.jsonl`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-black">
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />

      {!started && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/80 p-6">
          <div className="max-w-xl space-y-4 text-zinc-200">
            <h1 className="text-3xl font-bold tracking-tight text-white">ZARQ — Vertical Slice</h1>
            <p className="text-sm leading-relaxed text-zinc-400">
              Tactical battle royale prototype: one greybox map, 15 adaptive bots, a shrinking polygon zone,
              dynamic weather, and a loot loop. Single player only — the prototype validates the design,
              not the netcode.
            </p>
            <div className="grid grid-cols-2 gap-2 text-xs text-zinc-400">
              <div>WASD move · Shift sprint · Ctrl crouch · Space jump</div>
              <div>Mouse look · LMB fire · RMB aim · R reload</div>
              <div>F pick up · Tab third person · F3 debug overlay</div>
              <div>Click the canvas for mouse look</div>
            </div>
            <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={squadMode}
                onChange={(e) => setSquadMode(e.target.checked)}
                className="h-3.5 w-3.5 accent-emerald-500"
              />
              Squad mode — bots fight in teams of three and share contacts over the radio
            </label>
            <div className="flex items-center gap-2 text-xs text-zinc-300">
              <span className="text-zinc-500">Map</span>
              {(["quartermaster", "kestrel"] as MapVariant[]).map((m) => (
                <button
                  key={m}
                  onClick={() => setMapVariant(m)}
                  className={`rounded border px-3 py-1 ${
                    mapVariant === m
                      ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                      : "border-zinc-700 text-zinc-400 hover:border-zinc-500"
                  }`}
                >
                  {m === "quartermaster" ? "Quartermaster" : "Kestrel"}
                </button>
              ))}
            </div>
            <button
              onClick={() => {
                startGame(squadMode, mapVariant);
                setTimeout(requestLock, 60);
              }}
              className="rounded-md bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-black hover:bg-emerald-400"
            >
              Deploy
            </button>
            {pointerLockBlocked && (
              <p className="text-xs text-amber-400">
                Pointer lock was refused in this frame. Mouse look requires a click on the canvas; the game is
                otherwise playable with keyboard only.
              </p>
            )}
          </div>
        </div>
      )}

      {started && !result && (
        <>
          <Crosshair hit={hitmarker} />
          {hud.dropPhase && (
            <div className="pointer-events-none absolute inset-x-0 top-1/4 flex flex-col items-center gap-2">
              <div className="text-xs uppercase tracking-widest text-zinc-300">
                Select drop — 1 / 2 / 3
              </div>
              <div className="flex gap-3">
                {hud.dropOptions.map((label, i) => (
                  <div
                    key={label}
                    className={`rounded border px-4 py-2 text-sm ${
                      hud.selectedDrop && i === hud.dropIndex
                        ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                        : "border-zinc-700 bg-black/60 text-zinc-400"
                    }`}
                  >
                    {i + 1} — {label}
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="pointer-events-none absolute inset-0">
            <HudOverlay hud={hud} killFeed={killFeed} damageArcs={damageArcs} />
            <Minimap match={matchRef.current} />
            {hud.stormClearance < 60 && hud.stormClearance > -999 && (
              <div className="pointer-events-none absolute inset-x-0 top-16 flex justify-center">
                <div
                  className={`rounded border px-4 py-1.5 text-xs font-semibold uppercase tracking-widest ${
                    hud.stormClearance < 0
                      ? "border-red-500/70 bg-red-950/70 text-red-200"
                      : "border-amber-400/60 bg-amber-950/50 text-amber-200"
                  }`}
                >
                  {hud.stormClearance < 0
                    ? "Storm cell — get out"
                    : `Storm cell ${Math.round(hud.stormClearance)}m away`}
                </div>
              </div>
            )}
            {debug && (
              <pre className="absolute left-3 top-3 max-w-[520px] rounded bg-black/70 p-3 font-mono text-[11px] leading-tight text-emerald-300">
                {debugLines.join("\n")}
              </pre>
            )}
          </div>
          <div className="pointer-events-auto absolute bottom-3 left-1/2 -translate-x-1/2">
            <button
              onClick={requestLock}
              className="rounded bg-black/60 px-3 py-1 text-[11px] text-zinc-400 hover:text-zinc-200"
            >
              Click to capture mouse
            </button>
          </div>
        </>
      )}

      {result && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/85 p-6">
          <div className="w-full max-w-lg space-y-4 rounded-lg border border-zinc-800 bg-zinc-950 p-6 text-zinc-200">
            <h2 className="text-xl font-bold text-white">
              {result.placement === 1 ? "Victory" : `Placed #${result.placement}`}
            </h2>
            <div className="grid grid-cols-3 gap-3 text-xs">
              <Stat label="Kills" value={String(result.analysis.kills)} />
              <Stat label="Deaths" value={String(result.analysis.deaths)} />
              <Stat label="Damage dealt" value={Math.round(result.analysis.damageDealt).toString()} />
              <Stat label="Damage taken" value={Math.round(result.analysis.damageTaken).toString()} />
              <Stat label="Avg engagement" value={`${result.analysis.averageEngagementRange.toFixed(0)}m`} />
              <Stat label="Headshot rate" value={`${Math.round(result.analysis.headshotRate * 100)}%`} />
            </div>
            <div className="rounded border border-emerald-900/60 bg-emerald-950/40 p-3 text-xs leading-relaxed">
              <p className="mb-2 font-semibold text-emerald-300">Combat analysis — what the bots learned</p>
              {result.analysis.botAdaptation.map((line, i) => (
                <p key={i} className="mb-1 text-emerald-200/80">
                  {line}
                </p>
              ))}
            </div>
            <div className="rounded border border-zinc-800 bg-zinc-900/60 p-3 text-xs">
              <p className="mb-2 font-semibold text-amber-300">VYORA highlights</p>
              {result.clips.length === 0 ? (
                <p className="text-zinc-500">
                  No publishable moments this match — the feed stays empty rather than inventing one.
                </p>
              ) : (
                result.clips.map((clip) => (
                  <div key={clip.id} className="mb-2 border-l-2 border-amber-400/60 pl-2">
                    <div className="font-semibold text-zinc-100">
                      {clip.title} <span className="font-normal text-zinc-500">· {clip.duration.toFixed(0)}s</span>
                    </div>
                    <div className="text-zinc-400">{clip.detail}</div>
                  </div>
                ))
              )}
            </div>
            <div className="flex gap-2">
              <button
                onClick={downloadFeed}
                disabled={result.clips.length === 0}
                className="rounded-md border border-zinc-700 px-4 py-2 text-sm font-semibold text-zinc-200 transition-colors hover:border-zinc-500 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Export feed
              </button>
              <button
                onClick={downloadTelemetry}
                className="rounded-md border border-zinc-700 px-4 py-2 text-sm font-semibold text-zinc-200 transition-colors hover:border-zinc-500"
              >
                Export telemetry
              </button>
              <button
                onClick={restart}
                className="rounded-md bg-emerald-500 px-5 py-2 text-sm font-semibold text-black hover:bg-emerald-400"
              >
                New match
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded border border-zinc-800 bg-zinc-900/60 p-2">
      <div className="text-[10px] uppercase tracking-wide text-zinc-500">{label}</div>
      <div className="text-sm font-semibold text-zinc-100">{value}</div>
    </div>
  );
}

function Crosshair({ hit }: { hit: "hit" | "armour" | "kill" | null }) {
  const color = hit === "kill" ? "#ff4d6d" : hit === "armour" ? "#ffb020" : "#ffffff";
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
      <svg width="34" height="34" viewBox="0 0 34 34">
        <circle cx="17" cy="17" r="1.4" fill={hit ? color : "rgba(255,255,255,0.75)"} />
        {hit && (
          <g stroke={color} strokeWidth="1.6" strokeLinecap="round">
            <line x1="11" y1="11" x2="14" y2="14" />
            <line x1="23" y1="11" x2="20" y2="14" />
            <line x1="11" y1="23" x2="14" y2="20" />
            <line x1="23" y1="23" x2="20" y2="20" />
          </g>
        )}
      </svg>
    </div>
  );
}

function HudOverlay({
  hud,
  killFeed,
  damageArcs,
}: {
  hud: HudState;
  killFeed: { id: number; text: string }[];
  damageArcs: { id: number; angle: number }[];
}) {
  const hpPct = Math.max(0, Math.min(100, hud.hp));
  return (
    <>
      <div className="absolute left-4 top-4 space-y-1 text-xs text-zinc-300">
        <div className="text-[11px] uppercase tracking-widest text-zinc-500">{hud.weather} · {hud.zonePhase} {hud.zoneSeconds}s</div>
        <div className="flex items-center gap-2">
          <div className="h-2 w-40 overflow-hidden rounded bg-zinc-800">
            <div className="h-full bg-emerald-500 transition-all" style={{ width: `${hpPct}%` }} />
          </div>
          <span className="tabular-nums">{hud.hp}</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="h-2 w-40 overflow-hidden rounded bg-zinc-800">
            <div className="h-full bg-sky-400 transition-all" style={{ width: `${hud.armour}%` }} />
          </div>
          <span className="tabular-nums">{hud.armour}</span>
        </div>
      </div>

      <div className="absolute right-4 top-4 text-right text-xs text-zinc-300">
        <div className="tabular-nums text-sm font-semibold text-white">{hud.clock}</div>
        <div className="text-[11px] text-zinc-500">alive {hud.remaining} · kills {hud.kills}</div>
        <div className="text-[11px] text-zinc-500">zone damage {hud.zoneDamage.toFixed(1)}/s</div>
      </div>

      <div className="absolute bottom-6 right-6 text-right">
        <div className="text-[11px] uppercase tracking-widest text-zinc-500">{hud.weapon}</div>
        <div className="tabular-nums text-2xl font-semibold text-white">
          {hud.reloading ? "…" : hud.ammo}
          <span className="text-sm text-zinc-500"> / {hud.reserve}</span>
        </div>
        {hud.reloading && <div className="text-[11px] uppercase tracking-widest text-amber-300">Reloading</div>}
        {hud.prompt && <div className="mt-1 text-xs text-amber-300">{hud.prompt}</div>}
      </div>

      <div className="absolute bottom-6 left-6 space-y-1 text-xs text-zinc-400">
        {killFeed.slice(-4).map((entry) => (
          <div key={entry.id} className="text-[11px]">
            {entry.text}
          </div>
        ))}
      </div>

      {damageArcs.map((arc) => (
        <div
          key={arc.id}
          className="absolute left-1/2 top-1/2 h-40 w-40 -translate-x-1/2 -translate-y-1/2"
          style={{ transform: `translate(-50%, -50%) rotate(${arc.angle}rad)` }}
        >
          <div className="absolute left-1/2 top-0 h-3 w-16 -translate-x-1/2 rounded-full bg-red-500/70" />
        </div>
      ))}
    </>
  );
}

function Minimap({ match }: { match: Match | null }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!match || !ref.current) return;
    const canvas = ref.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const size = 190;
    const scale = size / (MAP_HALF * 2);

    const draw = () => {
      ctx.clearRect(0, 0, size, size);
      ctx.fillStyle = "rgba(10,12,16,0.72)";
      ctx.fillRect(0, 0, size, size);

      const toX = (x: number) => (x + MAP_HALF) * scale;
      const toZ = (z: number) => (z + MAP_HALF) * scale;

      // Zone polygon.
      const poly = match.zone.polygon();
      if (poly.length > 2) {
        ctx.beginPath();
        ctx.moveTo(toX(poly[0].x), toZ(poly[0].z));
        for (let i = 1; i < poly.length; i++) ctx.lineTo(toX(poly[i].x), toZ(poly[i].z));
        ctx.closePath();
        ctx.strokeStyle = "#6f9bff";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      // Storm cells.
      for (const cell of match.storm.cells) {
        ctx.fillStyle = "rgba(255,77,109,0.22)";
        ctx.beginPath();
        ctx.arc(toX(cell.x), toZ(cell.z), cell.radius * scale, 0, Math.PI * 2);
        ctx.fill();
      }

      // Loot dots.
      ctx.fillStyle = "rgba(255,210,74,0.65)";
      for (const item of match.loot) {
        if (item.taken) continue;
        ctx.fillRect(toX(item.x) - 0.8, toZ(item.z) - 0.8, 1.6, 1.6);
      }

      // Objective.
      if (match.objective && !match.objective.complete) {
        ctx.strokeStyle = "#ffb020";
        ctx.beginPath();
        ctx.arc(toX(match.objective.x), toZ(match.objective.z), 4, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Enemies the PLAYER has perceived — never the bot's view of the player,
      // which would be a wallhack.
      ctx.fillStyle = "#ff5c6c";
      for (const [id, contact] of match.playerContacts) {
        const target = match.entities.find((e) => e.id === id);
        if (!target || !target.alive) continue;
        ctx.fillRect(toX(contact.x) - 1.6, toZ(contact.z) - 1.6, 3.2, 3.2);
      }

      // Player.
      const p = match.player;
      ctx.fillStyle = "#4ade80";
      ctx.beginPath();
      ctx.arc(toX(p.x), toZ(p.z), 3, 0, Math.PI * 2);
      ctx.fill();
    };

    const id = window.setInterval(draw, 120);
    draw();
    return () => window.clearInterval(id);
  }, [match]);

  return (
    <canvas
      ref={ref}
      width={190}
      height={190}
      className="absolute bottom-6 left-6 rounded border border-zinc-700/60"
      style={{ imageRendering: "pixelated" }}
    />
  );
}
