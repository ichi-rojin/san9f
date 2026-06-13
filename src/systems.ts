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

const FACTION_NAMES_POOL = ["蒼狼軍", "赤虎勢", "白鳳家", "玄武閥", "黄龍党", "翠嵐衆", "蛟龍隊", "炎牙団", "氷狼衆", "雷鳴党"];

function nameOf(chars: Map<Id, Character>, id: Id): string {
  return chars.get(id)?.name ?? "?";
}
function facName(factions: Map<Id, Faction>, id: Id | null): string {
  if (id === null) return "無所属";
  return factions.get(id)?.name ?? "?";
}

function removeFromFaction(factions: Map<Id, Faction>, faction: Faction, charId: Id): void {
  faction.memberIds = faction.memberIds.filter((m) => m !== charId);
}

// 勢力の後継者選定(残存メンバーから最も野心+武力が高い者)
function resolveLeaderLoss(
  faction: Faction,
  chars: Map<Id, Character>
): Id | null {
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

let factionSeq = 100; // 新規勢力ID採番(初期4勢力と衝突しない)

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
        // 縁者にも軽い遺恨
        for (const k of t.kinIds) {
          const kin = chars.get(k);
          if (kin && kin.state === CharState.Active) onRaided(relations, k, c.id);
        }
        events.push({
          turn,
          kind: EventKind.Raid,
          text: `【略奪】${c.name} が ${t.name} の蓄えを奪った（食料難の${c.name}は飢えをしのいだ）`,
        });
        break;
      }

      case ActionKind.Attack: {
        if (d.targetCharId === null) break;
        const t = chars.get(d.targetCharId);
        if (!t || t.state !== CharState.Active) break;

        // 簡易戦闘: 武力*私兵*士気 の優劣で双方私兵を削る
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

        events.push({
          turn,
          kind: EventKind.Battle,
          text: `【合戦】${c.name}(${facName(factions, c.factionId)}) が ${t.name}(${facName(factions, t.factionId)}) と交戦。${winner.name} が優勢`,
        });

        // 敗者の私兵が尽きたら捕縛/処遇判定
        if (loser.troops <= 0) {
          loser.state = CharState.Captured;
          onCaptured(relations, loser.id, winner.id);
          // 残虐な勝者は処刑、寛大なら解放
          if (winner.personality.cruelty > 60 && rng() < 0.5) {
            loser.state = CharState.Dead;
            stats.death++;
            onExecuted(relations, loser, winner.id, chars);
            // 勢力から除去
            if (loser.factionId !== null) {
              const lf = factions.get(loser.factionId);
              if (lf) removeFromFaction(factions, lf, loser.id);
            }
            loser.factionId = null;
            events.push({
              turn,
              kind: EventKind.Execute,
              text: `【処刑】${winner.name} は捕えた ${loser.name} を斬った。${loser.kinIds.length > 0 ? "縁者が深い遺恨を抱いた" : ""}`,
            });
            events.push({
              turn,
              kind: EventKind.Death,
              text: `【死亡】${loser.name} が世を去った`,
            });
          } else {
            // 解放(恩義が生まれる)
            loser.state = CharState.Active;
            loser.troops = randInt(rng, 100, 300);
            onReleased(relations, loser.id, winner.id);
            events.push({
              turn,
              kind: EventKind.Battle,
              text: `【解放】${winner.name} は降った ${loser.name} を解き放った（${loser.name}は恩義を感じた）`,
            });
          }
        }

        // 同勢力の僚友がいれば共闘恩義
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
        // 成功率: 魅力 + 好感 - 対象の現主君への恩義*義理
        let resist = 0;
        if (t.factionId !== null) {
          const tLeader = chars.get(factions.get(t.factionId)!.leaderId);
          if (tLeader) {
            const rl = getRel(relations, t.id, tLeader.id);
            resist = (ns(rl.obligation) * (t.personality.loyalty / 100)) * 0.6;
          }
        }
        const chance = c.charm / 200 + ns(rel.affinity) * 0.4 - resist;
        if (rng() < chance) {
          // 寝返り成立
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
          events.push({
            turn,
            kind: EventKind.Recruit,
            text: `【引抜】${c.name} が ${t.name} を ${facName(factions, c.factionId)} へ勧誘し成功（旧主 ${facName(factions, oldFac)} は恨んだ）`,
          });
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
        events.push({
          turn,
          kind: EventKind.Betray,
          text: `【離反】${c.name} が ${oldFac.name} を裏切り ${newFac.name} へ寝返った（${nameOf(chars, oldLeaderId)} は激怒した）`,
        });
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
        events.push({
          turn,
          kind: EventKind.Independ,
          text: `【独立】${c.name} が ${oldFac ? oldFac.name + "から自立し" : ""}新勢力『${newName}』を旗揚げした`,
        });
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

// 食料・士気・私兵の維持処理 + 死亡判定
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

    // 食料消費(私兵に比例)
    const consume = Math.ceil(c.troops / 500);
    c.food -= consume;

    // 所属勢力からの補給
    if (c.factionId !== null) {
      c.food += randInt(rng, 4, 8);
    }
    c.food = Math.max(0, Math.min(120, c.food));

    // 食料0で士気低下
    if (c.food <= 0) {
      c.morale = Math.max(0, c.morale - randInt(rng, 5, 12));
    } else if (c.morale < 80) {
      c.morale = Math.min(90, c.morale + 2); // 安定時は回復
    }

    // 士気低下に応じた逃亡兵(私兵漸減)
    if (c.morale < 40) {
      const flee = Math.floor(c.troops * (40 - c.morale) / 400);
      c.troops = Math.max(0, c.troops - flee);
    }

    // 私兵があれば微増(徴募)
    if (c.factionId !== null && c.food > 20 && c.morale > 50) {
      c.troops += randInt(rng, 10, 40);
    }

    // 私兵0 → Broken
    if (c.troops <= 0 && c.state === CharState.Active) {
      c.state = CharState.Broken;
    }
    // Broken からの再起(無所属で食料があれば私兵再編)
    if (c.state === CharState.Broken && c.food > 30) {
      c.troops = randInt(rng, 200, 500);
      c.state = CharState.Active;
    }

    // 飢餓死(食料0が続き士気0)
    if (c.food <= 0 && c.morale <= 0 && rng() < 0.1) {
      c.state = CharState.Dead;
      stats.death++;
      if (c.factionId !== null) {
        const f = factions.get(c.factionId);
        if (f) removeFromFaction(factions, f, c.id);
      }
      c.factionId = null;
      events.push({
        turn,
        kind: EventKind.Death,
        text: `【餓死】${c.name} が飢えと失意のうちに倒れた`,
      });
    }
  }

  return events;
}

