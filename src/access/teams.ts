import type { DocTag, Team } from "../types.js";

/** Which document tags each team may read. This table is the single source of truth. */
const READABLE: Record<Team, readonly DocTag[]> = {
  hr: ["hr", "all"],
  finance: ["finance", "all"],
  engineering: ["engineering", "all"],
  general: ["all"],
};

export function readableTags(team: Team): readonly DocTag[] {
  return READABLE[team];
}
