// File: src/relations.ts
import type { Id, Relation, Character } from "./types";

// 関係グラフ。疎管理。キー = from * BIG + to。
const BIG = 100000;

export function relKey(from: Id, to: Id): number {
  return from * BIG + to;
}

export function getRel(map: Map<number, Relation>, from: Id, to: Id): Relation {
  const k = relKey(from, to);
  let r = map.get(k);
  if (!r) {
    r = { affinity: 0, obligation: 0, grudge: 0 };
    map.set(k, r);
  }
  return r;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function mod(
  map: Map<number, Relation>,
  from: Id,
  to: Id,
  dA: number,
  dO: number,
  dG: number
): void {
  const r = getRel(map, from, to);
  r.affinity = clamp(r.affinity + dA, -100, 100);
  r.obligation = clamp(r.obligation + dO, -100, 100);
  r.grudge = clamp(r.grudge + dG, 0, 100);
}

// --- 関係更新トリガ群。表(質問3)をそのまま実装。 ---

export function onAided(map: Map<number, Relation>, receiver: Character, giver: Id): void {
  const loyaltyBoost = 1 + receiver.personality.loyalty / 200;
  mod(map, receiver.id, giver, 10, 25 * loyaltyBoost, 0);
}

export function onFedAided(
  map: Map<number, Relation>,
  receiver: Character,
  giver: Id,
  starving: boolean
): void {
  mod(map, receiver.id, giver, 8, starving ? 30 : 15, 0);
}

export function onFoughtTogether(map: Map<number, Relation>, a: Id, b: Id, won: boolean): void {
  const bonus = won ? 5 : 0;
  mod(map, a, b, 12 + bonus, 8, 0);
  mod(map, b, a, 12 + bonus, 8, 0);
}

export function onAbandoned(map: Map<number, Relation>, victim: Id, abandoner: Id): void {
  const r = getRel(map, victim, abandoner);
  r.obligation = r.obligation / 2;
  mod(map, victim, abandoner, -20, 0, 15);
}

export function onRaided(map: Map<number, Relation>, victim: Id, raider: Id): void {
  mod(map, victim, raider, -30, 0, 35);
}

export function onCaptured(map: Map<number, Relation>, captured: Id, captor: Id): void {
  mod(map, captured, captor, -15, 0, 20);
}

export function onReleased(map: Map<number, Relation>, released: Id, releaser: Id): void {
  mod(map, released, releaser, 15, 40, -10);
}

// 処刑された武将の縁者が処刑者へ抱く遺恨(物語の核)
export function onExecuted(
  map: Map<number, Relation>,
  executed: Character,
  executor: Id,
  chars: Map<Id, Character>
): void {
  for (const kinId of executed.kinIds) {
    const kin = chars.get(kinId);
    if (kin && kin.state !== 3) {
      mod(map, kinId, executor, -25, 0, 50);
    }
  }
}

export function onBetrayed(map: Map<number, Relation>, lord: Id, traitor: Id): void {
  const r = getRel(map, lord, traitor);
  r.obligation = 0;
  mod(map, lord, traitor, -40, 0, 45);
}

export function onIndepended(map: Map<number, Relation>, lord: Id, leaver: Id): void {
  mod(map, lord, leaver, -25, 0, 20);
}