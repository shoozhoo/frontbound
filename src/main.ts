import { tr, locale, languages, languageHref } from "./i18n.ts";
import {
  MapChangedError,
  battleKey,
  encodeBattle,
  restoreBattle,
  type RestoredBattle,
} from "./autosave";
import { atlas, stageCode, type NationalMap } from "./atlas";
import {
  operations,
  report,
  grades,
  forecast,
  victoryPercent,
  majorVictoryPercent,
} from "./operation";
import {
  unlocked as canPlay,
  nextStage,
  completed,
  record,
  endings,
  type Ending,
} from "./ending.ts";
import {
  endingList,
  picture,
  showEnding,
  showSequence,
  type Sequence,
} from "./ending-screen";
import { illustrations, opening, passages } from "./chronicle";
import { frontOrders, frontRoute } from "./north.ts";
import { holdSeconds } from "./polder.ts";
import { captureSeconds, briefing, radius } from "./missions.ts";
import { insignia } from "./identity";
import { loadScenery } from "./terrain";
import "./style.css";
import "./operation.css";
import "./story.css";
import {
  bindMatchup,
  comparison,
  fullCatalog,
  gallery,
  inspect,
  loadFleet,
  specifications,
} from "./fleet";

import {
  createIcons,
  Settings,
  BookOpen,
  Box,
  LockKeyhole,
  Star,
  Clock3,
  Layers,
  ArrowRight,
  ArrowLeft,
  Flag,
  Plus,
  Minus,
  Play,
  Pause,
  Square,
  FastForward,
  Map as MapIcon,
  X,
  Scan,
  Check,
  Focus,
  Users,
  Radio,
  ChevronRight,
  List,
  Target,
  Maximize,
  RotateCcw,
  RotateCw,
  Mountain,
} from "lucide";
import { airtime } from "./broadcast";
import { departureDuration } from "./railway";
import {
  prefs,
  save,
  ready,
  sound,
  whistle,
  playWeapon,
  setMusic,
  updateMusicVolume,
} from "./profile";
import {
  campaign as stages,
  center,
  flying,
  units,
  weapons,
  damage,
  dist,
  cost,
  count,
  validRoster,
  validate,
  type Point,
} from "./world";
import {
  Game,
  score,
  maxRange,
  priorityMode,
  shotAccuracy,
  sightOf,
  reachAt,
  jamRadius,
  type Unit,
} from "./game";
import { DeploymentPanel } from "./deployment-panel";
import { View } from "./view";
import { Controls, preventPageZoom } from "./input";
import { battleShortcut, bindBattleShortcuts } from "./battle-shortcuts";
const icons = {
  Settings,
  BookOpen,
  Box,
  LockKeyhole,
  Star,
  Clock3,
  Layers,
  ArrowRight,
  ArrowLeft,
  Flag,
  Plus,
  Minus,
  Play,
  Pause,
  Square,
  FastForward,
  Map: MapIcon,
  X,
  Scan,
  Check,
  Focus,
  Users,
  Radio,
  ChevronRight,
  List,
  Target,
  Maximize,
  RotateCcw,
  RotateCw,
  Mountain,
};
const icon = (name: string) => '<i data-lucide="' + name + '"></i>';
const $ = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!;
const main = $("main"),
  dialog = $<HTMLDialogElement>("dialog");
const newTrial = () => ({
  metres: 100,
  shooterMoving: false,
  targetMoving: false,
});
let trial = newTrial();
let stopStudio: (() => void) | undefined;
dialog.addEventListener("close", () => {
  stopStudio?.();
  stopStudio = undefined;
  dialog.classList.remove("hangar", "debrief");
});
const paint = () => createIcons({ icons });
const pad = (n: number) => String(n).padStart(2, "0");
const time = (sec: number) => pad(Math.floor(sec / 60)) + ":" + pad(sec % 60);
const logo =
  '<div class="logo"><svg viewBox="0 0 56 38" fill="currentColor"><path d="M0 35 21 2l21 33H31L21 18 10 35zm36-21 5-8 15 29H46z"/></svg>FRONTBOUND</div>';
const options =
  `<nav><button data-do="help" aria-label="${tr("操作ガイド")}">` +
  icon("book-open") +
  `<span>${tr("操作ガイド")}</span></button><button data-do="settings" aria-label="${tr("設定")}">` +
  icon("settings") +
  "</button></nav>";
const best = (i: number) => prefs.campaignStars[i] ?? 0;
let index = 0,
  stage = stages[index],
  list: number[] = [],
  view: View,
  game: Game,
  input: Controls;
let screen = "",
  last = 0,
  acc = 0,
  notice: Point | undefined,
  until = 0,
  register = false;
const active = () => screen === "battle" && !dialog.open && !game.result;
function currentCatalog() {
  if (screen === "menu") return fullCatalog;
  // game.all retains destroyed units and includes reinforcements from the start.
  const types = new Set(game.all.map((unit) => unit.type));
  if (screen === "prep") stage.available.forEach((id) => types.add(id));
  const models = fullCatalog.models.filter((id) => types.has(id));
  return { models, opponents: models };
}
const unlocked = (i: number) => canPlay(i, prefs.campaignStars);
function stars(n: number) {
  return (
    `<span class="stars" role="img" aria-label="${tr("星")}${n}${tr("個／3個")}">` +
    [1, 2, 3]
      .map(
        (i) =>
          '<span class="' +
          (i <= n ? "gold" : "") +
          '">' +
          icon("star") +
          "</span>",
      )
      .join("") +
    "</span>"
  );
}
const grading = () =>
  tr(
    "主任務達成で★1 辛勝。戦力を{victoryPercent}%以上残すか、副任務を達成すると★2 勝利。副任務を達成し、戦力を{majorPercent}%以上残すと★3 大勝。",
    { victoryPercent, majorPercent: majorVictoryPercent(stage) },
  );
const names = stages.map((s) => tr(s.name));
let briefingTab = 0;
let deployment: DeploymentPanel;
let planned: number[] = [];
let briefPose: (Point & { angle: number; zoom: number }) | undefined;
const onBriefMap = () =>
  screen === "prep" && !!view.briefFrame && !dialog.open && !main.inert;
function openArchive() {
  modal(tr("停戦の記録"), endingList(prefs.seenEndings));
}

// Players with progress from before the prologue can replay it voluntarily.
const needsOpening = () =>
  !prefs.seenOpening && !prefs.campaignStars.some(Boolean);

function readChapter(sequence: Sequence, replay: boolean) {
  if (screen === "result") {
    screen = document.body.className = "cinema";
    setMusic("menu");
  }
  dialog.classList.remove("debrief");
  dialog.classList.add("chronicle");
  dialog.scrollTop = 0;
  if (!dialog.open) dialog.showModal();
  showSequence(dialog, logo, sequence, () => {
    dialog.close();
    dialog.classList.remove("chronicle");
    dialog.replaceChildren();
    if (!replay) {
      if (index === 0) {
        prefs.seenOpening = true;
        save();
      }
      prepare();
    }
  });
  paint();
}

function readOpening(replay: boolean) {
  readChapter(
    {
      title: tr("序章　国境の朝"),
      label: tr("序章"),
      exit: replay ? tr("閉じる") : tr("スキップ"),
      finish: replay ? tr("一覧に戻る") : tr("第1戦へ"),
      frames: opening.map(({ image, ...frame }) => ({
        ...frame,
        src: picture(image, "chronicle"),
      })),
    },
    replay,
  );
}

function readPassage(replay: boolean) {
  const from = index === 15 ? 9 : index - 1;
  const before = stageCode(from),
    after = stageCode(index);
  const story = passages[after];
  if (!story || !unlocked(index)) return;
  const point = (i: number) => operations[i].location.split(tr("・"))[0];
  const route = `${point(from)} → ${point(index)}`;
  readChapter(
    {
      title: route,
      label: `${before} → ${after}`,
      exit: replay ? tr("閉じる") : tr("スキップ"),
      finish: replay ? tr("作戦地図に戻る") : tr("作戦概要へ"),
      frames: [
        {
          src: picture(before, "chronicle"),
          alt: illustrations[before],
          panorama: before === "01",
          label: tr("{place}　戦闘後", { place: point(from) }),
          heading: story.title,
          text: story.aftermath,
        },
        {
          src: picture(after, "chronicle"),
          alt: illustrations[after],
          label: `${operations[index].day}　${point(index)}`,
          heading: story.destination,
          text: story.stakes,
          map: `<aside class="passageRoute" aria-label="${route}">
          ${atlas(index, names, "preview", (i) => i === from || i === index)}
          <span>${route}</span></aside>`,
        },
      ],
    },
    replay,
  );
}

function playEnding(id: Ending, archive: boolean) {
  if (!Object.hasOwn(endings, id) || !prefs.seenEndings.includes(id)) return;
  dialog.close();
  dialog.replaceChildren();
  screen = document.body.className = "cinema";
  setMusic("ending");
  showEnding(main, id, logo, archive, () => {
    menu();
    if (archive) openArchive();
  });
  paint();
}
const courses = { A: tr("最後の峠"), B: tr("反転攻勢") };
type Course = keyof typeof courses;
const courseStart = (course: Course) => (course === "A" ? 10 : 15);
const courseAt = (i: number): Course => (i < 15 ? "A" : "B");

function stageRow(i: number) {
  if (!unlocked(i)) return "";
  const code = stageCode(i);
  return `<button data-do="stage" data-i="${i}" class="stage storyStage">
    <strong>${code}</strong><div><span class="stageName">${names[i]}${prefs.secondaryWins.includes(code) ? " ✓" : ""}</span><em>${stages[i].theme.split(tr("・"))[0]}</em></div>
    ${stars(best(i))}</button>`;
}

function chapterRows() {
  return [tr("国境の朝"), tr("避難路の確保"), tr("北部合同反撃")]
    .map((title, chapter) => {
      const start = chapter * 3;
      if (!unlocked(start)) return "";
      const rows = Array.from({ length: chapter === 2 ? 4 : 3 }, (_, n) =>
        stageRow(start + n),
      );
      const prologue =
        chapter === 0 && !needsOpening()
          ? `<button class="archive" data-do="opening">${icon("book-open")}${tr("序章を読む")}</button>`
          : "";
      return `<h2>${tr("第{number}章", { number: chapter + 1 })}　${title}${prologue}</h2>${rows.join("")}`;
    })
    .join("");
}

function coursePanels(front: Course) {
  return (["A", "B"] as const)
    .map((route) => {
      const start = courseStart(route),
        active = front === route;
      if (!unlocked(start))
        return `<div class="coursePanel back" data-course="${route}">
          <div class="courseHandle lockedCourse"><strong>${route}</strong>${icon("lock-keyhole")}<span>${tr("第7〜10戦で3連続大勝すると解放")}</span><span class="courseRail" aria-hidden="true"><span>${route}${icon("lock-keyhole")}</span></span></div>
        </div>`;
      const progress = tr("副任務 {count} / 4", {
        count: completed(route, prefs),
      });
      return `<div class="coursePanel ${active ? "front" : "back"}" data-course="${route}">
      <button class="courseHandle" data-do="course" data-i="${start}" aria-pressed="${active}">
        <strong>${route}</strong> ${courses[route]}<span>${progress}</span>
        ${active ? "" : `<span class="courseRail" aria-hidden="true"><span>${route}${icon("chevron-right")}</span></span>`}
      </button>
      ${active ? `<div class="courseStages">${Array.from({ length: 5 }, (_, n) => stageRow(start + n)).join("")}</div>` : ""}
    </div>`;
    })
    .join("");
}

function finalChapter() {
  if (!best(9)) return "";
  const front = index >= 10 ? courseAt(index) : frontRoute(prefs.campaignStars);
  return `<div class="courseHeading"><h2>${tr("終章")}</h2>
    ${prefs.seenEndings.length ? `<button class="archive" data-do="endings">${icon("book-open")}${tr("停戦の記録")}　${prefs.seenEndings.length} / 4</button>` : ""}</div>
    <div class="courseDeck">${coursePanels(front)}</div>`;
}

// The list moves one pixel per pixel scrolled. Ease the map to a stop
// over twice its travel, without a time-based animation lagging behind touch.
function bindStageScroll() {
  const cards = $(".cards"),
    theatre = $(".theatre"),
    plane = $(".theatre .geoPlane");
  if (!cards || !plane) return;
  const full = parseFloat(getComputedStyle(plane).height);
  const minimum = parseFloat(getComputedStyle(theatre).minHeight);
  const travel = minimum > 0 ? Math.max(0, full - minimum) : 0;
  let previous = -1;
  function update() {
    const t = travel
      ? Math.min(1, Math.max(0, cards.scrollTop) / (2 * travel))
      : 0;
    if (t === previous) return;
    previous = t;
    const fold = travel * t * (2 - t);
    theatre.style.setProperty("--fold", fold + "px");
    theatre.style.setProperty(
      "--map-scale",
      String(travel ? 1 - fold / full : 1),
    );
    cards.style.setProperty("--fold", fold + "px");
  }
  cards.onscroll = travel ? update : null;
  update();
}

