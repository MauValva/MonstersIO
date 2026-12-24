import type { Point } from "../../game/types";

/** What the guide can point at, from the most to the least urgent. */
export const GUIDE_PRIORITY = [
  "BUSH",
  "ENEMY",
  "NEST",
  "UPGRADE",
  "FUGITIVE",
  "GOLD_MINE",
  "EGG",
] as const;

export type GuideTargetType = (typeof GUIDE_PRIORITY)[number];
export type GuideTarget = { type: GuideTargetType; position: Point };
/** A null position means there is no such target right now. */
export type GuideCandidates = Record<GuideTargetType, Point | null>;

export function chooseGuideTarget(
  candidates: GuideCandidates,
  allowed: readonly GuideTargetType[] = GUIDE_PRIORITY,
): GuideTarget | null {
  for (const type of GUIDE_PRIORITY) {
    if (!allowed.includes(type)) continue;
    const position = candidates[type];
    if (position) return { type, position };
  }
  return null;
}
