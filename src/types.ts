// File: src/types.ts
export type Id = number;

export const enum CharState {
  Active,   // 戦闘可能
  Broken,   // 私兵0、戦闘不能
  Captured, // 捕縛中
  Dead,     // 死亡
}

export interface Personality {
  ambition: number; // 野心 0-100
  loyalty: number;  // 義理堅さ 0-100
  courage: number;  // 剛胆さ 0-100
  cruelty: number;  // 残虐さ 0-100
}

export interface Character {
  id: Id;
  name: string;
  war: number;       // 武力 0-100
  intellect: number; // 知力 0-100
  charm: number;     // 魅力 0-100
  personality: Personality;
  troops: number;    // 私兵数
  morale: number;    // 士気 0-100
  food: number;      // 保有食料(日数)
  factionId: Id | null;
  homeBaseId: Id;    // 本拠地。MVP0では固定ラベル(移動・争奪なし)。
  state: CharState;
  kinIds: Id[];      // 縁者(親子/兄弟/盟友) 双方向リンク
}

export interface Faction {
  id: Id;
  name: string;
  leaderId: Id;
  memberIds: Id[];
  alive: boolean;
}

export interface Relation {
  affinity: number;   // 好感 -100..100
  obligation: number; // 恩義 -100..100
  grudge: number;     // 遺恨 0..100
}

export const enum EventKind {
  Battle,
  Betray,
  Independ,
  Recruit,
  Destroy,
  Death,
  Raid,
  Release,
  Execute,
}

// 行動の「なぜ」を表す語彙。関係3軸＋性格に対応づける。
// 傑士回顧録・年代記・噂のすべてが参照する共通言語。
export const enum ReasonType {
  None,
  Grudge,          // 遺恨から(→ 攻撃・離反)
  LostObligation,  // 恩義を失って(→ 独立・離反)
  Ambition,        // 野心から(→ 独立)
  Loyalty,         // 義理立てして(→ 残留)
  Affinity,        // 好感から(→ 勧誘・寝返り先選択)
  Starvation,      // 食料難から(→ 略奪・餓死)
  Cruelty,         // 残虐さから(→ 処刑)
  Opportunity,     // 好機を見て(→ 略奪・攻撃)
  PowerSeek,       // より強い勢力を求めて(→ 寝返り)
  KinRevenge,      // 縁者の仇討ち(→ 攻撃。最重要の物語要素)
}

export interface GameEvent {
  turn: number;
  kind: EventKind;
  actorId: Id | null;        // 行動主体
  targetId: Id | null;       // 対象
  reason: ReasonType;        // 行動の動機
  reasonTargetId: Id | null; // 理由が指す相手(KinRevengeなら殺された縁者ID等)
  text: string;              // 空ならlog.ts側で因果文を組み立てる(段階移行用)
}

export interface Stats {
  betray: number;
  independ: number;
  destroy: number;
  recruitSuccess: number;
  death: number;
}

export const enum ActionKind {
  Stay,
  Serve,
  Defect,    // 別勢力へ寝返り
  Independ,  // 独立
  Raid,      // 略奪
  Recruit,   // 勧誘
  Attack,    // 敵勢力武将を攻撃
}

export interface Decision {
  charId: Id;
  kind: ActionKind;
  targetCharId: Id | null;    // 攻撃/勧誘/略奪/寝返り先の対象武将
  targetFactionId: Id | null; // 寝返り先勢力
  reason: ReasonType;         // 支配的要因
  reasonTargetId: Id | null;  // 理由が指す相手(KinRevengeなら殺された縁者ID等)
}