document.documentElement.lang = locale;
document.querySelector("#loading strong")!.textContent =
  tr("作戦資料を読み込み中…");
const alternate = locale === "ja" ? "en" : "ja";
function menu() {
  mountBriefMap(false);
  $("#forecast")?.remove();
  setMusic("menu");
  screen = document.body.className = "menu";
  // A battle restored from a pre-progression save may precede its unlock.
  if (!unlocked(index)) index = 0;
  main.innerHTML = `<header>${logo}${options.replace("<nav>", `<nav><a class="language" lang="${alternate}" hreflang="${alternate}">${languages[alternate]}</a><button data-do="inspect" data-i="1" aria-label="${tr("機体図鑑")}">` + icon("box") + `<span>${tr("機体図鑑")}</span></button>`)}</header>
 <section class="campaign">
 <h1>${tr("ステージ選択")}</h1>
 <div class="cards" role="region" aria-label="${tr("ステージ一覧")}" tabindex="0">
 ${chapterRows()}
 ${finalChapter()}
 </div>
 <div class="stats"></div>
 <button class="primary" data-do="prepare"></button></section>
 <aside class="theatre"></aside>
 <footer>${best(9) ? '<span class="route"></span>' : "<span></span>"}${tr("作戦完了")}　<b>${stages.filter((_, i) => best(i)).length} / ${best(9) ? stages.length : 10}</b></footer>`;
  $<HTMLAnchorElement>("a.language").href = languageHref(
    alternate,
    new URL(location.href),
  );
  selectStage(index);
  bindStageScroll();
}

function selectStage(i: number, panelTap = false) {
  const camera = main.querySelector<NationalMap>(".country.large")?.camera;
  const cards = $(".cards");
  const deck = $(".courseDeck");
  if (i >= 10 && $(".coursePanel.front").dataset.course !== courseAt(i)) {
    deck.innerHTML = coursePanels(courseAt(i));
    if (panelTap)
      deck
        .querySelector<HTMLButtonElement>(".front .courseHandle")!
        .focus({ preventScroll: true });
  }
  index = i;
  stage = stages[index];
  const selected = $<HTMLButtonElement>(`.cards .stage[data-i="${i}"]`);
  const previous = cards.querySelector(".selected");
  previous?.classList.remove("selected");
  previous?.removeAttribute("aria-current");
  selected.classList.add("selected");
  selected.setAttribute("aria-current", "step");
  const action = $<HTMLButtonElement>('[data-do="prepare"]');
  const destination =
    i === 0 && needsOpening() ? tr("オープニングへ") : tr("ブリーフィングへ");
  action.innerHTML = `<span>${stageCode(i)}　${tr(stage.name)}</span>${destination}${icon("arrow-right")}`;
  $(".stats").innerHTML =
    `<div>${icon("layers")}${tr("追加予算")}<b>＋${stage.budget - cost(stage.preset)}</b></div><div>${icon("clock-3")}${tr("制限時間")}<b>${time(stage.time)}</b></div>`;
  $(".theatre").innerHTML =
    `<div class="mapHeading"><b>${tr("エルディア共和国")}</b>　${tr("/　全域図")}</div>
 ${atlas(index, names, "menu", unlocked)}
 <div class="dispatch"><b>${operations[index].day}　·　${operations[index].location}</b><strong>${operations[index].title}</strong></div>`;
  if (best(9)) {
    const route =
      index >= 10 ? courseAt(index) : frontRoute(prefs.campaignStars);
    $("footer .route").textContent = tr("進路　{route} {course}", {
      route,
      course: courses[route],
    });
  }
  paint();
  main.querySelector<NationalMap>(".country.large")?.restore(camera, true);
  // Keep the selected stage in view without scrolling the page.
  const viewport = cards.getBoundingClientRect(),
    row = selected.getBoundingClientRect();
  if (i === 9 && best(9)) {
    cards.scrollTop += Math.min(
      row.top - viewport.top,
      Math.max(0, deck.getBoundingClientRect().bottom - viewport.bottom),
    );
  } else if (row.top < viewport.top || row.bottom > viewport.bottom) {
    if (i >= 10 && deck.offsetHeight <= cards.clientHeight)
      cards.scrollTop = cards.scrollHeight;
    else
      cards.scrollTop +=
        row.top - viewport.top - (viewport.height - row.height) / 2;
  }
}
// Give the browser a paint opportunity before each synchronous WebGL/terrain task.
function afterPaint() {
  return new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );
}
async function prepare(reset = true, saved?: RestoredBattle) {
  const loading = $("#loading");
  if (!loading.hidden) return;
  main.inert = true;
  main.setAttribute("aria-busy", "true");
  $("#loadingStage").textContent = tr("本編 {code}　/　{name}", {
    code: stageCode(index),
    name: tr(stage.name),
  });
  $("#loadingStep").textContent = saved
    ? tr("中断した戦闘を復元しています")
    : tr("地形を生成しています");
  loading.hidden = false;
  try {
    await afterPaint();
    await buildFormation(reset, saved);
  } catch (error) {
    console.error(error);
    menu();
    modal(
      saved
        ? tr("戦闘を復元できませんでした")
        : tr("部隊編成を開けませんでした"),
      tr("ステージを選択して、もう一度お試しください。"),
    );
  } finally {
    loading.hidden = true;
    main.removeAttribute("aria-busy");
    main.inert = false;
  }
}
function endingProgress() {
  return index === 14 || index === 19
    ? `<p>${tr("第11〜14戦の副任務")}　${completed(index === 14 ? "A" : "B", prefs)} ${tr("/ 4。3戦以上と今回の副任務を達成すると停戦条件が変わります。")}</p>`
    : "";
}
// Keep terrain, projected arrows and labels in the same scrolling coordinate system.
// Return the shared canvases before changing screens or replacing main's contents.
function mountBriefMap(inReport: boolean) {
  document.body.classList.toggle("mapBrief", inReport);
  const scene = $("#scene"),
    hud = $("#overlay");
  if (inReport) $("#briefTerrain").append(scene, hud);
  else if (hud.parentElement !== document.body) main.before(scene, hud);
}

function mapOrders() {
  const op = operations[index];
  const { title, victory, defeat, rules, secondary } = game.mission.brief;
  const points = (text: string) =>
    text
      .split(/(?<=。)|(?<=\.) +/)
      .map((line) => `<li>${line}</li>`)
      .join("");
  return `<div class="mapOrders">
    <div class="orderHeading"><h2>${icon("target")}${title}</h2>
      <span>${icon("clock-3")}${tr("制限時間")} ${time(stage.time)}</span></div>
    <p class="orderLead">${op.order}</p>
    <dl class="mapConditions">
      <dt>${tr("勝利条件")}</dt><dd>${victory}</dd>
      <dt>${tr("敗北条件")}</dt><dd>${defeat}</dd>
    </dl>
    <details open><summary>${tr("敵の動きと地形")}</summary><ul>${points(op.intel)}</ul></details>
    <details><summary>${tr("任務の詳しいルール")}</summary><ul>${points(rules)}</ul></details>
    <details class="optionalOrders"><summary>${tr("副任務と評価条件")}</summary>
      <p>${secondary}</p>${endingProgress()}
      <p class="grading">${grading()}</p></details>
    <details><summary>${tr("ここまでの戦況")}</summary><p>${op.situation}</p>
      ${index > 0 && unlocked(index) ? `<button data-do="passage">${icon("book-open")}${tr("前の戦いからの経緯を読む")}</button>` : ""}
    </details>
    <div class="briefLinks">
      <button data-do="replay">${icon("radio")}${tr("無線を読む")}</button>
      <button data-do="atlas">${icon("map")}${tr("全域図を開く")}</button>
    </div>
  </div>`;
}
function missionSummary(overview = false) {
  const op = operations[index];
  const { victory, defeat, secondary } = briefing(stage.mission, stage.map);
  return `<div class="missionSummary">
    <div class="ordersText">
      <h3>${tr("戦況")}</h3><p>${op.situation}</p>
      <h3>${tr("今回の任務")}</h3><p>${op.order}</p>
    </div>
    <div class="conditions">
      <h3>${tr("勝利条件")} <span>${tr("制限時間")} ${time(stage.time)}</span></h3><p>${victory}</p>
      <h3>${tr("敗北条件")}</h3><p>${defeat}</p>
 ${overview && index >= 10 ? `<h3>${tr("副任務")}</h3><p>${secondary}</p>` : ""}
 ${endingProgress()}
    </div>
  </div>`;
}
async function buildFormation(reset: boolean, saved?: RestoredBattle) {
  if (!view) {
    try {
      view = new View();
    } catch {
      if (saved) menu();
      modal(
        tr("WebGL 2 が必要です"),
        tr("ブラウザのハードウェアアクセラレーションを有効にしてください。"),
      );
      return;
    }
    input = new Controls(view, active, refresh, onBriefMap);
    // Dynamic browser chrome can change the playfield without a window resize.
    new ResizeObserver(() => {
      const hud = view.hud;
      if (hud.clientWidth !== hud.width || hud.clientHeight !== hud.height)
        resize();
    }).observe(view.hud);
  }
  if (saved) {
    ({ game, list, planned } = saved);
    view.load(game);
    enterBattle(saved);
    return;
  }
  if (reset) {
    list = stage.preset.slice();
    planned = [];
  }
  briefingTab = 0;
  briefPose = view.briefFrame = undefined;
  input.stop();
  const op = operations[index];
  game = new Game(stage, list, planned);
  deployment = new DeploymentPanel(game);
  view.deploying = false;
  view.forecast = forecast(game.world, op);
  view.preview = true;
  view.load(game);
  $("#loadingStep").textContent = tr("戦場を描画しています");
  await afterPaint();
  setMusic("menu");
  screen = document.body.className = "prep";
  const forecastKey = tr("◆ 敵の予想位置　➜ 予想進路");
  const chapter = tr("第{number}戦", {
    number: index < 10 ? index + 1 : stageCode(index),
  });
  main.innerHTML = `<header><button data-do="menu" aria-label="${tr("ステージ選択")}">${icon("arrow-left")}<span>${tr("ステージ選択")}</span></button>
 <div class="briefCamera" role="group" aria-label="${tr("作戦地図の操作")}">
   <button data-do="briefZoomIn" aria-label="${tr("地図を拡大")}" title="${tr("拡大（ホイール）")}">${icon("plus")}</button>
   <button data-do="briefZoomOut" aria-label="${tr("地図を縮小")}" title="${tr("縮小（ホイール）")}">${icon("minus")}</button>
   <button data-do="briefLeft" aria-label="${tr("地図を左に回転")}" title="${tr("左回転（右ドラッグ）")}">${icon("rotate-ccw")}</button>
   <button data-do="briefRight" aria-label="${tr("地図を右に回転")}" title="${tr("右回転（右ドラッグ）")}">${icon("rotate-cw")}</button>
   <button data-do="briefFit" aria-label="${tr("地図を全景に戻す")}" title="${tr("北を上にして全景に戻す")}">${icon("maximize")}<span>${tr("全景")}</span></button>
 </div>${options}
  <nav class="storyNav"><button data-do="atlas">${icon("map")}${tr("全域図")}</button><button data-do="brief" data-i="0">${tr("作戦地図へ")}${icon("chevron-right")}</button></nav></header>
 <section class="setup">
 <div class="transmission" data-story>
   <div class="episode"><div class="chapter"><i></i>${chapter}　／　${op.location}</div>
   <h1>${tr(stage.name)}</h1>
   <div class="dateline">${op.day}<span></span><b id="shotName"></b></div></div>
   <div id="message" aria-live="polite" aria-atomic="true"></div>
 </div>
 <div class="operationTitle"><small>${chapter}　/　${tr(stage.name)}</small><h2>${op.location}　${op.title}</h2></div>
 <div class="briefSteps">${[tr("作戦地図"), tr("部隊編成"), tr("初期配置")].map((title, i) => `<button data-do="brief" data-i="${i}" aria-pressed="${i === 0}">${title}</button>`).join("")}</div>
 <div class="rows">
 <div id="situation">
   <div id="briefTerrain" role="group" aria-label="${tr("作戦地図")}"></div>
   <div class="mapLegend"><span>${forecastKey}</span>${game.mission.rescue ? `<span class="roadKey">${tr("━ 街道")}</span><span class="pathKey">${tr("┄ 小道")}</span>` : ""}</div>
   ${mapOrders()}
 </div>
 <div id="formation">
 <div class="summary" aria-live="polite"><span>${tr("固定")} <b>${cost(stage.preset)}</b></span><span>${tr("使用")} <b id="cost"></b> / ${stage.budget}</span><span class="remainder">${tr("残り")} <b id="remaining"></b></span></div>
 <div class="unitHead">${tr("固定数は変更不可")}<span>${tr("単価　　配備数")}</span></div>${stage.available
   .map((i) => {
     const u = units[i];
     return `<article><button class="inspect" data-do="inspect" data-i="${i}"><div>${insignia(u.mode)} ${u.name}<em><span class="fixedCount">${count(stage.preset, i) ? tr("固定 × ") + count(stage.preset, i) : tr("追加枠")}</span>　<span id="extra${i}"></span></em></div></button><b>${u.cost}</b><button data-do="minus" data-i="${i}" aria-label="${u.name}${tr("を減らす")}">${icon("minus")}</button><strong id="n${i}"></strong><button data-do="plus" data-i="${i}" aria-label="${u.name}${tr("を追加")}">${icon("plus")}</button></article>`;
   })
   .join("")}
   <div class="trialTip">${stage.tip}</div><div class="terrain-key"><b>${tr("地上部隊の進路")}</b>
   <div><i></i>${tr("崖　地上部隊は通行不可")}</div>
   <div><i></i>${tr("林の縁　車両55％・徒歩90％")}</div>
   <div><i></i>${tr("未舗装路　速度110％")}</div><div><i></i>${game.mission.polder ? tr("黄緑の破線は歩兵専用の木道") : game.mission.crossroads ? tr("生垣は歩兵のみ。黄緑の破線は畑の小道") : tr("密林は徒歩のみ。黄緑の破線は歩兵道")}</div></div></div>
 </div>
 <div id="deploymentAreas" hidden></div>
 <div id="placements" hidden></div>
 <div class="briefActions">
   <div class="storyControls">
     <button data-do="previousLine" aria-label="${tr("前の通信")}">${icon("arrow-left")}</button>
     <div id="lineNumber"></div>
   </div>
   <button data-do="jumpBrief" aria-controls="situation">${tr("任務を見る ↓")}</button>
   <button data-do="advance">${tr("編成へ")}${icon("arrow-right")}</button><button class="primary" data-do="start">${tr("戦闘開始")}${icon("play")}</button>
   <button class="nextLine" data-do="nextLine"><span>${tr("次へ")}</span>${icon("chevron-right")}</button>
 </div></section>
 <div id="deployGrid" hidden></div><div id="deployDock" hidden></div>
 <div class="mapname">${game.mission.rescue ? `<span class="roadKey">${tr("━ 街道")}</span>　<span class="pathKey">${tr("┄ 小道")}</span>` : `<span>${game.mission.title}　/　${time(stage.time)}</span>`}　<b>${forecastKey}</b></div>`;
  const rows = $(".rows"),
    jump = $("[data-do=jumpBrief]");
  rows.onscroll = () => {
    if (briefingTab !== 0) return;
    const label = rows.scrollTop > 48 ? tr("地図に戻る ↑") : tr("任務を見る ↓");
    if (jump.textContent !== label) jump.textContent = label;
  };
  counts();
  if (reset) showLine(-1);
  else switchBrief(0);
  paint();
}
let shotIndex = 0,
  shotBegan = 0,
  shotFrame = 0;
