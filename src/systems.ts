// File: src/systems.ts
import {
  Character,
  Faction,
  Relation,
  Decision,
  ActionKind,
  CharState,
  GameEvent,
  EventKind,
  ReasonType,
  Stats,
  Id,
} from "./types";
import { randInt } from "./rng";
import {
  onRaided,
  onCaptured,
  onReleased,
  onExecuted,
  onBetrayed,
  onIndepended,
  onFoughtTogether,
  getRel,
} from "./relations";

const FACTION_NAMES_POOL = [
  "蒼狼軍", "赤虎勢", "白鳳家", "玄武閥", "黄龍党",
  "翠嵐衆", "蛟龍隊", "炎牙団", "氷狼衆", "雷鳴党",
];

function removeFromFaction(factions: Map<Id, Faction>, faction: Faction, charId: Id): void {
  faction.memberIds = faction.memberIds.filter((m) => m !== charId);
}

function resolveLeaderLoss(faction: Faction, chars: Map<Id, Character>): Id | null {
  const candidates = faction.memberIds
    .map((id) => chars.get(id)!)
    .filter((c) => c && c.state === CharState.Active);
  if (candidates.length === 0) return null;
  candidates.sort(
    (a, b) =>
      b.personality.ambition + b.war - (a.personality.ambition + a.war)
  );
  return candidates[0].id;
}

// イベント生成ヘルパー。text は空にし、文章化は log.ts に委譲する。
function ev(
  turn: number,
  kind: EventKind,
  actorId: Id | null,
  targetId: Id | null,
  reason: ReasonType,
  reasonTargetId: Id | null
): GameEvent {
  return { turn, kind, actorId, targetId, reason, reasonTargetId, text: "" };
}

let factionSeq = 100;

