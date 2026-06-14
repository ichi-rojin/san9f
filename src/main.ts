// File: src/main.ts
import { World } from "./world";
import { renderEvents } from "./log";
import { GameEvent, EventKind, ReasonType } from "./types";

const MAX_TURN = 100;

const seedInput = document.getElementById("seed") as HTMLInputElement;
const resetBtn = document.getElementById("reset") as HTMLButtonElement;
const pauseBtn = document.getElementById("pause") as HTMLButtonElement;
const statsDiv = document.getElementById("stats") as HTMLDivElement;
const logDiv = document.getElementById("log") as HTMLDivElement;
const speedBtns = document.querySelectorAll<HTMLButtonElement>("button[data-speed]");

let world: World;
let timer: number | null = null;
let speed = 100;
let paused = false;

function appendLog(events: GameEvent[]): void {
  if (events.length === 0) return;
  logDiv.innerHTML += renderEvents(events, world.chars, world.factions);
  logDiv.scrollTop = logDiv.scrollHeight;
}

function showStats(final: boolean): void {
  const s = world.stats;
  statsDiv.textContent =
    `${final ? "=== 100旬 終了 集計 ===" : "進行中..."}\n` +
    `経過: ${world.turn}旬\n` +
    `現存勢力数: ${world.aliveFactionCount()}\n` +
    `生存武将数: ${world.aliveCharCount()}\n` +
    `裏切り(寝返り)回数: ${s.betray}\n` +
    `独立(旗揚げ)回数: ${s.independ}\n` +
    `滅亡回数: ${s.destroy}\n` +
    `勧誘成功回数: ${s.recruitSuccess}\n` +
    `死亡数: ${s.death}`;
}

function stopTimer(): void {
  if (timer !== null) {
    clearInterval(timer);
    timer = null;
  }
}

function runInstant(): void {
  stopTimer();
  while (world.turn < MAX_TURN) {
    appendLog(world.step());
  }
  showStats(true);
}

function runTimed(): void {
  stopTimer();
  if (speed === 0) {
    runInstant();
    return;
  }
  timer = window.setInterval(() => {
    if (paused) return;
    if (world.turn >= MAX_TURN) {
      stopTimer();
      showStats(true);
      return;
    }
    appendLog(world.step());
    showStats(false);
  }, speed);
}

function reset(): void {
  stopTimer();
  paused = false;
  const seed = parseInt(seedInput.value, 10) || 1;
  world = new World(seed);
  logDiv.innerHTML = "";
  // システムメッセージは text 直書き。composeText は text!=="" を素通しする。
  appendLog([
    {
      turn: 0,
      kind: EventKind.Battle,
      actorId: null,
      targetId: null,
      reason: ReasonType.None,
      reasonTargetId: null,
      text: `=== seed ${seed} で世界生成。勢力${world.aliveFactionCount()} / 武将${world.aliveCharCount()} ===`,
    },
  ]);
  showStats(false);
  runTimed();
}

resetBtn.addEventListener("click", reset);
pauseBtn.addEventListener("click", () => {
  paused = !paused;
});
speedBtns.forEach((b) => {
  b.addEventListener("click", () => {
    speed = parseInt(b.dataset.speed || "100", 10);
    if (world && world.turn < MAX_TURN) runTimed();
  });
});

// 初回起動
reset();