const stills = window.matchMedia("(prefers-reduced-motion: reduce)");
function showLine(n: number) {
  const story = operations[index].story;
  if (n >= story.length) {
    switchBrief(0);
    return;
  }
  if (n < -1) return;
  const overview = n === -1;
  mountBriefMap(false);
  briefingTab = -1;
  input.stop();
  $(".briefCamera").hidden = true;
  document.body.classList.add("inStory");
  document.body.classList.toggle("overview", overview);
  shotIndex = n;
  view.deploying = false;
  $(".rows").hidden = true;
  $("#placements").hidden = true;
  $("#deploymentAreas").hidden = true;
  $(".mapname").hidden = true;
  $("#deployGrid").hidden = $("#deployDock").hidden = true;
  const shot = story[Math.max(0, n)];
  $("#shotName").textContent = overview ? game.mission.title : shot.place;
  $("#message").innerHTML = overview
    ? missionSummary(true)
    : `<div class="speaker"><span class="signal" aria-hidden="true">${[5, 13, 19, 10, 16, 7, 11, 5].map((h, i) => `<i style="height:${h}px;animation-delay:-${i * 0.137}s"></i>`).join("")}</span><span>${shot.speaker}</span><span class="recipient"><i aria-hidden="true">→</i>${tr("{recipient}へ", { recipient: shot.recipient })}</span></div><div class="dialogue">${shot.lines.map((line) => `<span>${line}</span>`).join("")}</div>`;
  $("#lineNumber").innerHTML = overview
    ? tr("作戦概要")
    : `<b>${pad(n + 1)}</b> ${story.map((_, k) => `<i class="${k <= n ? "heard" : ""}"></i>`).join("")} ${pad(story.length)}`;
  const previous = $("[data-do=previousLine]");
  previous.hidden = overview;
  previous.setAttribute(
    "aria-label",
    n === 0 ? tr("作戦概要に戻る") : tr("前の通信"),
  );
  $(".nextLine span").textContent = overview
    ? tr("無線を読む")
    : n === story.length - 1
      ? tr("作戦地図へ")
      : tr("次へ");
  shotBegan = performance.now();
  resize();
  shotBegan = performance.now();
}
function storyFrame(now: number, force = false) {
  const t = stills.matches
    ? 1
    : Math.min(1, Math.max(0, (now - shotBegan) / 7600));
  if (!force && (shotFrame === Infinity || now - shotFrame < 1000 / 24)) return;
  view.storyFrame(operations[index].story[Math.max(0, shotIndex)], t);
  shotFrame = t === 1 ? Infinity : now;
}
function highlightTab(tab: number) {
  briefingTab = tab;
  document
    .querySelectorAll<HTMLElement>(".briefSteps button")
    .forEach((el, i) => el.setAttribute("aria-pressed", String(i === tab)));
  $("[data-do=advance]").textContent = [
    tr("編成へ →"),
    tr("配置へ →"),
    tr("作戦地図へ"),
  ][tab];
}
function switchBrief(tab: number) {
  input.stop();
  $(".briefCamera").hidden = tab === 2;
  document.body.classList.remove("inStory", "overview");
  highlightTab(tab);
  mountBriefMap(tab === 0);
  $("#situation").hidden = tab !== 0;
  $("#formation").hidden = tab !== 1;
  view.deploying = tab === 2;
  $(".rows").hidden = view.deploying;
  for (const id of [
    "placements",
    "deploymentAreas",
    "deployGrid",
    "deployDock",
  ])
    $("#" + id).hidden = !view.deploying;
  $(".mapname").hidden = view.deploying;
  if (!view.deploying) {
    const rows = $(".rows");
    rows.scrollTop = 0;
    $("[data-do=jumpBrief]").textContent = tr("任務を見る ↓");
  }
  resize();
}
function changeRoster(type: number, add: boolean) {
  const next = list.slice();
  const cells: (number | undefined)[] = game
    .team(0)
    .map((u) => game.world.cell(u));
  if (add) {
    cells.splice(next.length, 0, undefined);
    next.push(type);
  } else {
    const i = next.lastIndexOf(type);
    if (i < stage.preset.length) return;
    next.splice(i, 1);
    cells.splice(i, 1);
  }
  if (!validRoster(stage, next)) return;
  try {
    game = new Game(stage, next, cells);
  } catch {
    modal(
      tr("空き地点がありません"),
      tr("初期配置で部隊の位置を調整してください。"),
    );
    return;
  }
  list = next;
  deployment = new DeploymentPanel(game);
  view.place(game);
  counts();
  resize();
}