export function execute(
  chars: Map<Id, Character>,
  factions: Map<Id, Faction>,
  relations: Map<number, Relation>,
  decisions: Decision[],
  rng: () => number,
  turn: number,
  stats: Stats
): GameEvent[] {
  const events: GameEvent[] = [];

  for (const d of decisions) {
    const c = chars.get(d.charId);
    if (!c || c.state !== CharState.Active) continue;

    switch (d.kind) {
      case ActionKind.Raid: {
        if (d.targetCharId === null) break;
        const t = chars.get(d.targetCharId);
        if (!t || t.state !== CharState.Active) break;
        const loot = randInt(rng, 10, 30);
        t.food = Math.max(0, t.food - loot);
        c.food = Math.min(120, c.food + loot);
        t.troops = Math.max(0, t.troops - randInt(rng, 50, 200));
        onRaided(relations, t.id, c.id);
        for (const k of t.kinIds) {
          const kin = chars.get(k);
          if (kin && kin.state === CharState.Active) onRaided(relations, k, c.id);
        }
        events.push(ev(turn, EventKind.Raid, c.id, t.id, d.reason, d.reasonTargetId));
        break;
      }

      case ActionKind.Attack: {
        if (d.targetCharId === null) break;
        const t = chars.get(d.targetCharId);
        if (!t || t.state !== CharState.Active) break;
        const cPow = c.troops * (0.5 + c.war / 200) * (0.5 + c.morale / 200);
        const tPow = t.troops * (0.5 + t.war / 200) * (0.5 + t.morale / 200);
        const total = cPow + tPow;
        const cLossRate = tPow / total;
        const tLossRate = cPow / total;
        c.troops = Math.max(0, Math.floor(c.troops * (1 - cLossRate * 0.5)));
        t.troops = Math.max(0, Math.floor(t.troops * (1 - tLossRate * 0.5)));
        c.morale = Math.max(0, c.morale - randInt(rng, 2, 8));
        t.morale = Math.max(0, t.morale - randInt(rng, 2, 8));
        const cWon = cPow >= tPow;
        const winner = cWon ? c : t;
        const loser = cWon ? t : c;

        // 合戦イベント。動機は攻撃を仕掛けた c のもの。
        events.push(ev(turn, EventKind.Battle, c.id, t.id, d.reason, d.reasonTargetId));

        if (loser.troops <= 0) {
          loser.state = CharState.Captured;
          onCaptured(relations, loser.id, winner.id);
          if (winner.personality.cruelty > 60 && rng() < 0.5) {
            loser.state = CharState.Dead;
            stats.death++;
            onExecuted(relations, loser, winner.id, chars);
            if (loser.factionId !== null) {
              const lf = factions.get(loser.factionId);
              if (lf) removeFromFaction(factions, lf, loser.id);
            }
            loser.factionId = null;
            // 処刑は cruelty 起点。後に被害者の縁者の KinRevenge を生む因果の起点。
            events.push(ev(turn, EventKind.Execute, winner.id, loser.id, ReasonType.Cruelty, null));
            events.push(ev(turn, EventKind.Death, loser.id, null, ReasonType.None, null));
          } else {
            loser.state = CharState.Active;
            loser.troops = randInt(rng, 100, 300);
            onReleased(relations, loser.id, winner.id);
            events.push(ev(turn, EventKind.Release, winner.id, loser.id, ReasonType.None, null));
          }
        }

        if (cWon && c.factionId !== null) {
          const fac = factions.get(c.factionId);
          if (fac) {
            for (const m of fac.memberIds) {
              if (m !== c.id) onFoughtTogether(relations, c.id, m, true);
            }
          }
        }
        break;
      }

      case ActionKind.Recruit: {
        if (d.targetCharId === null || c.factionId === null) break;
        const t = chars.get(d.targetCharId);
        if (!t || t.state !== CharState.Active) break;
        const rel = getRel(relations, t.id, c.id);
        let resist = 0;
        if (t.factionId !== null) {
          const tLeader = chars.get(factions.get(t.factionId)!.leaderId);
          if (tLeader) {
            const rl = getRel(relations, t.id, tLeader.id);
            resist = ns(rl.obligation) * (t.personality.loyalty / 100) * 0.6;
          }
        }
        const chance = c.charm / 200 + ns(rel.affinity) * 0.4 - resist;
        if (rng() < chance) {
          const oldFac = t.factionId;
          if (oldFac !== null) {
            const of = factions.get(oldFac);
            if (of) {
              removeFromFaction(factions, of, t.id);
              onBetrayed(relations, of.leaderId, t.id);
            }
          }
          t.factionId = c.factionId;
          factions.get(c.factionId)!.memberIds.push(t.id);
          stats.recruitSuccess++;
          // 勧誘成功。主体は勧誘者 c、対象は引き抜かれた t。動機は好誼。
          events.push(ev(turn, EventKind.Recruit, c.id, t.id, d.reason, d.reasonTargetId));
        }
        break;
      }

      case ActionKind.Defect: {
        if (d.targetFactionId === null || c.factionId === null) break;
        const oldFac = factions.get(c.factionId);
        const newFac = factions.get(d.targetFactionId);
        if (!oldFac || !newFac || !newFac.alive) break;
        const oldLeaderId = oldFac.leaderId;
        removeFromFaction(factions, oldFac, c.id);
        onBetrayed(relations, oldLeaderId, c.id);
        c.factionId = newFac.id;
        newFac.memberIds.push(c.id);
        stats.betray++;
        // 離反。主体 c、対象は捨てた旧主君。動機は遺恨/恩義喪失/打算等。
        events.push(ev(turn, EventKind.Betray, c.id, oldLeaderId, d.reason, d.reasonTargetId));
        break;
      }

      case ActionKind.Independ: {
        if (c.troops < 500) break;
        const oldFac = c.factionId !== null ? factions.get(c.factionId) : null;
        if (oldFac) {
          removeFromFaction(factions, oldFac, c.id);
          onIndepended(relations, oldFac.leaderId, c.id);
        }
        const newId = factionSeq++;
        const newName = FACTION_NAMES_POOL[newId % FACTION_NAMES_POOL.length] + `(${c.name})`;
        factions.set(newId, {
          id: newId,
          name: newName,
          leaderId: c.id,
          memberIds: [c.id],
          alive: true,
        });
        c.factionId = newId;
        stats.independ++;
        // 独立。主体 c、対象は離れた旧主君(あれば)。動機は野心/恩義喪失。
        events.push(
          ev(turn, EventKind.Independ, c.id, oldFac ? oldFac.leaderId : null, d.reason, d.reasonTargetId)
        );
        break;
      }

      case ActionKind.Serve:
      case ActionKind.Stay:
      default:
        break;
    }
  }

  return events;
}

