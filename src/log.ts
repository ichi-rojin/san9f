// File: src/log.ts
import { GameEvent, EventKind } from "./types";

function cls(kind: EventKind): string {
  switch (kind) {
    case EventKind.Betray: return "betray";
    case EventKind.Independ: return "independ";
    case EventKind.Recruit: return "recruit";
    case EventKind.Destroy: return "destroy";
    case EventKind.Battle: return "battle";
    case EventKind.Death: return "death";
    default: return "";
  }
}

// イベントをHTML文字列化(因果込みの文章はsystems側で生成済み)
export function renderEvents(events: GameEvent[]): string {
  let out = "";
  for (const e of events) {
    out += `<span class="turn">[${e.turn}旬]</span> <span class="${cls(e.kind)}">${e.text}</span>\n`;
  }
  return out;
}