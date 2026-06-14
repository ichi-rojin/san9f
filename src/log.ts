// File: src/log.ts
import {
  GameEvent,
  EventKind,
  ReasonType,
  Character,
  Faction,
  Id,
} from "./types";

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

// kind × reason から因果文を組み立てる。text 直書きからの脱却。
function composeText(ctx: Ctx, e: GameEvent): string {
  const actor = charName(ctx, e.actorId);
  const target = charName(ctx, e.targetId);
  const why = reasonPhrase(ctx, e);

  switch (e.kind) {
    case EventKind.Raid:
      return `【略奪】${actor} は${why}${target} の蓄えを奪った`;

    case EventKind.Battle: {
      // 継承イベントは actor のみ・target なし・reason None で届く。
      if (e.targetId === null && e.reason === ReasonType.None) {
        return `【継承】${actor} が ${facNameOfChar(ctx, e.actorId)} の当主を継いだ`;
      }
      return `【合戦】${actor}(${facNameOfChar(ctx, e.actorId)}) は${why}${target}(${facNameOfChar(ctx, e.targetId)}) に兵を向けた`;
    }

    case EventKind.Execute:
      return `【処刑】${actor} は捕えた ${target} を${why || "斬った"}${why ? "斬った" : ""}`;

    case EventKind.Release:
      return `【解放】${actor} は降った ${target} を解き放った(${target} は恩義を感じた)`;

    case EventKind.Recruit:
      return `【引抜】${actor} は${why}${target} を ${facNameOfChar(ctx, e.actorId)} へ招き入れた`;

    case EventKind.Betray:
      return `【離反】${actor} は${why}${target} のもとを去り寝返った`;

    case EventKind.Independ:
      return target
        ? `【独立】${actor} は${why}${target} のもとを離れ旗を揚げた`
        : `【独立】${actor} は${why}新たに旗を揚げた`;

    case EventKind.Death:
      return e.reason === ReasonType.Starvation
        ? `【餓死】${actor} が飢えと失意のうちに倒れた`
        : `【死亡】${actor} が世を去った`;

    case EventKind.Destroy:
      // 主体なし。勢力名が引けないため text 直書き運用(systems側で要補完)か汎用文。
      return `【滅亡】一つの勢力が所属武将を失い消滅した`;

    default:
      return "";
  }
}

// イベントをHTML文字列化。text が空なら reason から因果文を生成する。
export function renderEvents(
  events: GameEvent[],
  chars: Map<Id, Character>,
  factions: Map<Id, Faction>
): string {
  const ctx: Ctx = { chars, factions };
  let out = "";
  for (const e of events) {
    const body = e.text !== "" ? e.text : composeText(ctx, e);
    out += `<span class="turn">[${e.turn}旬]</span> <span class="${cls(e.kind)}">${body}</span>\n`;
  }
  return out;
}