function counts() {
  $("#cost").textContent = String(cost(list));
  $("#remaining").textContent = String(stage.budget - cost(list));
  for (const i of stage.available) {
    const n = list.filter((a) => a === i).length;
    const base = count(stage.preset, i);
    $("#extra" + i).textContent = n > base ? tr("追加 ＋") + (n - base) : "";
    $("#n" + i).textContent = String(n);
    $<HTMLButtonElement>('[data-do=minus][data-i="' + i + '"]').disabled =
      n <= base;
    $<HTMLButtonElement>('[data-do=plus][data-i="' + i + '"]').disabled =
      cost(list) + units[i].cost > stage.budget;
  }
  $<HTMLButtonElement>("[data-do=start]").disabled = !validRoster(stage, list);
}
function overviewFields() {
  const aspect = view.hud.width / view.hud.height;
  if (game.mission.finale || game.mission.north || game.mission.polder) {
    // Open on the active front. Fit remains available for the entire theatre.
    const points = [...game.team(0), ...game.mission.zones];
    const xs = points.map((p) => p.x),
      zs = points.map((p) => p.z);
    const x1 = Math.min(...xs),
      x2 = Math.max(...xs),
      z1 = Math.min(...zs),
      z2 = Math.max(...zs);
    // The western summit lies directly under the orders panel in landscape.
    const offset = stage.mission === "peaks" && aspect >= 1.2 ? 0.06 : 0;
    view.span = Math.max(
      (x2 - x1 + 130) / (aspect >= 1.2 ? 0.64 - offset : 0.85),
      (aspect * ((z2 - z1) * Math.sin(view.pitch) + 145)) / 0.72,
    );
    view.focus({ x: (x1 + x2) / 2 - view.span * offset, z: (z1 + z2) / 2 });
    return;
  }
  if (game.mission.estuary) {
    view.span = Math.max(620, aspect * (view.hud.height < 520 ? 880 : 710));
    view.focus(center(39 * 64 + (aspect < 1 ? 39 : 32)));
    return;
  }
  if (game.mission.broadcast) {
    view.span =
      aspect < 1
        ? 695
        : Math.max(920, aspect * (view.hud.height < 520 ? 920 : 700));
    view.focus(
      center(
        aspect < 1
          ? 33 * 64 + 30
          : view.hud.height < 520
            ? 43 * 64 + 23
            : 37 * 64 + 25,
      ),
    );
    return;
  }
  // Keep the western flag clear of the orders panel, and the starting
  // formation above the bottom bar when the phone is held sideways.
  if (view.hud.height < 520) {
    view.span = Math.max(820, aspect * 510);
    view.focus(center(46 * 64 + 24));
  } else if (aspect > 1.2) {
    view.span = Math.max(1024, aspect * 650);
    view.focus(center(36 * 64 + 27));
  } else {
    view.span = 900;
    view.focus(center(37 * 64 + 32));
  }
}
// A tablet browser can move its visible area independently of layout,
// including while the battle is paused. The HUD observer resizes the buffers.
function syncBattleViewport() {
  const viewport = window.visualViewport;
  if (
    screen !== "battle" ||
    !viewport ||
    viewport.scale !== 1 ||
    viewport.height <= 0
  )
    return;
  const style = document.body.style;
  style.setProperty("--battle-top", Math.max(0, viewport.offsetTop) + "px");
  style.setProperty("--battle-height", viewport.height + "px");
}
function resize() {
  if (screen === "menu") return bindStageScroll();
  if (screen !== "prep" && screen !== "battle") return;
  syncBattleViewport();
  $("#forecast")?.remove();
  if (view.briefFrame) {
    const { cx, cy, fit } = view.briefFrame;
    briefPose = {
      ...view.ground(cx, cy),
      angle: view.angle,
      zoom: fit / view.span,
    };
    view.briefFrame = undefined;
  }
  view.resizeViewport();
  if (screen === "prep") {
    if (briefingTab === -1) {
      storyFrame(performance.now(), true);
      return;
    }
    const embedded = briefingTab === 0;
    const r = $(".setup").getBoundingClientRect();
    const W = view.hud.width,
      H = view.hud.height,
      portrait = r.width > W * 0.75;
    const top = embedded ? 0 : $("header").getBoundingClientRect().bottom;
    const left = embedded || portrait ? 0 : r.right;
    const w = W - left,
      h = embedded
        ? H
        : Math.max(
            80,
            (portrait ? r.top : H) -
              top -
              (view.deploying || portrait ? 0 : 42),
          );
    if (view.deploying) {
      deployment.draw(view, left, top, w, h);
      return;
    }
    const fit =
        W /
        Math.min(w / (game.world.width * 1.06), h / (game.world.depth * 0.847)),
      cx = left + w / 2,
      cy = top + h / 2;
    const pose = briefPose;
    view.briefFrame = { cx, cy, fit };
    view.angle = pose?.angle ?? 0;
    view.span = fit / (pose?.zoom ?? 1);
    const height = game.mission.rescue ? 75 : 15;
    // Align the same world point with the visible map after a tab or size change.
    const anchor = view.ground(cx, cy);
    view.x += (pose?.x ?? game.world.width / 2) - anchor.x;
    view.z +=
      (pose?.z ?? game.world.depth / 2 - height / Math.tan(view.pitch)) -
      anchor.z;
    view.update();
    view.draw();
  } else if (screen === "battle") {
    if (
      (game.mission.crossroads ||
        game.mission.evacuation ||
        game.mission.broadcast ||
        game.mission.finale ||
        game.mission.north ||
        game.mission.polder ||
        game.mission.estuary) &&
      game.elapsed < 3 &&
      !game.paused
    )
      overviewFields();
    else if (game.mission.rescue?.choosing) view.showReturnRoutes();
    else view.update();
  }
}
window.addEventListener("resize", resize);
window.visualViewport?.addEventListener("resize", syncBattleViewport);
window.visualViewport?.addEventListener("scroll", syncBattleViewport);
window.addEventListener("pageshow", syncBattleViewport);
function start() {
  try {
    planned = game.team(0).map((u) => game.world.cell(u));
    game = new Game(stage, list, planned);
  } catch (e) {
    modal(tr("出撃できません"), String(e));
    return;
  }
  view.place(game);
  enterBattle();
}
function initialCamera() {
  view.selected.clear();
  view.angle = 0;
  view.range = "attack";
  const allies = game.team(0);
  const xs = allies.map((u) => u.x);
  const zs = allies.map((u) => u.z);
  const left = Math.min(...xs),
    right = Math.max(...xs);
  view.span = Math.max(
    (right - left + 60) * 1.58,
    (view.hud.width / view.hud.height) * 245,
    350,
  );
  view.focus({
    x: (left + right) / 2 + view.span * 0.048,
    z: (Math.min(...zs) + Math.max(...zs)) / 2 - 40,
  });
  if (game.mission.rescue) {
    const { home, junction } = game.mission.rescue;
    view.span = Math.max(405, (view.hud.width / view.hud.height) * 313);
    view.focus({ x: home.x + 32, z: (home.z + junction.z) / 2 });
  }
  if (
    game.mission.crossroads ||
    game.mission.evacuation ||
    game.mission.broadcast ||
    game.mission.estuary ||
    game.mission.finale ||
    game.mission.north ||
    game.mission.polder
  ) {
    overviewFields();
  }
  if (game.mission.railway) {
    view.span = Math.max(640, (view.hud.width / view.hud.height) * 610);
    view.focus(center(41 * 64 + 36));
  }
}
function enterBattle(saved?: RestoredBattle) {
  mountBriefMap(false);
  $("#forecast")?.remove();
  screen = document.body.className = "battle";
  setMusic(index, game.paused);
  syncBattleViewport();
  input.reset();
  view.briefFrame = undefined;
  view.preview = false;
  view.deploying = false;
  view.resizeViewport();
  if (saved) {
    const { x, z, span, angle, range, elevation } = saved.view;
    Object.assign(view, { x, z, span, angle, range, selected: saved.selected });
    if (view.elevation !== elevation) view.toggleElevation();
    input.groups = saved.groups;
    view.update();
  } else initialCamera();
  register = false;
  notice = undefined;
  until = 0;
  game.event = (msg, p, effect) => {
    const [x, y] = view.project(p),
      pan = (x / view.hud.width) * 2 - 1;
    if (msg === "着弾" || msg === "発射") {
      const distanceGain =
        1 / (1 + pan ** 2 + (y / view.hud.height - 0.5) ** 2);
      if (msg === "着弾") playWeapon("impact", pan, distanceGain);
      else if (effect) playWeapon(effect, pan, distanceGain);
      return;
    }
    if (msg === "撃破" || msg === "撃破されました")
      sound(62, 0.63, pan, 0.28 / (1 + pan ** 2));
    if (
      msg === "撃破" ||
      (msg === "発見" && game.mission.rescue && !game.mission.rescue.contacted)
    )
      return;
    const label =
      msg === "発見"
        ? tr("敵機を発見")
        : msg === "被弾"
          ? tr("味方が被弾")
          : msg === "撃破されました"
            ? tr("味方機を喪失")
            : tr(msg);
    if (
      !notice ||
      performance.now() > until ||
      $("#notice").textContent !== label
    )
      sound(950);
    notice = msg === "発見" ? p : { x: p.x, z: p.z };
    until = performance.now() + 2600;
    $("#notice").textContent = label;
    $("#notice").hidden = false;
  };
  main.innerHTML = `<div class="top"><button data-do="roster" aria-label="${tr("機体一覧")}">${icon("list")}</button><span class="battle-name">${tr(stage.name)}</span><b id="timer"></b>
 <div id="score" role="group" aria-label="${tr("残存戦力")}" title="${tr("残存戦力（未発見の敵を含む）")}">
 <span>${tr("自軍")} <strong id="ally-score"></strong></span><span>${tr("敵軍")} <strong id="enemy-score"></strong></span>
 </div></div>
 <div id="objectives">
   <button data-do="briefing" aria-haspopup="dialog" aria-label="${tr("勝利条件")}" aria-describedby="missionStatus" title="${tr("勝利条件と任務の進捗を確認")}">
     <span class="goalLabel">${icon("flag")}${tr("勝利条件")}</span><span id="missionStatus"></span>
   </button>
   ${game.mission.zones.map((z, i) => `<button data-do="objective" data-i="${i}" title="${z.label}${tr("に視点移動")}">${z.label}</button>`).join("")}${game.mission.transport ? `<button data-do="transport">${tr("輸送車")}</button>` : ""}
 </div>
 ${
   game.mission.rescue
     ? `<div id="radioGuide">
 <p aria-live="polite"></p><div id="routeKey" hidden><span class="roadKey">${tr("━ 街道　車で遠回り")}</span><span class="pathKey">${tr("┄ 小道　徒歩で直行")}</span></div><div><button data-do="squads">${tr("歩兵を選択")}</button><button data-do="task"></button><button data-do="trail">${tr("小道・単独")}</button></div></div>`
     : game.mission.finale
       ? `<div id="radioGuide" class="railGuide wheatGuide polderGuide northGuide">
 <p aria-live="polite"></p>${game.stage.deployment ? `<div>${game.areaNames.map((label, i) => `<button data-do="division" data-i="${i}">${label}</button>`).join("")}</div>` : ""}<div id="convoyOrders"></div><div>${game.mission.zones.map((z, i) => `<button data-do="siteOrder" data-i="${i}">${z.label}${tr("へ")}</button>`).join("")}</div></div>`
       : game.mission.north
         ? `<div id="radioGuide" class="railGuide wheatGuide polderGuide northGuide">
        <p aria-live="polite"></p>
        <div>${game.mission.north.names.map((label, i) => `<button data-do="division" data-i="${i}">${label}</button>`).join("")}</div>
        <div>${game.mission.north.targets.map(([label], i) => `<button data-do="northOrder" data-i="${i}">${label}${tr("へ")}</button>`).join("")}</div></div>`
         : game.mission.polder
           ? `<div id="radioGuide" class="railGuide wheatGuide polderGuide">
       <div id="income"></div><p aria-live="polite"></p>
       <div><button data-do="bank" data-i="0">${tr("西隊")}</button><button data-do="bank" data-i="1">${tr("東隊")}</button><button data-do="bank" data-i="2" title="${tr("東隊の歩兵だけを選択")}">${tr("東の歩兵")}</button></div>
       <div>${game.mission.zones.map((z, i) => `<button data-do="siteOrder" data-i="${i}">${z.label}${tr("へ")}</button>`).join("")}</div></div>`
           : game.mission.estuary
             ? `<div id="radioGuide" class="railGuide wheatGuide estuaryGuide">
       <p aria-live="polite"></p>
       <div><button data-do="guards">${tr("陸の護衛")}</button><button data-do="ridge">${tr("高台へ")}</button><button data-do="siteOrder" data-i="0">${tr("橋へ")}</button><button data-do="channel">${tr("艇を橋へ")}</button></div>
       <div><button data-do="sendTruck" data-i="0">${tr("車・川沿い")}</button><button data-do="sendTruck" data-i="1">${tr("車・丘回り")}</button><button data-do="stopTruck">${tr("車を止める")}</button></div></div>`
             : game.mission.broadcast
               ? `<div id="radioGuide" class="railGuide broadcastGuide">
       <div id="airtime"><i></i></div><p aria-live="polite"></p>
       <div><button data-do="squad" data-i="0" title="${tr("歩兵、偵察車、装甲車と偵察ドローンを選択")}">${tr("先発隊")}</button><button data-do="squad" data-i="1" title="${tr("先発隊以外の全機を選択")}">${tr("守備隊")}</button>
       ${game.mission.zones.map((z, i) => `<button data-do="siteOrder" data-i="${i}">${z.label}${tr("へ")}</button>`).join("")}</div></div>`
               : game.mission.evacuation
                 ? `<div id="radioGuide" class="railGuide wheatGuide evacGuide">
       <p aria-live="polite"></p>
       <div><button data-do="wing" data-i="0">${tr("西隊")}</button><button data-do="wing" data-i="1">${tr("東隊")}</button>
       ${game.mission.zones.map((z, i) => `<button data-do="siteOrder" data-i="${i}">${i === 2 ? tr("橋") : z.label}${tr("へ")}</button>`).join("")}</div>
       <div class="convoy">${game.mission.evacuation.cars.map((_, i) => `<button data-do="locateVan" data-i="${i}"></button><button data-do="holdVan" data-i="${i}"></button>${i === 0 ? `<button data-do="parkVan" title="${tr("救護車Aを西の待避所で待たせる")}">${tr("待避")}</button>` : ""}`).join("")}</div></div>`
                 : game.mission.crossroads
                   ? `<div id="radioGuide" class="railGuide wheatGuide">
 <div id="income"></div><p aria-live="polite"></p>
 <div><button data-do="detach" title="${tr("歩兵1班と偵察車1台を選択")}">${tr("歩兵＋偵察車")}</button>${game.mission.zones.map((z, i) => `<button data-do="siteOrder" data-i="${i}">${z.label}${tr("へ")}</button>`).join("")}</div>
 </div>`
                   : game.mission.railway
                     ? `<div id="radioGuide" class="railGuide">
 <p aria-live="polite"></p>
 <div><button data-do="railOrder" data-i="0">${tr("線路の分岐へ")}</button><button data-do="railOrder" data-i="1">${tr("信号所へ")}</button><button data-do="train">${tr("列車")}</button></div>
 </div>`
                     : ""
 }
 <div id="planning" hidden><strong>${tr("一時停止中")}</strong><span>${tr("指示は再開後に実行")}</span><button data-do="inspect" aria-label="${tr("機体図鑑")}">${tr("図鑑")}</button>${options}<button data-do="menu">${tr("撤退")}</button></div>
 <output id="perf"></output><button hidden id="notice" data-do="notice"></button><div id="roster"></div>
 <div id="probe" hidden><span></span></div>
 <div class="mini"><div id="reliefKey" hidden>${tr("低")} <i></i> ${tr("高")}<small>${tr("等高線 10m 間隔")}</small></div><div id="metreRule" title="${tr("地図の横方向の距離")}"></div><canvas width="192" height="192" id="map"></canvas><div class="mapControls"><button data-do="elevation" aria-pressed="false">${icon("mountain")}${tr("標高")}</button><button data-do="map" aria-label="${tr("マップ")}">${icon("map")}</button></div></div>
 <div class="timeControls">
 <button id="pauseToggle" data-do="pause" aria-label="${tr("一時停止")}">${icon("pause")}${tr("一時停止")}</button>
 <button id="fastToggle" data-do="fast" aria-pressed="false">${icon("fast-forward")}<span>${tr("4倍速")}</span></button>
 </div>
 <div class="commands">
 <div class="orderPanel" role="group" aria-label="${tr("部隊操作")}">
 <div id="chosen"></div>
 <div class="tools">
 <button data-do="all">${icon("users")}${tr("全選択")}</button><button data-do="box">${icon("scan")}${tr("範囲")}</button><button data-do="clear">${icon("x")}${tr("解除")}</button>
 <button data-do="stop">${icon("square")}${tr("停止")}</button>
 <button data-do="range"></button>
 </div></div>
 <div class="groupPanel" role="group" aria-label="${tr("グループ")}">
 <div class="groupLabel">${icon("layers")}${tr("グループ")}</div>
 <div class="groupKeys">
 <button data-do="register">${tr("登録")}</button>${[1, 2, 3].map((i) => `<button data-do="group" data-i="${i - 1}" aria-label="${tr("グループ")}${i}">${i}</button>`).join("")}
 </div></div></div>`;
  const map = $<HTMLCanvasElement>("#map");
  map.style.aspectRatio = game.world.width + "/" + game.world.depth;
  input.bindMinimap(map, view, active);
  bindBattleShortcuts(main);
  if (saved) {
    map.hidden = saved.view.mapHidden;
    $("[data-do=elevation]").setAttribute(
      "aria-pressed",
      String(view.elevation),
    );
    setPaused(true);
    $("#planning strong").textContent = tr("戦闘を復元");
    $("#planning > span").textContent = tr(
      "一時停止中です。再開前に指示を出せます",
    );
  } else {
    paint();
    refresh();
    saveBattle();
  }
  sample = last = performance.now();
  frames = 0;
  acc = 0;
}
function hitLabel(unit: Unit, id: number, enemy: Unit) {
  const estimate = shotAccuracy(unit, id, enemy);
  if (!estimate) return "";
  const { chance, shooterPenalty, targetPenalty, bonus } = estimate;
  const losses = [
    estimate.elevation
      ? tr("高低差") +
        (estimate.elevation > 0 ? "＋" : "−") +
        Math.abs(estimate.elevation)
      : "",
    bonus ? tr("観測＋") + bonus : "",
    shooterPenalty ? tr("自機−") + shooterPenalty : "",
    targetPenalty ? tr("敵−") + targetPenalty : "",
  ].filter(Boolean);
  return (
    tr("命中率{chance}%", { chance }) +
    (losses.length ? "［" + losses.join(" ") + "］" : "")
  );
}
function remainingTime() {
  return time(Math.ceil(Math.max(0, game.stage.time - game.elapsed)));
}
function refresh() {
  if (screen !== "battle") return;
  const team = game.team(0);
  for (const u of view.selected) if (!u.hp) view.selected.delete(u);
  const chosen = [...view.selected];
  const label = (u: Unit) =>
    (game.mission.rescue?.carrier === u ? tr("記録班") : u.d.name) +
    " " +
    (u.id + 1) +
    (u.mounted ? tr("（乗車中）") : "");
  const unit = chosen[0];
  const names = chosen
    .map(
      (u) =>
        label(u) + (u.target?.seen ? tr(" → 優先 ") + u.target.d.name : ""),
    )
    .join(tr(" ・ "));
  let description = chosen.length
    ? chosen.length + tr("機選択中　") + names
    : tr("自軍の機体を選択");
  if (view.range === "attack" && chosen.length > 1) {
    const range = Math.max(...chosen.map(maxRange));
    description =
      chosen.length +
      tr("機選択中　") +
      (range ? tr("基準最大射程 ") + range + "m" : tr("攻撃不可")) +
      "　" +
      names;
  } else if (
    chosen.length === 1 &&
    ["strike", "air", "ew"].includes(unit.d.mode)
  ) {
    const status =
      unit.d.mode === "ew"
        ? tr("自動妨害 {jamRadius}m", { jamRadius })
        : unit.d.mode === "air"
          ? tr("自動観測")
          : unit.target?.seen
            ? tr("突入 → ") + unit.target.d.name
            : tr("敵を指定して突入（1回）");
    description = [
      label(unit),
      status,
      (unit.jammed ? tr("妨害中・") : "") + tr("索敵 ") + sightOf(unit) + "m",
    ].join("　");
  } else if (
    chosen.length === 1 &&
    view.range === "attack" &&
    priorityMode(unit)
  ) {
    const enemy = unit.target!;
    const id = unit.d.guns.find((id) => weapons[id].targets[enemy.d.mode]);
    const profile =
      id === undefined ? undefined : weapons[id].targets[enemy.d.mode];
    const blocked = id === undefined ? "" : game.blockedBy(unit, enemy, id);
    const status =
      blocked ||
      (unit.d.mode === "deploy" && id !== undefined
        ? game.artilleryStatus(unit)
        : "");
    const distance = dist(unit, enemy);
    const estimate =
      id === undefined || blocked ? "" : hitLabel(unit, id, enemy);
    description = [
      tr("優先 ") + enemy.d.name,
      estimate
        ? tr("{distance}m・{estimate}", {
            distance: Math.round(distance),
            estimate,
          })
        : "",
      status,
      id === undefined || !profile
        ? tr("攻撃不可")
        : weapons[id].name +
          " " +
          Math.round(reachAt(unit, profile.range, enemy.y, enemy.d.mode)) +
          tr("m　威力") +
          profile.power +
          tr("（ダメージ") +
          damage(profile.power, enemy.d.armor) +
          "）",
      label(unit),
    ]
      .filter(Boolean)
      .join("　");
  } else if (chosen.length === 1 && unit.d.mode === "deploy") {
    const range =
      view.range === "sight"
        ? tr("基準索敵 ") + unit.d.sight + "m"
        : view.range === "attack"
          ? tr("射程 ") + maxRange(unit) + "m"
          : "";
    const target = game.acquire(unit, unit.d.guns[0]);
    const estimate =
      target && view.range === "attack"
        ? hitLabel(unit, unit.d.guns[0], target)
        : undefined;
    description = [
      label(unit),
      game.artilleryStatus(unit),
      estimate,
      range,
      unit.target?.seen ? tr("→ 優先 ") + unit.target.d.name : "",
    ]
      .filter(Boolean)
      .join("　");
  } else if (unit && chosen.length === 1 && view.range !== "off") {
    const info =
      view.range === "sight"
        ? tr("基準索敵 ") + unit.d.sight + "m"
        : !unit.d.guns.length
          ? tr("非武装")
          : unit.d.guns
              .map((id, i) => {
                const gun = weapons[id];
                const target = game.acquire(unit, id);
                const matchup = target && gun.targets[target.d.mode];
                const name = (i ? "┄ " : "━ ") + gun.name;
                return target && matchup
                  ? name +
                      " " +
                      Math.round(
                        reachAt(unit, matchup.range, target.y, target.d.mode),
                      ) +
                      "m → " +
                      target.d.name +
                      tr("（威力") +
                      matchup.power +
                      tr("・") +
                      hitLabel(unit, id, target) +
                      "）"
                  : name + tr(" 基準") + gun.range + "m";
              })
              .join("　");
    description =
      label(unit) +
      "　" +
      info +
      (unit.target?.seen ? tr(" → 優先 ") + unit.target.d.name : "");
  }
  if (chosen.length === 1 && unit.d.mode === "foot") {
    const post = game.mission.zones.find(
      (z) => z.owner === 0 && z.income === 2 && dist(unit, z) <= radius,
    );
    if (post) description = post.label + tr(" 守備 ＋2点/秒　") + description;
  }
  const march = chosen.find((u) => u.march && u.path.length)?.march;
  if (
    march &&
    team.filter((u) => u.march === march && u.path.length).length > 1
  )
    description = tr("隊形移動　") + description;
  if (
    chosen.length === 1 &&
    unit.d.mode === "foot" &&
    game.world.tiles[game.world.cell(unit)].forest === 2
  )
    description = tr("密林・徒歩　") + description;
  const solo = chosen.length === 1 && !flying(unit.d.mode);
  if (solo) {
    const t = unit.target;
    const dh = t?.seen && !flying(t.d.mode) ? Math.round(unit.y - t.y) : 0;
    description =
      tr("標高") +
      Math.round(unit.y - 4) +
      "m" +
      (dh
        ? tr(dh > 0 ? "（敵より{gap}m高い）" : "（敵より{gap}m低い）", {
            gap: Math.abs(dh),
          })
        : "") +
      "　" +
      description;
  }
  $("#chosen").textContent = description;
  $<HTMLButtonElement>("[data-do=stop]").disabled = !chosen.some(
    (u) => u.path.length || u.target,
  );
  $("#reliefKey").hidden = !view.elevation;
  $("#probe").hidden = !view.elevation;
  if (view.elevation) {
    const h = view.centreHeight();
    const dh = solo && h !== undefined ? h - Math.round(unit.y - 4) : 0;
    $("#probe span").textContent =
      h === undefined
        ? tr("範囲外")
        : tr("標高 ") +
          h +
          "m" +
          (dh ? tr("　自機比 ") + (dh > 0 ? "+" : "") + dh + "m" : "");
  }
  const metres =
    [1, 2, 5, 10, 20, 25, 50, 100, 200, 500]
      .filter(
        (n) =>
          (n * view.hud.width) / view.span <=
          Math.min(110, view.hud.width * 0.19),
      )
      .at(-1) ?? 1;
  const rule = $("#metreRule");
  rule.style.width = (metres * view.hud.width) / view.span + "px";
  rule.textContent = metres + " m";
  $("#timer").textContent = remainingTime();
  const m = game.mission;
  if (m.kind !== "classic") {
    const pts = m.points.map((n) => Math.floor(n + 1e-7));
    $("#missionStatus").innerHTML = m.finale
      ? m.finale.status
      : m.north
        ? m.north.status
        : m.broadcast
          ? tr("{status} {seconds}/{airtime}秒", {
              status: m.broadcast.live
                ? tr("放送中")
                : m.broadcast.seconds
                  ? tr("中断")
                  : tr("放送待機"),
              seconds: Math.floor(m.broadcast.seconds + 1e-8),
              airtime,
            })
          : m.evacuation
            ? tr("脱出 {count}/2", { count: m.evacuation.count })
            : m.rescue
              ? m.rescue.status
              : m.railway
                ? tr("防衛　侵入 {seconds}/20秒", {
                    seconds: Math.floor(m.railway.points.progress),
                  })
                : m.kind === "control"
                  ? `<b>${pts[0]}</b> ${tr("対")} <b style="color:#ff8973">${pts[1]}</b>　/ ${m.limit}`
                  : m.kind === "escort"
                    ? tr("輸送車 HP {hp}", { hp: Math.ceil(m.transport!.hp) })
                    : tr("防衛　侵入 {seconds}/20秒", {
                        seconds: Math.floor(m.zones[0].progress),
                      });
    m.zones.forEach((z, i) => {
      const btn = $('[data-do=objective][data-i="' + i + '"]');
      btn.style.color = z.contested
        ? "#ffc767"
        : z.owner === 0
          ? "#61fbe2"
          : z.owner === 1
            ? "#ff8973"
            : "white";
      btn.textContent =
        z.label +
        (z.contested
          ? " ⚔"
          : z === m.railway?.signal && z.owner < 0 && !z.progress
            ? tr(" 消灯")
            : (z === m.broadcast?.transmitter ||
                  z === m.north?.base ||
                  z === m.finale?.base) &&
                z.progress
              ? tr(" 侵入 ") + Math.floor(z.progress) + tr("/20秒")
              : z.progress && m.kind !== "defend" && z !== m.railway?.points
                ? " " + Math.floor((z.progress / captureSeconds) * 100) + "%"
                : z.income
                  ? " +" + z.income
                  : "");
    });
  }
  if (m.broadcast) {
    const r = m.broadcast;
    $("#airtime").classList.toggle("live", r.live);
    $("#airtime i").style.width = (100 * r.seconds) / airtime + "%";
    for (const i of [0, 1])
      $<HTMLButtonElement>(`[data-do=squad][data-i="${i}"]`).disabled =
        !r.squad(game, !!i).length;
  }
  if (m.finale) {
    for (const button of document.querySelectorAll<HTMLButtonElement>(
      "[data-do=siteOrder]",
    ))
      button.disabled = !chosen.length;
    const guide = $("#radioGuide p"),
      orders = $("#convoyOrders"),
      actions = m.finale.actions;
    if (guide.textContent !== m.finale.guidance)
      guide.textContent = m.finale.guidance;
    if (orders.textContent !== actions.join(""))
      orders.innerHTML = actions
        .map(
          (label, i) =>
            `<button data-do="convoy" data-i="${i}">${label}</button>`,
        )
        .join("");
  }
  if (m.north) {
    const msg = $("#radioGuide p");
    if (msg.textContent !== m.north.guidance)
      msg.textContent = m.north.guidance;
    $("[data-do=briefing]").classList.toggle(
      "breach",
      !!m.north.base?.progress,
    );
    for (const i of [0, 1, 2]) {
      $<HTMLButtonElement>(`[data-do=division][data-i="${i}"]`).disabled =
        !m.north.detachment(game, i).length;
      $<HTMLButtonElement>(`[data-do=northOrder][data-i="${i}"]`).disabled =
        !chosen.length;
    }
  }
  if (m.polder || m.crossroads) {
    const r = (m.polder ?? m.crossroads)!;
    const objective = m.polder
      ? tr("3拠点 {seconds}/{holdSeconds}秒", {
          seconds: Math.floor(m.polder.held + 1e-8),
          holdSeconds,
        })
      : tr("歩兵守備 {count}/2", {
          count: Math.min(2, m.crossroads!.defended(game)),
        });
    const stats = `<b>${tr("自軍 +")}${r.income(0)}${tr("/秒")}</b><b>${tr("敵軍 +")}${r.income(1)}${tr("/秒")}</b><span>${objective}</span>`;
    const income = $("#income");
    if (income.innerHTML !== stats) income.innerHTML = stats;
    if (m.crossroads)
      $<HTMLButtonElement>("[data-do=detach]").disabled =
        !m.crossroads.detachment(game).length;
    if (m.polder) {
      for (const i of [0, 1, 2])
        $<HTMLButtonElement>(`[data-do=bank][data-i="${i}"]`).disabled =
          !m.polder
            .detachment(game, i !== 0)
            .some((u) => i !== 2 || u.d.mode === "foot");
    }
  }
  if (m.evacuation) {
    const r = m.evacuation;
    const park = $<HTMLButtonElement>("[data-do=parkVan]");
    park.hidden = !r.canPark;
    r.cars.forEach((u, i) => {
      const focus = $<HTMLButtonElement>(`[data-do=locateVan][data-i="${i}"]`);
      focus.textContent =
        u.ambulance +
        " " +
        (r.delivered[i]
          ? tr("脱出")
          : u.hp
            ? Math.ceil((u.hp / u.d.hp) * 100) + "%"
            : tr("救護所"));
      focus.title = tr("救護車") + u.ambulance + tr("の位置へ");
      const stop = $<HTMLButtonElement>(`[data-do=holdVan][data-i="${i}"]`);
      stop.disabled = !u.hp;
      stop.textContent = u.waiting ? tr("発進") : tr("停止");
      stop.setAttribute("aria-label", u.d.name + tr("を") + stop.textContent);
      stop.setAttribute("aria-pressed", String(!!u.waiting));
    });
    for (const i of [0, 1])
      $<HTMLButtonElement>(`[data-do=wing][data-i="${i}"]`).disabled = !r.wing(
        game,
        i,
      ).length;
  }
  if (m.estuary) {
    $<HTMLButtonElement>("[data-do=ridge]").disabled = !chosen.some(
      (u) => u.type >= 0 && u.d.mode !== "boat",
    );
    $<HTMLButtonElement>("[data-do=channel]").disabled = !team.some(
      (u) => u.d.mode === "boat",
    );
    $<HTMLButtonElement>("[data-do=stopTruck]").disabled =
      !m.transport!.path.length;
  }
  if (
    m.polder ||
    m.railway ||
    m.crossroads ||
    m.evacuation ||
    m.broadcast ||
    m.estuary
  ) {
    const r = (m.polder ??
      m.railway ??
      m.crossroads ??
      m.evacuation ??
      m.broadcast ??
      m.estuary)!;
    const msg = $("#radioGuide p");
    const text = r.guidance(game);
    if (msg.textContent !== text) msg.textContent = text;
    $("[data-do=briefing]").classList.toggle(
      "breach",
      !!m.railway?.points.progress || !!m.broadcast?.transmitter.progress,
    );
    for (const b of document.querySelectorAll<HTMLButtonElement>(
      "[data-do=railOrder],[data-do=siteOrder]",
    ))
      b.disabled = !chosen.length;
  }
  const speed = $<HTMLButtonElement>("#fastToggle");
  speed.setAttribute("aria-pressed", String(game.fast));
  $("#fastToggle span").textContent = game.fast ? tr("等速へ") : tr("4倍速");
  speed.disabled = !game.fast && !game.canAccelerate;
  if (m.rescue) {
    const r = m.rescue;
    const msg = $("#radioGuide p");
    const guide = r.guidance(game);
    if (msg.textContent !== guide) msg.textContent = guide;
    $("[data-do=squads]").textContent = r.carrier
      ? tr("記録班を選択")
      : r.unlocked
        ? tr("歩兵1班を選択")
        : tr("歩兵を選択");
    const task = $<HTMLButtonElement>("[data-do=task]");
    task.disabled =
      !r.carrier &&
      (!chosen.length ||
        (r.unlocked && !chosen.some((u) => u.d.mode === "foot")));
    task.textContent = r.carrier
      ? tr("街道・{count}隊", { count: r.roadParty(chosen).length })
      : r.dropped
        ? tr("記録を拾う")
        : r.unlocked
          ? tr("監視所へ")
          : tr("故障車へ");
    $("#routeKey").hidden = !r.choosing;
    $("[data-do=trail]").hidden = !r.carrier;
  }
  const allied = score(team),
    enemy = score(game.team(1));
  $("#ally-score").textContent = allied.toFixed(1);
  $("#enemy-score").textContent = enemy.toFixed(1);
  $("#score").style.setProperty(
    "--share",
    (allied + enemy ? (100 * allied) / (allied + enemy) : 50) + "%",
  );
  const roster =
    `<div><button data-do="inspect">${tr("機体図鑑")}</button></div>` +
    team
      .map(
        (u) =>
          `<div><button class="${view.selected.has(u) ? "on" : ""}" data-do="unit" data-i="${u.id}">${insignia(u.type === -1 ? "cargo" : u.d.mode)}${u.id + 1}　${u.d.name}　${Math.ceil(u.hp)}</button><button data-do="type" data-i="${u.type}">${tr("同種")}</button></div>`,
      )
      .join("");
  if ($("#roster").dataset.content !== roster) {
    $("#roster").innerHTML = roster;
    $("#roster").dataset.content = roster;
  }
  const rangeButton = $("[data-do=range]");
  rangeButton.dataset.range = view.range;
  rangeButton.textContent = {
    attack: tr("攻撃圏"),
    sight: tr("索敵圏"),
    off: tr("表示OFF"),
  }[view.range];
  for (const [id, on] of [
    ["box", input.box],
    ["register", register],
  ] as const)
    $("[data-do=" + id + "]").classList.toggle("on", on);
  document.querySelectorAll("[data-do=group]").forEach((b, i) =>
    b.classList.toggle(
      "on",
      input.groups[i].some((u) => u.hp),
    ),
  );
  if (
    performance.now() > until ||
    (notice &&
      "seen" in notice &&
      (!(notice as Unit).seen || !(notice as Unit).hp))
  ) {
    $("#notice").hidden = true;
    notice = undefined;
  }
}
function modal(title: string, body: string, buttons = "") {
  // Otherwise showModal focuses the first action below the battle report
  // and scrolls the verdict out of view on short screens.
  const focus = dialog.classList.contains("debrief")
    ? ' tabindex="-1" autofocus'
    : "";
  dialog.innerHTML = `<h2${focus}>${title}</h2>${body}<div class="actions">${buttons || `<button data-do="close">${tr("閉じる")}</button>`}</div>`;
  paint();
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}
function setPaused(paused: boolean) {
  if (
    !active() ||
    (game.paused === paused && $("#planning").hidden === !paused)
  )
    return;
  game.paused = paused;
  setMusic(index, paused);
  input.stop();
  view.area = undefined;
  const button = $(paused ? '[data-do="pause"]' : '[data-do="resume"]');
  button.dataset.do = paused ? "resume" : "pause";
  button.setAttribute("aria-label", paused ? tr("再開") : tr("一時停止"));
  button.innerHTML =
    icon(paused ? "play" : "pause") + (paused ? tr("再開") : tr("一時停止"));
  $("#planning strong").textContent = tr("一時停止中");
  $("#planning > span").textContent = tr("指示は再開後に実行");
  $("#planning").hidden = !paused;
  $("#perf").hidden = paused;
  paint();
  sample = last = performance.now();
  frames = 0;
  refresh();
}
document.addEventListener("keydown", (e) => {
  if (
    screen === "prep" &&
    briefingTab === -1 &&
    !dialog.open &&
    !main.inert &&
    !e.altKey &&
    !e.ctrlKey &&
    !e.metaKey
  ) {
    if (["Space", "ArrowRight", "ArrowLeft", "Escape"].includes(e.code)) {
      e.preventDefault();
      if (e.repeat) return;
      if (e.code === "Escape") switchBrief(0);
      else showLine(shotIndex + (e.code === "ArrowLeft" ? -1 : 1));
    }
    return;
  }
  if (active()) battleShortcut(e, main);
});
// A small synchronous write can finish during pagehide, even if the browser
// suspends the tab before an asynchronous database transaction can commit.
let lastSave: string | null = null;
let saveFailed = false;
function saveWarning(message: string) {
  if (saveFailed) return;
  saveFailed = true;
  until = performance.now() + 6000;
  notice = undefined;
  $("#notice").textContent = message;
  $("#notice").hidden = false;
}
function saveBattle() {
  if (screen !== "battle" || game.result) return;
  try {
    // A suspended tab must not overwrite a battle resumed in another tab.
    if (localStorage.getItem(battleKey) !== lastSave)
      return saveWarning(
        tr("別のタブで戦闘が更新されたため、この画面の自動保存を停止しました"),
      );
    const { x, z, angle, span, range, elevation, selected } = view;
    const data = encodeBattle(game, planned, {
      x,
      z,
      angle,
      span,
      range,
      elevation,
      mapHidden: $("#map").hidden,
      selected: [...selected].map((u) => u.id),
      groups: input.groups.map((group) => group.map((u) => u.id)),
    });
    if (data !== lastSave) localStorage.setItem(battleKey, data);
    lastSave = data;
    saveFailed = false;
  } catch (error) {
    if (!saveFailed) console.warn(tr("戦闘を保存できませんでした"), error);
    saveWarning(
      tr("自動保存できません。ブラウザの空き容量や設定を確認してください"),
    );
  }
}
function clearBattle() {
  try {
    if (localStorage.getItem(battleKey) === lastSave)
      localStorage.removeItem(battleKey);
    lastSave = null;
  } catch (error) {
    console.warn(tr("中断データを削除できませんでした"), error);
  }
  saveFailed = false;
}
function suspendBattle() {
  if (screen !== "battle" || game.result) return;
  setPaused(true);
  saveBattle();
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) suspendBattle();
  else syncBattleViewport();
});
window.addEventListener("pagehide", suspendBattle);
window.setInterval(() => {
  if (!document.hidden) saveBattle();
}, 5000);
preventPageZoom();
function finish() {
  screen = "result";
  const firstClear = !best(index);
  const {
    sides,
    won: win,
    stars: n,
    grade,
    secondary,
    retained,
    requiredPercent,
  } = report(game);
  setMusic(!win ? "defeat" : n === 3 ? "triumph" : "victory");
  const [ours, theirs] = sides;
  const mission = game.mission;
  const epilogue =
    mission.finale?.spec.epilogue ??
    mission.rescue?.epilogue ??
    mission.railway?.epilogue ??
    mission.crossroads?.epilogue ??
    mission.evacuation?.epilogue ??
    mission.broadcast?.epilogue ??
    mission.estuary?.epilogue ??
    mission.polder?.epilogue(n === 3) ??
    mission.north?.epilogue(n === 3);
  const story =
    win && epilogue
      ? `<section class="epilogue">
        <strong>${tr("戦果")}　${operations[index].location}</strong>
        ${epilogue
          .split("\n\n")
          .map((paragraph) => `<p>${paragraph}</p>`)
          .join("")}
      </section>
      <section class="campaignReport">
        <strong>${operations[index].headline}</strong>
        <p>${operations[index].report}</p>
      </section>`
      : "";
  const row = (title: string, a: string | number, b: string | number) =>
    `<tr><th>${title}</th><td>${a}</td><td>${b}</td></tr>`;
  const check = (ok: boolean, text: string) =>
    `<li class="${ok ? "passed" : ""}">${ok ? "✓" : "―"}　${text}</li>`;
  const ending =
    win && mission.finale
      ? record(prefs, stageCode(index), secondary)
      : undefined;
  let ok = true;
  if (win) {
    prefs.campaignStars[index] = Math.max(n, best(index));
    ok = save();
  }
  main.innerHTML = "";
  dialog.classList.add("debrief");
  modal(
    `<small>${tr("本編")} ${stageCode(index)}　/　${tr(stage.name)}</small><div class="verdict ${win ? "" : "loss"}">${grade} ${stars(n)}</div>`,
    `<div class="outcome"><strong>${mission.title}　${game.result === "引き分け" ? tr("同点・任務未達") : mission.reason}</strong><span>${tr("経過")} ${time(Math.floor(game.elapsed))}</span></div>
    <table><thead><tr><th>${tr("戦闘記録")}</th><th>${tr("自軍")}</th><th>${tr("敵軍")}</th></tr></thead><tbody>
      ${mission.kind === "control" ? row(tr("制圧点"), Math.floor(mission.points[0] + 1e-7), Math.floor(mission.points[1] + 1e-7)) : ""}
      ${mission.broadcast ? row(tr("避難放送"), Math.floor(mission.broadcast.seconds + 1e-8) + " / " + airtime + tr("秒"), "―") : ""}
      ${row(tr("残存戦力"), ours.power.toFixed(1), theirs.power.toFixed(1))}
      ${row(tr("戦力残存率"), ours.percent + "%", theirs.percent + "%")}
      ${row(tr("生存数 / 出撃数"), ours.remaining + " / " + ours.count, theirs.remaining + " / " + theirs.count)}
      ${row(tr("損失数"), ours.lost, theirs.lost)}
    </tbody></table>
    <ul>${check(win, tr("主任務を達成"))}${check(secondary, mission.secondary)}${check(retained, tr("{grade}条件　自軍の戦力を{requiredPercent}%以上維持", { grade: secondary ? tr("大勝") : tr("勝利"), requiredPercent }))}</ul>
    ${story}
    ${win && mission.kind === "bridges" ? `<section class="frontOrder"><strong>${tr("第3章終了　次の命令")}</strong><p>${frontOrders(prefs.campaignStars, n === 3)}</p><small>${tr("第7〜9戦か第8〜10戦の最高評価がすべて大勝なら「反転攻勢」")}</small></section>` : ""}
    <div class="record">${!win ? tr("主任務未達のため星なし　") : ""}${!ok ? tr("保存できませんでした") : win && firstClear ? tr("初回クリア　") : ""}${tr("最高評価")}　${best(index) ? grades[best(index)] : tr("未クリア")}</div>`,
    `<button data-do="menu">${tr("ステージ選択")}</button><button data-do="retry">${tr("再挑戦")}</button>` +
      (ending
        ? `<button data-do="ending" data-ending="${ending}">${tr("エンディングへ")}${icon("chevron-right")}</button>`
        : win && nextStage(index, prefs.campaignStars) !== undefined
          ? `<button data-do="next">${tr("次の戦場へ")}</button>`
          : ""),
  );
}
dialog.oncancel = (e) => {
  e.preventDefault();
  dialog
    .querySelector<HTMLButtonElement>(
      "[data-do=close],[data-do=resume],.leaveEnding",
    )
    ?.click();
};
document.addEventListener("click", (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>("button[data-do]");
  if (
    !b &&
    screen === "prep" &&
    briefingTab === -1 &&
    !main.inert &&
    !dialog.open &&
    (e.target as Element).closest("[data-story]")
  ) {
    showLine(shotIndex + 1);
    return;
  }
  if (!b || b.disabled || main.inert) return;
  if (briefingTab === 0 && b.closest(".briefCamera")) $(".rows").scrollTop = 0;
  const i = Number(b.dataset.i),
    action = b.dataset.do;
  switch (action) {
    case "compare": {
      stopStudio?.();
      stopStudio = undefined;
      const catalog = currentCatalog();
      const show = (k = 1) => {
        dialog.innerHTML = comparison(i, catalog, k);
        const sort = $<HTMLSelectElement>("#sortMetric");
        sort.onchange = () => {
          show(Number(sort.value));
          $("#sortMetric").focus({ preventScroll: true });
        };
      };
      show();
      dialog.scrollTop = 0;
      break;
    }
    case "inspect": {
      const catalog = currentCatalog();
      const selected =
        screen === "battle" ? [...view.selected][0]?.type : undefined;
      const model = catalog.models.includes(i)
        ? i
        : selected !== undefined && catalog.models.includes(selected)
          ? selected
          : catalog.models[0];
      if (screen === "battle" && !dialog.open) {
        setPaused(true);
        $("#roster").classList.remove("open");
      }
      stopStudio?.();
      dialog.classList.add("hangar");
      if (b.closest(".carousel")) {
        const opponent = $<HTMLSelectElement>("#opponent");
        $(".specs").innerHTML = specifications(
          model,
          catalog,
          Number(opponent.disabled ? opponent.dataset.target : opponent.value),
        );
        $(".galleryBar [data-do=compare]").dataset.i = String(model);
        dialog
          .querySelectorAll(".carousel button")
          .forEach((btn) => btn.classList.toggle("on", btn === b));
      } else {
        trial = newTrial();
        dialog.innerHTML = gallery(model, catalog);
        dialog.scrollTop = 0;
        if (!dialog.open) dialog.showModal();
      }
      bindMatchup($(".specs"), model, trial);
      try {
        stopStudio = inspect($(".turntable"), model);
      } catch (e) {
        dialog.classList.remove("hangar");
        modal(
          tr("機体図鑑"),
          tr(
            "WebGL 2 の描画に失敗しました。ブラウザの設定を確認してください。",
          ),
        );
        console.error(e);
      }
      break;
    }
    case "debrief":
      if (screen === "departure") finish();
      break;
    case "endings":
      openArchive();
      break;
    case "ending":
      playEnding(b.dataset.ending as Ending, screen === "menu");
      break;
    case "course": {
      if (!unlocked(i)) break;
      // Preserve the chapter position when both routes have reached it.
      const corresponding = i + (index < 10 ? 0 : index % 5);
      selectStage(unlocked(corresponding) ? corresponding : i, true);
      break;
    }
    case "stage":
      if (unlocked(i)) selectStage(i);
      break;
    case "menu":
      if (screen === "battle") clearBattle();
      dialog.close();
      menu();
      break;
    case "next":
      index = nextStage(index, prefs.campaignStars)!;
      stage = stages[index];
      readPassage(false);
      break;
    case "passage":
      readPassage(true);
      break;
    case "opening":
      readOpening(true);
      break;
    case "prepare":
      if (index === 0 && needsOpening()) readOpening(false);
      else if (unlocked(index)) prepare();
      break;
    case "retry":
      dialog.close();
      prepare(false);
      break;
    case "atlas":
      modal(
        tr("エルディア共和国　全域図"),
        atlas(index, names, "detail", unlocked) +
          `<p class="geoHelp">${tr("ドラッグで移動、ホイールで拡大・縮小、右ドラッグで回転。2本指で広げたり、ひねったりできます。")}</p>`,
      );
      dialog
        .querySelector<NationalMap>(".detailMap")
        ?.restore(main.querySelector<NationalMap>(".country.large")?.camera);
      break;
    case "nextLine":
      showLine(shotIndex + 1);
      break;
    case "previousLine":
      showLine(shotIndex - 1);
      break;
    case "replay":
      showLine(0);
      break;
    case "jumpBrief": {
      const rows = $(".rows");
      rows.scrollTo({
        top: rows.scrollTop > 48 ? 0 : $(".mapOrders").offsetTop,
        behavior: stills.matches ? "instant" : "smooth",
      });
      break;
    }
    case "briefFit":
      if (onBriefMap()) {
        briefPose = view.briefFrame = undefined;
        resize();
      }
      break;
    case "briefZoomIn":
    case "briefZoomOut":
    case "briefLeft":
    case "briefRight": {
      if (!onBriefMap()) break;
      const { cx, cy } = view.briefFrame!;
      const scale =
        action === "briefZoomIn"
          ? 1 / 1.4
          : action === "briefZoomOut"
            ? 1.4
            : 1;
      const turn =
        action === "briefLeft" ? -1 : action === "briefRight" ? 1 : 0;
      view.transform(cx, cy, scale, (turn * Math.PI) / 6);
      break;
    }
    case "brief":
      switchBrief(i);
      break;
    case "advance":
      switchBrief(briefingTab < 0 ? 1 : (briefingTab + 1) % 3);
      break;
    case "area":
    case "piece":
    case "wingSelect":
    case "allDeploy":
    case "typeDeploy":
    case "multiDeploy":
    case "ferry":
    case "undoDeploy":
    case "autoPlace":
      deployment.action(action, i, e.shiftKey || e.ctrlKey || e.metaKey);
      resize();
      break;
    case "plus":
    case "minus":
      changeRoster(i, action === "plus");
      break;
    case "start":
      start();
      break;
    case "pause":
    case "resume":
      setPaused(action === "pause");
      break;
    case "close":
      dialog.close();
      break;
    case "help":
      modal(
        tr("操作ガイド"),
        `${missionSummary()}<p>${briefing(stage.mission, stage.map).rules}</p><p>${tr("副任務")}　${briefing(stage.mission, stage.map).secondary}</p><p><b>${tr("国全図")}</b>　${tr("番号を押すと戦場を選べます。拡大すると地名と作戦名が増えます。「地名」で表示を切り替え、全景ボタンで北を上に戻せます。")}</p><p><b>${tr("作戦地図・部隊編成")}</b>　${tr("地図をドラッグで移動。ホイールで拡大・縮小、右ドラッグで回転します。タッチでは2本指で広げる・つまむ・ひねる操作ができます。上部の「全景」で北を上に戻します。")}</p><p>${tr("作戦地図の赤いひし形は敵の予想位置です。矢印が進む方向に敵が移動すると予想されます。初期配置では部隊を選び、青緑の点で配備場所を指定します。")}</p><p>${grading()}</p><p>${tr("固定配備は削除できません。予算を残しても出撃できます。第3戦と第7戦は確保した拠点から離れても得点が入ります。上部の目標ボタンで視点を移動できます。画面上部の自軍と敵軍の数値は、各機のコスト × 残りHPの割合を合計した残存戦力です。まだ見つけていない敵も合計に含み、下の帯は両軍の戦力比を示します。")}</p><p><b>${tr("部隊の停止")}</b>　${tr("選択した機体だけを止めるには、画面下の「停止」かHキーを使います。移動先、経由地、優先攻撃と攻撃ドローンの突入を取り消します。射程内への自動攻撃は続きます。一時停止中も指示できます。")}</p><p><b>${tr("一時停止")}</b>　${tr("左下の一時停止ボタンまたはスペースキーで時間を止めます。停止中も選択、移動先・経由地の指定、発見済みの敵への優先攻撃指示ができます。再生ボタンまたはスペースキーで再開します。")}</p><p><b>${tr("4倍速")}</b>　${tr("左下の「4倍速」で移動や待機を早送りし、「等速へ」で戻します。敵と遭遇したときや、拠点の奪い合いが始まったとき、敵が自軍の拠点に入ったときは自動で等速に戻ります。停止中に選んだ速度は再開時に反映されます。")}</p><p><b>${tr("隊形移動")}</b>　${tr("複数選択して移動すると自動で速度と間隔を調整します。車両と歩兵は共通の経路を優先し、狭い橋では縦に並びます。歩兵だけで林を抜けるには歩兵班を選んで指示してください。単独の移動指示で隊形から離れます。")}</p><p><b>PC</b>　${tr("画面端の40px以内にマウスを寄せてスクロール。四隅で斜めに移動。矢印キー・WASD でも移動できます。ホイールを押し込みながらドラッグすると地図が動きます。Alt＋ホイール押し込みドラッグで回転、ホイールを回すとズーム。左クリック・ドラッグで選択、右クリックで移動先または敵を指定。Shift＋右クリックで経由地を追加。Esc で選択解除。")}</p><p><b>${tr("タッチ")}</b>　${tr("ドラッグで移動、2本指でズーム・回転。機体をタップしてから地面か敵をタップ。「範囲」で複数選択。")}</p><p>${tr("ミニマップをクリック・タップするとその地点へ移動し、ドラッグすると視点が追従します。")}</p><p>${tr("味方をダブルタップまたはダブルクリックすると、画面内の同じ機種だけを選択します。左上の機体一覧で「同種」を押すと、画面外の味方も含めて選択します。部隊を選び、グループ欄の「登録」→ 番号で保存。次からは番号だけで呼び出せます（Ctrl＋数字でも登録）。左上の一覧で機体を選ぶと拡大します。PCではHomeキーで戦場全体に戻れます。")}</p><p><b>${tr("標高")}</b>　${tr("ミニマップ下の「標高」で10m間隔の等高線と標高の色分けを表示します。画面中央を調べたい地点に合わせると、地上部隊を1つ選択中はその部隊との高低差も表示します。地上の部隊同士では、高い所からのほうが遠くの敵を見つけやすく、狙いやすくなります。30m高いと索敵距離＋30％、射程＋10％、命中率＋5ポイント。30m低いと順に−20％、−5％、−4ポイント。丘の向こうや急な崖の真下は死角です。空の敵や味方が関わる場合と、迫撃砲で撃つ場合は、高低差で距離や命中率は変わりません。")}</p><p><b>${tr("射程と索敵")}</b>　${tr("攻撃圏は武器が届く範囲、索敵圏は敵を見つけられる範囲です。下のボタンで切り替えられます。味方を選ぶと、地形に応じて武器が届く範囲を、主武器はオレンジの実線、副武器は破線で示します。内側にも死角があります。自動攻撃の相手がいるときは、画面下に相手に応じた射程と威力を表示します。敵を指定するとその相手に使える武器の射程に切り替わります。1機なら威力と装甲を引いたダメージも表示します。複数選択時は各機の最大射程を表示します。オレンジ色の部分は、味方から見えていて地上の敵を狙える範囲の目安です。攻撃できる敵には、次の弾を準備している間もオレンジの枠が付きます。砲台は発射準備が終わるまで射程を点線で示します。「攻撃圏」を押すと索敵圏、表示OFFの順に切り替わります。")}</p><p>${tr("戦場とミニマップの暗い部分は、味方から地表を見通せない範囲です。発見した敵を射程内で自動攻撃します。武器は相手に合わせて自動選択。命中時のダメージは攻撃力から敵の装甲を引いた値で最低1です。命中率には武器、相性、距離、双方の移動と偵察支援が影響します。自走迫撃砲は止まってから発射準備に3秒かかります。味方が見つけた敵を、崖や森を越えて攻撃できます。着弾までに敵が移動すると外れることがあります。")}</p><p><b>${tr("歩兵班")}</b>　${tr("長距離移動では自動で乗車し、敵との接近・被弾・拠点到着時に下車します。徒歩時は林で隠れやすく、4秒で占領。第3戦では確保した拠点に1班残すと毎秒1点から2点に増えます。複数班を置いても同じです。")}</p><p><b>${tr("航空と電子戦")}</b>　${tr("偵察ドローンが見つけている敵には味方の命中率が10ポイント（迫撃砲は15）上がります。攻撃ドローンは敵を右クリックまたはタップして突入。1回限りで、移動を指示するか、敵を見失うと中止します。電子戦車両は半径180m以内の敵ドローンが見渡せる距離を半分にします。防空車両はヘリにミサイル、ドローンに機関砲で自動迎撃します。")}</p><p><b>${tr("地形")}</b>　${tr("崖は通行不可。密林は歩兵だけが下車して通れます。歩兵を選択すると黄緑の破線で歩兵道を表示。徒歩の速度は林縁90％、密林65％、歩兵道100％です。密林での見通しは約12mです。車両は林縁で速度55％になります。")}</p>`,
      );
      break;
    case "settings":
      modal(
        tr("設定"),
        [tr("マスター音量"), tr("効果音"), "BGM"]
          .map(
            (s, i) =>
              `<label>${s}<input type="range" min="0" max="100" value="${prefs.volume[i]}"></label>`,
          )
          .join("") +
          `<label>${tr("画面端スクロール")}<input type="checkbox" id="edgeScroll"></label><label>${tr("スクロール速度")} <output id="speedValue"></output><input id="speed" type="range" min="25" max="200" step="5"></label><label>${tr("描画解像度")}<select id="quality"><option value="0.7">${tr("軽量")}</option><option value="1">${tr("標準")}</option><option value="1.5">${tr("高精細")}</option></select></label><label>${tr("戦闘中のFPS表示")}<input type="checkbox" id="meter"></label>`,
      );
      const quality = $<HTMLSelectElement>("#quality"),
        meter = $<HTMLInputElement>("#meter");
      const edge = $<HTMLInputElement>("#edgeScroll"),
        speed = $<HTMLInputElement>("#speed");
      edge.checked = prefs.edgeScroll;
      edge.onchange = () => {
        prefs.edgeScroll = edge.checked;
        save();
      };
      speed.value = String(prefs.scrollSpeed);
      $("#speedValue").textContent = speed.value + "%";
      speed.oninput = () => {
        prefs.scrollSpeed = Number(speed.value);
        $("#speedValue").textContent = speed.value + "%";
      };
      speed.onchange = save;
      quality.value = String(prefs.resolution);
      quality.onchange = () => {
        prefs.resolution = Number(quality.value);
        resize();
        save();
      };
      meter.checked = prefs.meter;
      meter.onchange = () => {
        prefs.meter = meter.checked;
        save();
      };
      dialog
        .querySelectorAll<HTMLInputElement>('input[type="range"]:not(#speed)')
        .forEach(
          (el, i) =>
            (el.oninput = () => {
              prefs.volume[i] = +el.value;
              updateMusicVolume();
              save();
            }),
        );
      break;
    default:
      if (!active()) return;
      switch (action) {
        case "briefing": {
          setPaused(true);
          const m = game.mission;
          modal(
            `${m.title}<span>${tr("残り")} ${remainingTime()}</span>`,
            `<div class="battleBrief" tabindex="0" aria-label="${tr("任務の詳細")}">
              ${missionSummary()}
              ${m.kind === "classic" ? "" : `<b>${tr("現在")}　${$("#missionStatus").textContent}</b>`}
              <p>${m.brief.rules}</p>
              ${m.secondary ? `<div class="orders"><strong>${tr("☆ 副任務")}　${m.bonus(game) ? tr("現在達成中") : tr("未達成")}</strong><p>${m.secondary}</p></div>` : ""}
              <p class="grading">${grading()}</p>
            </div>`,
            `<span>${tr("一時停止中　閉じた後は左下の「再開」で続行")}</span><button data-do="close">${tr("閉じる")}</button>`,
          );
          break;
        }
        case "guards":
          view.selected = new Set(
            game.team(0).filter((u) => u.type >= 0 && u.d.mode !== "boat"),
          );
          break;
        case "channel": {
          const boats = game.team(0).filter((u) => u.d.mode === "boat");
          view.selected = new Set(boats);
          game.move(boats, center(36 * 64 + 31));
          break;
        }
        case "ridge":
          game.move(
            [...view.selected].filter(
              (u) => u.type >= 0 && u.d.mode !== "boat",
            ),
            game.mission.estuary!.ridge,
          );
          break;
        case "sendTruck":
          game.mission.estuary!.send(game, i === 0 ? "coast" : "inland");
          break;
        case "stopTruck":
          game.stop([game.mission.transport!]);
          break;
        case "wing":
          view.selected = new Set(game.mission.evacuation!.wing(game, i));
          break;
        case "locateVan": {
          const r = game.mission.evacuation!;
          view.focus(r.delivered[i] ? r.zones[3] : r.cars[i]);
          break;
        }
        case "parkVan":
          game.mission.evacuation!.park(game);
          break;
        case "holdVan": {
          const car = game.mission.evacuation!.cars[i];
          if (car.hp) car.waiting = !car.waiting;
          break;
        }
        case "squad":
          view.selected = new Set(game.mission.broadcast!.squad(game, !!i));
          break;
        case "detach":
          view.selected = new Set(game.mission.crossroads!.detachment(game));
          break;
        case "division":
          view.selected = new Set(
            game.mission.north?.detachment(game, i) ??
              game.team(0).filter((u) => game.initialArea[u.id] === i),
          );
          break;
        case "bank":
          view.selected = new Set(
            game.mission
              .polder!.detachment(game, i !== 0)
              .filter((u) => i !== 2 || u.d.mode === "foot"),
          );
          break;
        case "convoy":
          game.mission.finale?.command();
          break;
        case "northOrder":
        case "siteOrder":
        case "railOrder": {
          const goal =
            game.mission.north?.targets[i][1] ?? game.mission.zones[i];
          game.move([...view.selected], goal);
          view.span = Math.max(
            view.span,
            500,
            (view.hud.width / view.hud.height) * 380,
          );
          view.focus(goal);
          break;
        }
        case "train":
          view.focusTrain();
          break;
        case "fast":
          game.fast = !game.fast && game.canAccelerate;
          break;
        case "squads": {
          const r = game.mission.rescue!;
          const squad = r.carrier
            ? [r.carrier]
            : game.team(0).filter((u) => u.d.mode === "foot");
          if (r.unlocked && !r.carrier && squad.length > 1) {
            const goal = r.dropped ?? r.post;
            squad.sort((a, b) => dist(a, goal) - dist(b, goal));
            squad.length = 1;
          }
          view.selected = new Set(squad);
          if (squad[0]) view.focus(squad[0]);
          break;
        }
        case "trail":
        case "task": {
          const r = game.mission.rescue!;
          if (r.carrier) {
            if (action === "trail") {
              view.selected = new Set([r.carrier]);
              r.takeTrail(game);
            } else {
              const party = r.roadParty([...view.selected]);
              view.selected = new Set(party);
              game.move(party, r.home, false, "road");
            }
            view.showReturnRoutes();
          } else {
            const goal = r.dropped ?? (r.unlocked ? r.post : r.junction);
            game.move([...view.selected], goal);
            view.span = Math.max(
              view.span,
              325,
              (view.hud.width / view.hud.height) * 240,
            );
            if (goal === r.post) view.showReturnRoutes();
            else view.focus(goal);
          }
          break;
        }
        case "objective":
          if (game.mission.zones[i].headquarters) {
            // Leave room for the building and the ring after a close-up.
            view.span = Math.max(
              view.span,
              190,
              (view.hud.width / view.hud.height) * 164,
            );
          }
          view.focus(game.mission.zones[i]);
          break;
        case "transport":
          if (game.mission.transport?.hp) {
            view.selected = new Set([game.mission.transport]);
            view.focus(game.mission.transport);
          }
          break;
        case "all":
          view.selected = new Set(game.team(0));
          break;
        case "stop":
          game.stop(view.selected);
          break;
        case "clear":
          view.selected.clear();
          input.box = false;
          break;
        case "unit":
          view.selected = new Set([game.all[i]]);
          view.span = Math.max(88, view.hud.width * 0.098);
          view.focus(game.all[i]);
          $("#roster").classList.remove("open");
          break;
        case "type":
          view.selected = new Set(game.team(0).filter((u) => u.type === i));
          break;
        case "elevation":
          view.toggleElevation();
          b.setAttribute("aria-pressed", String(view.elevation));
          break;
        case "map":
          $("#map").hidden = !$("#map").hidden;
          break;
        case "roster":
          $("#roster").classList.toggle("open");
          break;
        case "range":
          view.range =
            view.range === "attack"
              ? "sight"
              : view.range === "sight"
                ? "off"
                : "attack";
          break;
        case "notice":
          if (notice) view.focus(notice);
          break;
        case "box":
          input.box = !input.box;
          break;
        case "register":
          register = !register;
          break;
        case "group":
          if (register) {
            input.groups[i] = [...view.selected];
            register = false;
          } else view.selected = new Set(input.groups[i].filter((u) => u.hp));
          break;
      }
      refresh();
  }
});
let sample = 0,
  frames = 0;
