// File: src/geo.ts
import type { Id } from "./types";

// 拠点。MVP0では純粋な「ラベル」。
// 隣接グラフ・移動・領土争奪は持たない(地理シミュレーションの凍結を維持)。
// イベントの「どこで」を表示するための静的な文脈データ。
export interface Base {
  id: Id;
  name: string;   // 例: 洛陽
  region: string; // 例: 中央域西部
  asset: string;  // 例: 穀倉地帯(権益)
}

// 固定地誌。seed に依存しない世界の骨格。
export const BASES: Base[] = [
  { id: 0, name: "洛陽", region: "中央域西部", asset: "穀倉地帯" },
  { id: 1, name: "長安", region: "西域東部", asset: "交易路" },
  { id: 2, name: "虎牢関", region: "中央域北部", asset: "関所" },
  { id: 3, name: "許昌", region: "中央域南部", asset: "政庁" },
  { id: 4, name: "鄴城", region: "河北南部", asset: "鉄鉱" },
  { id: 5, name: "武威", region: "西涼北部", asset: "牧馬地" },
  { id: 6, name: "宛城", region: "荊北中部", asset: "要衝" },
  { id: 7, name: "成都", region: "巴蜀盆地", asset: "天府の地" },
];

const BASE_MAP: Map<Id, Base> = new Map(BASES.map((b) => [b.id, b]));

export function getBase(id: Id | null): Base | null {
  if (id === null) return null;
  return BASE_MAP.get(id) ?? null;
}

export function baseName(id: Id | null): string {
  return getBase(id)?.name ?? "不明の地";
}

// ゲーム開始時に一度だけ出す地誌一覧テキスト。
export function renderGazetteer(): string {
  let out = `<span class="gazetteer-title">━━━━ 地誌 ━━━━</span>\n`;
  for (const b of BASES) {
    out += `<span class="base-name">${b.name}</span> <span class="base-region">${b.region}</span> <span class="base-asset">${b.asset}</span>\n`;
  }
  out += `<span class="gazetteer-title">━━━━━━━━━━━━</span>\n`;
  return out;
}