export function upkeep(
  chars: Map<Id, Character>,
  factions: Map<Id, Faction>,
  rng: () => number,
  turn: number,
  stats: Stats
): GameEvent[] {
  const events: GameEvent[] = [];

  for (const c of chars.values()) {
    if (c.state === CharState.Dead) continue;
    const consume = Math.ceil(c.troops / 500);
    c.food -= consume;
    if (c.factionId !== null) {
      c.food += randInt(rng, 4, 8);
    }
    c.food = Math.max(0, Math.min(120, c.food));
    if (c.food <= 0) {
      c.morale = Math.max(0, c.morale - randInt(rng, 5, 12));
    } else if (c.morale < 80) {
      c.morale = Math.min(90, c.morale + 2);
    }
    if (c.morale < 40) {
      const flee = Math.floor((c.troops * (40 - c.morale)) / 400);
      c.troops = Math.max(0, c.troops - flee);
    }
    if (c.factionId !== null && c.food > 20 && c.morale > 50) {
      c.troops += randInt(rng, 10, 40);
    }
    if (c.troops <= 0 && c.state === CharState.Active) {
      c.state = CharState.Broken;
    }
    if (c.state === CharState.Broken && c.food > 30) {
      c.troops = randInt(rng, 200, 500);
      c.state = CharState.Active;
    }
    if (c.food <= 0 && c.morale <= 0 && rng() < 0.1) {
      c.state = CharState.Dead;
      stats.death++;
      if (c.factionId !== null) {
        const f = factions.get(c.factionId);
        if (f) removeFromFaction(factions, f, c.id);
      }
      c.factionId = null;
      // 餓死。動機は飢餓。主体は本人。
      events.push(ev(turn, EventKind.Death, c.id, null, ReasonType.Starvation, null));
    }
  }

  return events;
}

export function resolveFactions(
  chars: Map<Id, Character>,
  factions: Map<Id, Faction>,
  turn: number,
  stats: Stats
): GameEvent[] {
  const events: GameEvent[] = [];

  for (const f of factions.values()) {
    if (!f.alive) continue;
    const leader = chars.get(f.leaderId);
    const leaderGone =
      !leader || leader.state === CharState.Dead || leader.factionId !== f.id;
    if (leaderGone) {
      const heir = resolveLeaderLoss(f, chars);
      if (heir !== null) {
        f.leaderId = heir;
        // 継承。主体は新当主。
        events.push(ev(turn, EventKind.Battle, heir, null, ReasonType.None, null));
        // ↑ kind は暫定。継承専用 EventKind を将来追加する余地あり。
        // log.ts 側で reason/actor から「継承」文を出し分ける。
      }
    }
    const aliveMembers = f.memberIds.filter((id) => {
      const c = chars.get(id);
      return c && (c.state === CharState.Active || c.state === CharState.Broken);
    });
    f.memberIds = aliveMembers;
    if (aliveMembers.length === 0) {
      f.alive = false;
      stats.destroy++;
      // 滅亡。主体なし、対象は勢力(charId空間外なので targetId は null)。
      events.push(ev(turn, EventKind.Destroy, null, null, ReasonType.None, null));
    }
  }

  return events;
}

function ns(v: number): number {
  return (v + 100) / 200;
}