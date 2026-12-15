/**
 * Structured match telemetry (design doc 07-technical.md).
 *
 * The prototype emits a JSON-lines event stream: one JSON object per line,
 * each with a stable `type` field. It is the shape a live service would
 * consume — VYORA publishes highlights from it, a telemetry pipeline would
 * aggregate it, and a balance pass would replay it.
 *
 * Nothing here is required for gameplay. It exists so the data story is
 * designed in from the start rather than retrofitted.
 */

export type TelemetryEventType =
  | "match_start"
  | "match_end"
  | "kill"
  | "zone_step"
  | "storm_cell"
  | "objective"
  | "clip"
  | "bot_observation";

export interface TelemetryEvent {
  /** Match time in seconds since the drop. */
  t: number;
  type: TelemetryEventType;
  [key: string]: string | number | boolean | null | undefined;
}

export class Telemetry {
  readonly events: TelemetryEvent[] = [];

  record(type: TelemetryEventType, t: number, fields: Record<string, string | number | boolean | null> = {}): void {
    this.events.push({ t: Number(t.toFixed(2)), type, ...fields });
  }

  /** Serialise as JSON lines — one object per line, no wrapping array. */
  toJSONL(): string {
    return this.events.map((e) => JSON.stringify(e)).join("\n");
  }
}
