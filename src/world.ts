// File: src/world.ts
import {
  Character,
  Faction,
  Relation,
  GameEvent,
  Stats,
  Id,
  CharState,
} from "./types";
import { createWorldData } from "./setup";
import { createRng } from "./rng";
import { decide } from "./ai";
import { execute, upkeep, resolveFactions } from "./systems";
import { emptyStats } from "./weights";
import { toCalendar, Calendar } from "./log";

// 状態と「進める」操作を束ねる唯一のクラス。
export class World {
  chars: Map<Id, Character>;
  factions: Map<Id, Faction>;
  relations: Map<number, Relation>;
  rng: () => number;
  turn: number;
  stats: Stats;

  constructor(seed: number) {
    const data = createWorldData(seed);
    this.chars = data.chars;
    this.factions = data.factions;
    this.relations = data.relations;
    // setup と分離したシードでステップ進行(setup内rngと混ざらないよう+777)
    this.rng = createRng(seed + 777);
    this.turn = 0;
    this.stats = emptyStats();
  }

  step(): GameEvent[] {
    this.turn++;
    const events: GameEvent[] = [];

    const decisions = decide(this.chars, this.factions, this.relations, this.rng);
    events.push(...execute(this.chars, this.factions, this.relations, decisions, this.rng, this.turn, this.stats));
    events.push(...upkeep(this.chars, this.factions, this.rng, this.turn, this.stats));
    events.push(...resolveFactions(this.chars, this.factions, this.turn, this.stats));

    return events;
  }

  // 現在の旬を暦に変換して返す。表示層から暦計算を切り離すためのファサード。
  calendar(): Calendar {
    return toCalendar(this.turn);
  }

  aliveFactionCount(): number {
    let n = 0;
    for (const f of this.factions.values()) if (f.alive) n++;
    return n;
  }

  aliveCharCount(): number {
    let n = 0;
    for (const c of this.chars.values()) if (c.state !== CharState.Dead) n++;
    return n;
  }
}