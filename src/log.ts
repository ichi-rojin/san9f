// File: src/log.ts
import {
  GameEvent,
  EventKind,
  ReasonType,
  Character,
  Faction,
  CharState,
  Id,
} from "./types";
import { baseName } from "./geo";

function cls(kind: EventKind): string {
  switch (kind) {
    case EventKind.Betray: return "betray";
    case EventKind.Independ: return "independ";
    case EventKind.Recruit: return "recruit";
    case EventKind.Destroy: return "destroy";
    case EventKind.Battle: return "battle";
    case EventKind.Death: return "death";
    case EventKind.Raid: return "raid";
    case EventKind.Release: return "release";
    case EventKind.Execute: return "execute";
    default: return "";
  }
}

// 名前解決ユーティリティ束。
interface Ctx {
  chars: Map<Id, Character>;
  factions: Map<Id, Faction>;
}

function charName(ctx: Ctx, id: Id | null): string {
  if (id === null) return "";
  return ctx.chars.get(id)?.name ?? "?";
}

// 武将IDからその所属勢力名を引く。
function facNameOfChar(ctx: Ctx, id: Id | null): string {
  if (id === null) return "無所属";
  const c = ctx.chars.get(id);
  if (!c || c.factionId === null) return "無所属";
  return ctx.factions.get(c.factionId)?.name ?? "?";
}

// 武将IDから本拠地名を引く(空間因果の核)。
function baseOfChar(ctx: Ctx, id: Id | null): string {
  if (id === null) return "";
  const c = ctx.chars.get(id);
  if (!c) return "";
  return baseName(c.homeBaseId);
}

// 「名前(地名)」形式。地名が引ければ付与する。
function nameWithBase(ctx: Ctx, id: Id | null): string {
  const nm = charName(ctx, id);
  if (!nm) return "";
  const b = baseOfChar(ctx, id);
  return b ? `${nm}(${b})` : nm;
}

// reason を日本語の動機句に変換。KinRevenge は相手名を差し込む。
function reasonPhrase(ctx: Ctx, e: GameEvent): string {
  switch (e.reason) {
    case ReasonType.Grudge: return "遺恨から";
    case ReasonType.KinRevenge: {
      const kin = charName(ctx, e.reasonTargetId);
      return kin ? `${kin}の仇への遺恨から` : "縁者の仇への遺恨から";
    }
    case ReasonType.LostObligation: return "主君への恩義を失い";
    case ReasonType.Ambition: return "己の野心のままに";
    case ReasonType.Loyalty: return "義理立てして";
    case ReasonType.Affinity: return "好誼を頼って";
    case ReasonType.Starvation: return "飢えに迫られ";
    case ReasonType.Cruelty: return "情けをかけず";
    case ReasonType.Opportunity: return "好機と見て";
    case ReasonType.PowerSeek: return "より強き旗の下を求めて";
    default: return "";
  }
}

// kind × reason × 地名 から因果文を組み立てる。
// reason は「なぜ」、地名は「どこで」。両者は文字列としてここで合流する。
function composeText(ctx: Ctx, e: GameEvent): string {
  const actor = charName(ctx, e.actorId);
  const target = charName(ctx, e.targetId);
  const why = reasonPhrase(ctx, e);

  switch (e.kind) {
    case EventKind.Raid:
      return `【略奪】${nameWithBase(ctx, e.actorId)} は${why}${nameWithBase(ctx, e.targetId)} の蓄えを奪った`;

    case EventKind.Battle: {
      // 継承イベントは actor のみ・target なし・reason None で届く。
      if (e.targetId === null && e.reason === ReasonType.None) {
        return `【継承】${actor} が ${facNameOfChar(ctx, e.actorId)} の当主を継いだ`;
      }
      return `【合戦】${nameWithBase(ctx, e.actorId)}〔${facNameOfChar(ctx, e.actorId)}〕 は${why}${nameWithBase(ctx, e.targetId)}〔${facNameOfChar(ctx, e.targetId)}〕 に兵を向けた`;
    }

    case EventKind.Execute:
      return `【処刑】${nameWithBase(ctx, e.actorId)} は捕えた ${target} を情けをかけず斬った`;

    case EventKind.Release:
      return `【解放】${actor} は降った ${target} を解き放った(${target} は恩義を感じた)`;

    case EventKind.Recruit:
      return `【引抜】${actor} は${why}${target} を ${facNameOfChar(ctx, e.actorId)} へ招き入れた`;

    case EventKind.Betray:
      return `【離反】${nameWithBase(ctx, e.actorId)} は${why}${target} のもとを去り寝返った`;

    case EventKind.Independ:
      return target
        ? `【独立】${nameWithBase(ctx, e.actorId)} は${why}${target} のもとを離れ旗を揚げた`
        : `【独立】${nameWithBase(ctx, e.actorId)} は${why}新たに旗を揚げた`;

    case EventKind.Death:
      return e.reason === ReasonType.Starvation
        ? `【餓死】${nameWithBase(ctx, e.actorId)} が飢えと失意のうちに倒れた`
        : `【死亡】${actor} が世を去った`;

    case EventKind.Destroy:
      return `【滅亡】一つの勢力が所属武将を失い消滅した`;

    default:
      return "";
  }
}

