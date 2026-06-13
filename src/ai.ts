// File: src/ai.ts
import {
  Character,
  Faction,
  Relation,
  Decision,
  ActionKind,
  CharState,
  Id,
} from "./types";
import { getRel } from "./relations";
import { WEIGHTS, INDEPEND_TROOP_THRESHOLD, ACTION_MIN_SCORE } from "./weights";

// 0-100 を 0-1 に
function n(v: number): number {
  return v / 100;
}
// -100..100 を 0..1 に
function ns(v: number): number {
  return (v + 100) / 200;
}

function factionPower(fac: Faction, chars: Map<Id, Character>): number {
  let p = 0;
  for (const id of fac.memberIds) {
    const c = chars.get(id);
    if (c && c.state === CharState.Active) p += c.troops;
  }
  return p;
}

// 自分にとって食料がどれだけ安定しているか 0..1
function supplySecurity(c: Character): number {
  const fromFaction = c.factionId !== null ? 0.5 : 0;
  const fromFood = Math.min(c.food / 60, 0.5);
  return fromFaction + fromFood;
}

export function decide(
  chars: Map<Id, Character>,
  factions: Map<Id, Faction>,
  relations: Map<number, Relation>,
  rng: () => number
): Decision[] {
  const decisions: Decision[] = [];

  // 武将ごとのループ。意思決定の単位。
  for (const c of chars.values()) {
    if (c.state !== CharState.Active) continue;

    const p = c.personality;
    const lord = c.factionId !== null ? factions.get(c.factionId) : null;
    const lordChar = lord ? chars.get(lord.leaderId) : null;

    // 各行動のスコアを計算し最大を選ぶ(max方式)
    const scores: { kind: ActionKind; score: number; tc: Id | null; tf: Id | null }[] = [];

    // --- 略奪 (所属/無所属問わず、食料難で発動) ---
    {
      const w = WEIGHTS.raid;
      const foodNeed = 1 - Math.min(c.food / 60, 1);
      // 弱い標的を探す
      let bestTarget: Character | null = null;
      let opportunity = 0;
      for (const o of chars.values()) {
        if (o.id === c.id || o.state !== CharState.Active) continue;
        if (o.factionId !== null && o.factionId === c.factionId) continue;
        const ratio = c.troops / Math.max(o.troops, 1);
        if (ratio > opportunity) {
          opportunity = ratio;
          bestTarget = o;
        }
      }
      const opp = Math.min(opportunity / 3, 1);
      const risk = c.factionId !== null ? 0.4 : 0.2; // 所属者は外交リスク高
      const score =
        w.foodNeed * foodNeed +
        w.cruelty * n(p.cruelty) +
        w.opportunity * opp +
        w.risk * risk +
        w.loyalty * n(p.loyalty);
      if (bestTarget) {
        scores.push({ kind: ActionKind.Raid, score, tc: bestTarget.id, tf: null });
      }
    }

    // --- 攻撃 (敵勢力の武将を攻める) ---
    {
      const w = WEIGHTS.attack;
      let bestTarget: Character | null = null;
      let bestScore = -Infinity;
      for (const o of chars.values()) {
        if (o.id === c.id || o.state !== CharState.Active) continue;
        if (o.factionId !== null && o.factionId === c.factionId) continue;
        const rel = getRel(relations, c.id, o.id);
        const adv = Math.min(c.troops / Math.max(o.troops, 1) / 2, 1);
        const s =
          w.base +
          w.grudge * n(rel.grudge) +
          w.powerAdvantage * adv +
          w.courage * n(p.courage);
        if (s > bestScore) {
          bestScore = s;
          bestTarget = o;
        }
      }
      if (bestTarget) {
        scores.push({ kind: ActionKind.Attack, score: bestScore, tc: bestTarget.id, tf: null });
      }
    }

    // --- 勧誘 (魅力で他勢力/無所属を引き抜く) ---
    if (lord && c.id === lord.leaderId) {
      const w = WEIGHTS.recruit;
      let bestTarget: Character | null = null;
      let bestScore = -Infinity;
      for (const o of chars.values()) {
        if (o.id === c.id || o.state !== CharState.Active) continue;
        if (o.factionId === c.factionId) continue;
        const rel = getRel(relations, c.id, o.id);
        const s = w.base + w.charm * n(c.charm) + w.affinityTarget * ns(rel.affinity);
        if (s > bestScore) {
          bestScore = s;
          bestTarget = o;
        }
      }
      if (bestTarget) {
        scores.push({ kind: ActionKind.Recruit, score: bestScore, tc: bestTarget.id, tf: null });
      }
    }

    // --- 主君持ちの場合: 仕える / 寝返る / 独立 ---
    if (lord && lordChar && c.id !== lord.leaderId) {
      const relToLord = getRel(relations, c.id, lordChar.id);

      // 仕える(残留)
      {
        const w = WEIGHTS.serve;
        const score =
          w.affinity * ns(relToLord.affinity) +
          w.obligationLoyalty * ns(relToLord.obligation) * n(p.loyalty) +
          w.supply * supplySecurity(c) +
          w.ambition * n(p.ambition) +
          w.grudge * n(relToLord.grudge);
        scores.push({ kind: ActionKind.Serve, score, tc: null, tf: null });
      }

      // 寝返り(別勢力へ)
      {
        const w = WEIGHTS.defect;
        const lordPower = factionPower(lord, chars);
        let bestF: Faction | null = null;
        let bestScore = -Infinity;
        for (const tf of factions.values()) {
          if (!tf.alive || tf.id === lord.id) continue;
          const tfLeader = chars.get(tf.leaderId)!;
          const relToT = getRel(relations, c.id, tfLeader.id);
          const tfPower = factionPower(tf, chars);
          const powerDiff = Math.min(Math.max((tfPower - lordPower) / 5000, -1), 1);
          const s =
            w.grudge * n(relToLord.grudge) +
            w.affinityTarget * ns(relToT.affinity) +
            w.powerDiff * (powerDiff * 0.5 + 0.5) +
            w.obligationLoyalty * ns(relToLord.obligation) * n(p.loyalty);
          if (s > bestScore) {
            bestScore = s;
            bestF = tf;
          }
        }
        if (bestF) {
          scores.push({ kind: ActionKind.Defect, score: bestScore, tc: null, tf: bestF.id });
        }
      }

      // 独立
      {
        const w = WEIGHTS.independ;
        const troopRatio = Math.min(c.troops / INDEPEND_TROOP_THRESHOLD, 1);
        const canIndepend = c.troops >= INDEPEND_TROOP_THRESHOLD;
        const score =
          (w.ambition * n(p.ambition) +
            w.troopRatio * troopRatio +
            w.lowAffinity * (1 - ns(relToLord.affinity)) +
            w.obligationLoyalty * ns(relToLord.obligation) * n(p.loyalty)) *
          (canIndepend ? 1 : 0.2);
        scores.push({ kind: ActionKind.Independ, score, tc: null, tf: null });
      }
    }

    // --- 無所属で私兵十分なら独立(旗揚げ)も検討 ---
    if (!lord && c.troops >= INDEPEND_TROOP_THRESHOLD) {
      const w = WEIGHTS.independ;
      const score =
        w.ambition * n(p.ambition) +
        w.troopRatio * Math.min(c.troops / INDEPEND_TROOP_THRESHOLD, 1);
      scores.push({ kind: ActionKind.Independ, score, tc: null, tf: null });
    }

    // 最大スコアの行動を選ぶ
    if (scores.length === 0) {
      decisions.push({ charId: c.id, kind: ActionKind.Stay, targetCharId: null, targetFactionId: null });
      continue;
    }
    scores.sort((a, b) => b.score - a.score);
    const best = scores[0];
    if (best.score < ACTION_MIN_SCORE) {
      decisions.push({ charId: c.id, kind: ActionKind.Stay, targetCharId: null, targetFactionId: null });
    } else {
      decisions.push({
        charId: c.id,
        kind: best.kind,
        targetCharId: best.tc,
        targetFactionId: best.tf,
      });
    }
  }

  return decisions;
}