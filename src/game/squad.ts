import type { Contact } from "./ai";

/**
 * A squad is a small group of bots that fights as a unit: they share what
 * they perceive over the radio, they do not shoot each other, and they split
 * roles when a contact appears (one takes the point, the rest flank).
 *
 * The fairness contract still holds: a squad member may only act on an enemy
 * that some member of the squad has actually perceived. Radio sharing widens
 * the information, it does not create knowledge from nothing.
 */

export interface SquadContact {
  entityId: number;
  x: number;
  z: number;
  confidence: number;
  seenAt: number;
  /** Which member of the squad reported it. */
  by: number;
}

export class Squad {
  readonly id: number;
  readonly name: string;
  readonly memberIds: number[] = [];
  readonly contacts = new Map<number, SquadContact>();
  /** Enemy the squad is currently focused on. */
  focusId: number | null = null;
  /** Which side the squad flanks from. */
  flankSide: 1 | -1 = 1;
  /** Member currently taking the point of the attack. */
  pointId: number | null = null;

  constructor(id: number, name: string) {
    this.id = id;
    this.name = name;
  }

  isMember(entityId: number): boolean {
    return this.memberIds.includes(entityId);
  }

  /** Publish this bot's contacts to the squad radio. */
  publish(contacts: Map<number, Contact>, byEntityId: number, now: number): void {
    for (const [id, contact] of contacts) {
      const existing = this.contacts.get(id);
      if (!existing || contact.confidence > existing.confidence) {
        this.contacts.set(id, {
          entityId: id,
          x: contact.x,
          z: contact.z,
          confidence: contact.confidence,
          seenAt: now,
          by: byEntityId,
        });
      }
    }
  }

  /** Decay stale radio traffic and pick the squad's focus target. */
  update(now: number, members: { id: number; x: number; z: number; alive: boolean }[]): void {
    for (const [id, contact] of this.contacts) {
      contact.confidence = Math.max(0, contact.confidence - (now - contact.seenAt) / 6000);
      if (contact.confidence <= 0) this.contacts.delete(id);
    }
    let best: SquadContact | null = null;
    for (const contact of this.contacts.values()) {
      if (!best || contact.confidence > best.confidence) best = contact;
    }
    this.focusId = best ? best.entityId : null;
    this.focusContact = best;

    // Role assignment: the member closest to the contact takes the point,
    // the others flank. If the point dies, the next closest takes over.
    this.pointId = null;
    if (!best) return;
    let bestDistance = Infinity;
    for (const member of members) {
      if (!member.alive || !this.isMember(member.id)) continue;
      const d = Math.hypot(member.x - best!.x, member.z - best!.z);
      if (d < bestDistance) {
        bestDistance = d;
        this.pointId = member.id;
      }
    }
  }

  /** The contact the squad is currently focused on, if any. */
  focusContact: SquadContact | null = null;

  /** Best radio knowledge about an enemy, if the squad has any. */
  radioContact(entityId: number): SquadContact | undefined {
    return this.contacts.get(entityId);
  }
}