// --- 暦表示 ---

// 旬(turn=1から)を 年・季・第N旬 に変換。1年=4季、1季=3旬と定義。
export interface Calendar {
  year: number;
  seasonLabel: string;
  jun: number;
}

const SEASONS = ["春", "夏", "秋", "冬"];

export function toCalendar(turn: number, baseYear = 205): Calendar {
  // turn 1 を 初年 春 第1旬 とする。
  const idx = turn - 1;
  const junTotal = idx; // 0始まり
  const year = baseYear + Math.floor(junTotal / 12);
  const within = junTotal % 12;       // 0..11
  const season = Math.floor(within / 3); // 0..3
  const jun = (within % 3) + 1;          // 1..3
  return { year, seasonLabel: SEASONS[season], jun };
}

// 旬ヘッダー(B)。
export function renderTurnHeader(turn: number): string {
  const cal = toCalendar(turn);
  return (
    `<span class="turn-rule">━━━━━━━━━━━━━━</span>\n` +
    `<span class="turn-head">${cal.year}年 ${cal.seasonLabel} 第${cal.jun}旬</span>\n` +
    `<span class="turn-rule">━━━━━━━━━━━━━━</span>\n`
  );
}

// --- 旬末サマリー(D) ---

// 勢力の支配拠点を、所属武将の homeBaseId 集約で導出する。
// 勢力に拠点配列を持たせないことで、寝返り・独立に自動追従する。
function factionBases(ctx: Ctx, fac: Faction): string[] {
  const set = new Set<string>();
  for (const id of fac.memberIds) {
    const c = ctx.chars.get(id);
    if (c && c.state !== CharState.Dead) set.add(baseName(c.homeBaseId));
  }
  return Array.from(set);
}

// 毎旬、変化のみでなく全体の勢力図を出す。簡素版(勢力名＋支配拠点のみ)。
export function renderTurnSummary(
  turn: number,
  chars: Map<Id, Character>,
  factions: Map<Id, Faction>
): string {
  const ctx: Ctx = { chars, factions };
  const cal = toCalendar(turn);
  let out =
    `<span class="turn-rule">━━━━━━━━━━━━━━</span>\n` +
    `<span class="summary-head">${cal.year}年 ${cal.seasonLabel} 第${cal.jun}旬 終了 ─ 勢力状況</span>\n`;

  // 兵力降順に勢力を並べ、版図を把握しやすくする。
  const alive = Array.from(factions.values()).filter((f) => f.alive);
  alive.sort((a, b) => {
    const pa = a.memberIds.reduce((s, id) => s + (chars.get(id)?.troops ?? 0), 0);
    const pb = b.memberIds.reduce((s, id) => s + (chars.get(id)?.troops ?? 0), 0);
    return pb - pa;
  });

  for (const f of alive) {
    const bases = factionBases(ctx, f);
    const members = f.memberIds.filter((id) => {
      const c = chars.get(id);
      return c && c.state !== CharState.Dead;
    }).length;
    out += `<span class="summary-fac">${f.name}</span> <span class="summary-bases">${bases.length ? bases.join("・") : "拠点なし"}</span> <span class="summary-meta">(武将${members})</span>\n`;
  }

  // 無所属の活動者も一行で俯瞰できるようにする。
  const ronin = Array.from(chars.values()).filter(
    (c) => c.factionId === null && c.state !== CharState.Dead
  );
  if (ronin.length > 0) {
    const names = ronin.map((c) => `${c.name}(${baseName(c.homeBaseId)})`).join("、");
    out += `<span class="summary-ronin">無所属</span> ${names}\n`;
  }

  out += `<span class="turn-rule">━━━━━━━━━━━━━━</span>\n`;
  return out;
}

// イベント列をHTML化。text が空なら reason＋地名から因果文を生成する。
export function renderEvents(
  events: GameEvent[],
  chars: Map<Id, Character>,
  factions: Map<Id, Faction>
): string {
  const ctx: Ctx = { chars, factions };
  let out = "";
  for (const e of events) {
    const body = e.text !== "" ? e.text : composeText(ctx, e);
    out += `<span class="${cls(e.kind)}">${body}</span>\n`;
  }
  return out;
}