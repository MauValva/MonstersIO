export type ProgressRules = {
  stages: readonly { threshold: number }[];
  portalEggRequirement: number | null;
};

function* getProgressThresholds(rules: ProgressRules) {
  for (const { threshold } of rules.stages) {
    if (threshold > 0) yield threshold;
  }
  const lastStageThreshold = rules.stages.at(-1)?.threshold ?? 0;
  if (rules.portalEggRequirement !== null && rules.portalEggRequirement > lastStageThreshold) {
    yield rules.portalEggRequirement;
  }
}

export function getNextProgressThreshold(rules: ProgressRules, delivered: number): number | null {
  for (const threshold of getProgressThresholds(rules)) {
    if (threshold > delivered) return threshold;
  }
  return null;
}

export function getLevelProgress(rules: ProgressRules, delivered: number, carriedProgress: number) {
  const total = delivered + Math.max(0, carriedProgress);
  let gained = 0;
  let lastCrossed = delivered;
  for (const threshold of getProgressThresholds(rules)) {
    if (threshold <= delivered) continue;
    if (threshold > total) {
      return { gained, fraction: (total - lastCrossed) / (threshold - lastCrossed) };
    }
    gained += 1;
    lastCrossed = threshold;
  }
  return { gained, fraction: 0 };
}

export function shouldGuideNest(rules: ProgressRules, delivered: number, carriedProgress: number) {
  const next = getNextProgressThreshold(rules, delivered);
  return next !== null && delivered + carriedProgress >= next;
}