// 勢力の興亡判定(消滅・後継者)
export function resolveFactions(
  chars: Map<Id, Character>,
  factions: Map<Id, Faction>,
  turn: number,
  stats: Stats
): GameEvent[] {
  const events: GameEvent[] = [];

  for (const f of factions.values()) {
    if (!f.alive) continue;

    // 君主が死亡/離脱していたら後継
    const leader = chars.get(f.leaderId);
    const leaderGone =
      !leader || leader.state === CharState.Dead || leader.factionId !== f.id;
    if (leaderGone) {
      const heir = resolveLeaderLoss(f, chars);
      if (heir !== null) {
        f.leaderId = heir;
        events.push({
          turn,
          kind: EventKind.Battle,
          text: `【継承】${f.name} の当主が代わり ${nameOf(chars, heir)} が後を継いだ`,
        });
      }
    }

    // 生存メンバー数で消滅判定
    const aliveMembers = f.memberIds.filter((id) => {
      const c = chars.get(id);
      return c && (c.state === CharState.Active || c.state === CharState.Broken);
    });
    f.memberIds = aliveMembers;

    if (aliveMembers.length === 0) {
      f.alive = false;
      stats.destroy++;
      events.push({
        turn,
        kind: EventKind.Destroy,
        text: `【滅亡】${f.name} は所属武将を失い消滅した`,
      });
    }
  }

  return events;
}

function ns(v: number): number {
  return (v + 100) / 200;
}