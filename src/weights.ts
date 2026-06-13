// File: src/weights.ts
import type { Stats } from "./types";

// AI重みの集約。実験で最も触る場所。
export const WEIGHTS = {
  serve: {
    affinity: 0.25,
    obligationLoyalty: 0.30,
    supply: 0.25,
    ambition: -0.30,
    grudge: -0.35,
  },
  defect: {
    grudge: 0.35,
    affinityTarget: 0.20,
    powerDiff: 0.20,
    obligationLoyalty: -0.40,
  },
  independ: {
    ambition: 0.30,
    troopRatio: 0.30,
    lowAffinity: 0.15,
    obligationLoyalty: -0.30,
  },
  raid: {
    foodNeed: 0.40,
    cruelty: 0.25,
    opportunity: 0.20,
    risk: -0.30,
    loyalty: -0.30,
  },
  attack: {
    base: 0.20,
    grudge: 0.30,
    powerAdvantage: 0.25,
    courage: 0.20,
  },
  recruit: {
    base: 0.18,
    charm: 0.25,
    affinityTarget: 0.20,
  },
};

// 独立に必要な私兵閾値
export const INDEPEND_TROOP_THRESHOLD = 1500;
// 行動スコアがこれ未満なら Stay
export const ACTION_MIN_SCORE = 0.15;

export function emptyStats(): Stats {
  return { betray: 0, independ: 0, destroy: 0, recruitSuccess: 0, death: 0 };
}