let ui = 0,
  engine = 0;
function frame(now: number) {
  if (active()) {
    const dt = Math.max(0, (now - last) / 1000);
    last = now;
    frames++;
    if (now - sample >= 1000 && frames >= 3) {
      const canvas = view.renderer.domElement;
      $("#perf").textContent = prefs.meter
        ? Math.round((frames * 1000) / (now - sample)) +
          " FPS · " +
          ((now - sample) / frames).toFixed(1) +
          " ms · " +
          canvas.width +
          "×" +
          canvas.height +
          tr(" · 表示 ") +
          game.visible.length +
          tr("機")
        : "";
      sample = now;
      frames = 0;
    }
    if (!game.paused) acc += dt * (game.fast ? 4 : 1);
    input.pan(view, dt);
    while (!game.paused && acc >= 1 / 60 && !game.result) {
      const rescue = game.mission.rescue;
      const recovered = rescue?.recovered;
      const railway = game.mission.railway;
      const radio = game.mission.broadcast;
      const live = radio?.live;
      const count = railway?.whistles,
        fast = game.fast;
      game.tick(1 / 60);
      if (radio && live !== radio.live)
        sound(
          radio.live ? 1150 : 340,
          0.25,
          radio.connected(radio.west) ? -0.5 : 0.5,
        );
      if (railway && railway.whistles !== count) whistle();
      if (fast && !game.fast) acc = Math.min(acc, 1 / 60);
      if (rescue?.recovered && !recovered) view.showReturnRoutes();
      acc -= 1 / 60;
      if (game.paused) {
        acc = 0;
        setPaused(true);
        const contact = game.team(1).find((u) => u.seen);
        if (contact && game.mission.rescue) {
          const { junction } = game.mission.rescue;
          view.focus({
            x: (contact.x + junction.x) / 2,
            z: (contact.z + junction.z) / 2,
          });
        }
      }
    }
    const updateUI = now > ui;
    if (updateUI) {
      refresh();
      ui = now + 130;
    }
    if (!game.paused && now > engine) {
      const moving = game.visible.find((u) => u.v > 0);
      if (moving) {
        const [x, y] = view.project(moving, moving.y);
        const pan = (x / view.hud.width) * 2 - 1;
        sound(
          moving.d.mode === "air" ? 260 : moving.d.mode === "heli" ? 118 : 72,
          0.32,
          pan,
          0.06 /
            (1 + pan ** 2 + (y / view.hud.height - 0.5) ** 2 + view.span / 800),
        );
      }
      engine = now + 300;
    }
    view.draw();
    if (updateUI) view.mini($("#map"));
    if (game.result) {
      setMusic();
      clearBattle();
      if (
        (game.mission.railway || game.mission.crossroads) &&
        game.result === "勝利"
      ) {
        screen = "departure";
        input.stop();
        view.selected.clear();
        view.range = "off";
        view.span = Math.max(225, (view.hud.width / view.hud.height) * 185);
        const rail = game.mission.railway;
        view.focus(rail?.points ?? game.mission.crossroads!.exit);
        main.innerHTML = `<div id="departure"><strong>${rail ? tr("二度目の汽笛") : tr("麦畑の交差点")}</strong><span>${rail ? tr("ベルナ駅　住民を乗せた避難列車が南へ") : game.mission.crossroads?.millSafe ? tr("風車前　救急車通過") : tr("南の農道　救急車通過")}</span><button data-do="debrief">${tr("戦果へ")}</button></div>`;
        view.draw();
      } else if (game.effects.some((e) => e.blastSize)) {
        main.inert = true;
        view.mini($("#map"));
        refresh();
      } else finish();
    }
  } else if (
    screen === "prep" &&
    briefingTab === -1 &&
    !dialog.open &&
    !document.hidden
  ) {
    storyFrame(now);
  } else if (onBriefMap() && view.needsRedraw) {
    view.draw();
  } else if (screen === "departure") {
    const sequence = (game.mission.railway ?? game.mission.crossroads)!;
    sequence.departure += Math.max(0, (now - last) / 1000);
    last = now;
    view.draw();
    if (sequence.departure >= (game.mission.railway ? departureDuration : 6))
      finish();
  } else if (screen === "battle" && game.result) {
    // Let the last blast finish without advancing combat or the score.
    game.fadeEffects(Math.max(0, (now - last) / 1000));
    last = now;
    view.draw();
    if (!game.effects.some((e) => e.blastSize)) {
      main.inert = false;
      finish();
    }
  }
  requestAnimationFrame(frame);
}
stages.forEach(validate);
Promise.all([ready, loadFleet(), loadScenery()])
  .then(async () => {
    try {
      lastSave = localStorage.getItem(battleKey);
    } catch (error) {
      console.warn(tr("自動保存を利用できません"), error);
    }
    if (lastSave) {
      try {
        const saved = restoreBattle(lastSave);
        index = saved.index;
        stage = saved.game.stage;
        await prepare(false, saved);
      } catch (error) {
        console.warn(tr("戦闘を復元できませんでした"), error);
        clearBattle();
        menu();
        modal(
          tr("戦闘を復元できませんでした"),
          error instanceof MapChangedError
            ? error.message
            : tr("中断データを読み込めません。ステージを選んでください。"),
        );
      }
    } else menu();
    requestAnimationFrame(frame);
  })
  .catch((e) => {
    main.textContent = tr(
      "ゲーム素材を読み込めません。Frontbound.html を開いてください。",
    );
    console.error(e);
  });
