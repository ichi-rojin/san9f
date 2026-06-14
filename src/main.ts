// File: src/main.ts
import { World } from "./world";
import {
  renderEvents,
  renderTurnHeader,
  renderTurnSummary,
} from "./log";
import { renderGazetteer } from "./geo";
import { GameEvent } from "./types";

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

// 生のHTML文字列を末尾に追記する低レベル関数。
function append(html: string): void {
  if (!html) return;
  logDiv.innerHTML += html;
  logDiv.scrollTop = logDiv.scrollHeight;
}

// 1旬分を「ヘッダー → イベント → 旬末サマリー」の塊として描画する。
// これにより旬の区切り(B)と毎旬の全体俯瞰(D)が常にセットで出る。
function renderTurnBlock(turn: number, events: GameEvent[]): void {
  let block = renderTurnHeader(turn);
  if (events.length > 0) {
    block += renderEvents(events, world.chars, world.factions);
  } else {
    block += `<span class="quiet">この旬、目立った動きはなかった</span>\n`;
  }
  block += renderTurnSummary(turn, world.chars, world.factions);
  append(block);
}

function showStats(final: boolean): void {
  const s = world.stats;
  statsDiv.textContent =
    `${final ? "=== 集計(終了) ===" : "進行中..."}\n` +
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

function stepAndRender(): void {
  const turn = world.turn + 1;
  const events = world.step();
  renderTurnBlock(turn, events);
}

function runInstant(): void {
  stopTimer();
  while (world.turn < MAX_TURN) {
    stepAndRender();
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
    stepAndRender();
    showStats(false);
  }, speed);
}

function reset(): void {
  stopTimer();
  paused = false;
  const seed = parseInt(seedInput.value, 10) || 1;
  world = new World(seed);
  logDiv.innerHTML = "";

  // 起動時の固定演出。地誌一覧(A)→世界生成告知の順。
  append(
    `<span class="boot">=== seed ${seed} で世界生成。勢力${world.aliveFactionCount()} / 武将${world.aliveCharCount()} ===</span>\n`
  );
  append(renderGazetteer());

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