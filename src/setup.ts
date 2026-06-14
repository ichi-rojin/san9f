// File: src/setup.ts
import { createRng, randInt, pick } from "./rng";
import {
  Character,
  Faction,
  Relation,
  CharState,
  Id,
} from "./types";
import { BASES } from "./geo";

const SURNAMES = ["趙", "李", "王", "張", "劉", "陳", "楊", "黄", "周", "呉", "徐", "孫", "馬", "朱", "胡"];
const GIVENS = ["雲", "信", "覇", "剛", "智", "勇", "明", "達", "賢", "烈", "豪", "謙", "義", "忠", "策"];
const FACTION_NAMES = ["蒼狼軍", "赤虎勢", "白鳳家", "玄武閥", "黄龍党", "翠嵐衆"];

export interface WorldSeedData {
  chars: Map<Id, Character>;
  factions: Map<Id, Faction>;
  relations: Map<number, Relation>;
}

export function createWorldData(seed: number): WorldSeedData {
  const rng = createRng(seed);
  const chars = new Map<Id, Character>();
  const factions = new Map<Id, Faction>();
  const relations = new Map<number, Relation>();

  const CHAR_COUNT = 30;
  const FACTION_COUNT = 4;

  // 武将生成
  for (let i = 0; i < CHAR_COUNT; i++) {
    const name = pick(rng, SURNAMES) + pick(rng, GIVENS);
    chars.set(i, {
      id: i,
      name,
      war: randInt(rng, 30, 95),
      intellect: randInt(rng, 30, 95),
      charm: randInt(rng, 30, 95),
      personality: {
        ambition: randInt(rng, 0, 100),
        loyalty: randInt(rng, 0, 100),
        courage: randInt(rng, 0, 100),
        cruelty: randInt(rng, 0, 100),
      },
      troops: randInt(rng, 500, 2500),
      morale: randInt(rng, 60, 90),
      food: randInt(rng, 40, 100),
      factionId: null,
      // 本拠地は仮割り当て。勢力配分後に君主の拠点へ寄せ直す。
      homeBaseId: randInt(rng, 0, BASES.length - 1),
      state: CharState.Active,
      kinIds: [],
    });
  }

  // 縁者リンク(双方向)。数組だけ作る。
  const kinPairs = Math.floor(CHAR_COUNT / 5);
  for (let p = 0; p < kinPairs; p++) {
    const a = randInt(rng, 0, CHAR_COUNT - 1);
    let b = randInt(rng, 0, CHAR_COUNT - 1);
    if (a === b) b = (b + 1) % CHAR_COUNT;
    const ca = chars.get(a)!;
    const cb = chars.get(b)!;
    if (!ca.kinIds.includes(b)) ca.kinIds.push(b);
    if (!cb.kinIds.includes(a)) cb.kinIds.push(a);
  }

  // 勢力生成。君主を選び、残りを配分。
  const allIds = Array.from(chars.keys());
  // 野心高い順に上から君主候補
  const sorted = [...allIds].sort(
    (x, y) => chars.get(y)!.personality.ambition - chars.get(x)!.personality.ambition
  );
  const leaders = sorted.slice(0, FACTION_COUNT);

  // 各勢力の本拠地。拠点を重複なく君主へ割り当てる。
  for (let f = 0; f < FACTION_COUNT; f++) {
    const leaderId = leaders[f];
    factions.set(f, {
      id: f,
      name: FACTION_NAMES[f],
      leaderId,
      memberIds: [leaderId],
      alive: true,
    });
    const leader = chars.get(leaderId)!;
    leader.factionId = f;
    // 勢力ごとに別拠点を本拠に。f 番目の拠点を君主の本拠とする。
    leader.homeBaseId = f % BASES.length;
  }

  // 残り武将を各勢力へ配分。一部は無所属のまま残す。
  // 所属した武将は、その勢力の君主の本拠地に寄せる(勢力=同一拠点の集まりとして見せる)。
  const rest = allIds.filter((id) => !leaders.includes(id));
  for (const id of rest) {
    if (rng() < 0.2) {
      // 20%は無所属(放浪)。本拠は残りの拠点からランダム(交易路や関所など)。
      chars.get(id)!.homeBaseId = randInt(rng, 0, BASES.length - 1);
      continue;
    }
    const f = randInt(rng, 0, FACTION_COUNT - 1);
    const c = chars.get(id)!;
    c.factionId = f;
    c.homeBaseId = chars.get(factions.get(f)!.leaderId)!.homeBaseId;
    factions.get(f)!.memberIds.push(id);
  }

  // 初期関係: 同勢力内は好感+恩義、勢力外は薄い警戒
  for (const c of chars.values()) {
    if (c.factionId === null) continue;
    const fac = factions.get(c.factionId)!;
    for (const otherId of fac.memberIds) {
      if (otherId === c.id) continue;
      const base = randInt(rng, 5, 25);
      relations.set(c.id * 100000 + otherId, {
        affinity: base,
        obligation: otherId === fac.leaderId ? randInt(rng, 10, 30) : randInt(rng, 0, 10),
        grudge: 0,
      });
    }
  }

  return { chars, factions, relations };
}