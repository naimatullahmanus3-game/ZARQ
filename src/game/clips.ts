/**
 * VYORA highlight detection (design doc 05-world.md). The clip detector is
 * rule-based for the prototype: it watches the match's event stream and emits
 * a ranked list of moments worth publishing.
 *
 * The point is not the polish of the highlight — it is proving that the
 * match produces *structured events* a publishing service can consume, rather
 * than a video feed nobody can search.
 */

export type ClipKind = "victory" | "multikill" | "clutch" | "objective" | "longshot" | "storm";

export interface Clip {
  id: string;
  kind: ClipKind;
  title: string;
  detail: string;
  /** Match time in seconds. */
  at: number;
  /** Length of the moment in seconds. */
  duration: number;
  /** Ranking score used to order the published feed. */
  score: number;
}

export interface KillEvent {
  at: number;
  killer: string;
  victim: string;
  weapon: string;
  distance: number;
  headshot: boolean;
  /** True when the kill happened inside a storm cell. */
  inStorm: boolean;
  /** True when the victim was the last opponent standing. */
  final: boolean;
}

export interface ClipOptions {
  /** Window in seconds within which kills count as one multi-kill. */
  multikillWindow: number;
  /** Minimum distance for a kill to count as a long shot. */
  longshotRange: number;
}

const DEFAULT_OPTIONS: ClipOptions = { multikillWindow: 15, longshotRange: 150 };

export class ClipDetector {
  private options: ClipOptions;
  private kills: KillEvent[] = [];
  private objectiveAt: number | null = null;

  constructor(options: ClipOptions = DEFAULT_OPTIONS) {
    this.options = options;
  }

  recordKill(event: KillEvent): void {
    this.kills.push(event);
  }

  recordObjective(at: number): void {
    if (this.objectiveAt === null) this.objectiveAt = at;
  }

  /** Build the ranked highlight feed. */
  build(placement: number, totalPlayers: number): Clip[] {
    const clips: Clip[] = [];
    const mine = this.kills.filter((k) => k.killer === "You");

    if (placement === 1 && mine.length > 0) {
      clips.push({
        id: "victory",
        kind: "victory",
        title: "Victory",
        detail: `Won the match with ${mine.length} elimination${mine.length === 1 ? "" : "s"} out of ${totalPlayers} operators.`,
        at: mine[mine.length - 1].at,
        duration: 10,
        score: 100,
      });
    }

    // Multi-kills: consecutive kills inside the window.
    let i = 0;
    while (i < mine.length) {
      let j = i;
      while (j + 1 < mine.length && mine[j + 1].at - mine[i].at <= this.options.multikillWindow) j++;
      const count = j - i + 1;
      if (count >= 2) {
        clips.push({
          id: `multikill-${i}`,
          kind: "multikill",
          title: `${count}x elimination`,
          detail: `${count} eliminations in ${Math.round(mine[j].at - mine[i].at)}s.`,
          at: mine[i].at,
          duration: Math.max(4, mine[j].at - mine[i].at),
          score: 30 + count * 12,
        });
      }
      i = j + 1;
    }

    for (const kill of mine) {
      if (kill.distance >= this.options.longshotRange) {
        clips.push({
          id: `longshot-${kill.at.toFixed(2)}`,
          kind: "longshot",
          title: "Long shot",
          detail: `${Math.round(kill.distance)}m with the ${kill.weapon}${kill.headshot ? ", headshot" : ""}.`,
          at: kill.at,
          duration: 6,
          score: 28,
        });
      }
      if (kill.inStorm) {
        clips.push({
          id: `storm-${kill.at.toFixed(2)}`,
          kind: "storm",
          title: "Storm runner",
          detail: `Eliminated ${kill.victim} inside an active storm cell.`,
          at: kill.at,
          duration: 6,
          score: 24,
        });
      }
      if (kill.final) {
        clips.push({
          id: `clutch-${kill.at.toFixed(2)}`,
          kind: "clutch",
          title: "Last one standing",
          detail: `Final elimination of the match.`,
          at: kill.at,
          duration: 12,
          score: 55,
        });
      }
    }

    if (this.objectiveAt !== null) {
      clips.push({
        id: "objective",
        kind: "objective",
        title: "Cache recovered",
        detail: "The RECOVER cache was secured.",
        at: this.objectiveAt,
        duration: 8,
        score: 40,
      });
    }

    return clips.sort((a, b) => b.score - a.score || a.at - b.at);
  }
}
