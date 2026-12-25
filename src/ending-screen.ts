import { assetRoot, tr } from "./i18n.ts";
import { endingArt, endings, type Ending } from "./ending.ts";
import "./ending-screen.css";

// Serve just the frames needed for the current ending. The standalone HTML
// embeds the same assets beside the existing fleet and terrain data.
type Art = keyof typeof endingArt;
export function picture(
  key: string,
  folder: "endings" | "chronicle" = "endings",
) {
  return (
    document.getElementById(folder + "-" + key)?.textContent ??
    assetRoot + folder + "/" + key + ".webp"
  );
}
const covers: Record<Ending, Art> = {
  A1: "platform",
  A2: "pass",
  B1: "border",
  B2: "strait",
};

export function endingList(seen: Ending[]) {
  return `<div class="endingList">${seen
    .filter((id) => Object.hasOwn(endings, id))
    .map(
      (id) => `<button data-do="ending" data-ending="${id}">
      <img src="${picture(covers[id])}" alt=""><span><small>${id}</small>${endings[id].title}</span>
      <i data-lucide="chevron-right"></i></button>`,
    )
    .join("")}</div>`;
}

export function showEnding(
  main: HTMLElement,
  id: Ending,
  logo: string,
  archive: boolean,
  leave: () => void,
) {
  const { title, scenes } = endings[id];
  const destination = archive ? tr("停戦の記録") : tr("ステージ選択");
  showSequence(
    main,
    logo,
    {
      label: "ENDING　" + id,
      title: tr("エンディング　") + title,
      exit: destination,
      finish: destination + tr("へ"),
      ending: true,
      frames: scenes.map(({ image, place, text }, i) => ({
        src: picture(image),
        alt: endingArt[image],
        label: i ? title : place,
        heading: i ? place : title,
        text,
      })),
    },
    leave,
  );
}

type Frame = {
  src: string;
  alt: string;
  panorama?: boolean;
  label: string;
  heading: string;
  text: string;
  map?: string;
};

export type Sequence = {
  label: string;
  title: string;
  exit: string;
  finish: string;
  ending?: boolean;
  frames: Frame[];
};

export function showSequence(
  main: HTMLElement,
  logo: string,
  sequence: Sequence,
  leave: () => void,
) {
  const scenes = sequence.frames;
  const root = document.createElement("section");
  root.className = "ending";
  root.tabIndex = -1;
  root.setAttribute("aria-label", sequence.title);
  root.innerHTML = `
    <div class="stills"></div>
    <div class="endingTop">${logo}<span>${sequence.label}</span>
      <button class="leaveEnding">${sequence.exit}<i data-lucide="arrow-right"></i></button>
    </div>
    <div class="endingText" aria-live="polite" aria-atomic="true"></div>
    <div class="endingNav">
      <div class="folio"></div>
      <button class="previousEnding" aria-label="${tr("前の場面")}"><i data-lucide="arrow-left"></i></button>
      <button class="nextEnding"><span></span><i data-lucide="arrow-right"></i></button>
    </div>`;
  const previous = root.querySelector<HTMLButtonElement>(".previousEnding")!;
  const next = root.querySelector<HTMLButtonElement>(".nextEnding")!;
  const text = root.querySelector<HTMLElement>(".endingText")!;
  const folio = root.querySelector<HTMLElement>(".folio")!;
  const stills = root.querySelector(".stills")!;
  const frames = scenes.map(({ src, alt, panorama }) => {
    const img = new Image();
    img.alt = alt;
    if (panorama) img.classList.add("panorama");
    img.draggable = false;
    img.src = src;
    stills.append(img);
    return img;
  });

  let page = 0;
  function display(n: number) {
    if (n < 0 || n >= scenes.length) return;
    page = n;
    const scene = scenes[n];
    const last = n === scenes.length - 1;
    frames.forEach((image, i) => {
      image.classList.toggle("current", i === n);
      image.setAttribute("aria-hidden", String(i !== n));
    });
    text.innerHTML = `<div class="endingCaption">
      <div class="endingLabel">${scene.label}</div>
      <h1>${scene.heading}</h1>
      <p>${scene.text}</p></div>${scene.map ?? ""}`;
    text.scrollTop = 0;
    folio.innerHTML = `0${n + 1}<span>${scenes.map((_, i) => `<i class="${i <= n ? "read" : ""}"></i>`).join("")}</span>0${scenes.length}${last && sequence.ending ? `<b>${tr("完")}</b>` : ""}`;
    if (!n && document.activeElement === previous) root.focus();
    previous.disabled = !n;
    next.querySelector("span")!.textContent = last
      ? sequence.finish
      : tr("次へ");
  }
  previous.onclick = () => display(page - 1);
  next.onclick = () =>
    page + 1 === scenes.length ? leave() : display(page + 1);
  root.querySelector<HTMLButtonElement>(".leaveEnding")!.onclick = leave;
  root.onkeydown = (e) => {
    if (e.metaKey || e.altKey || e.ctrlKey || e.isComposing) return;
    // Let focused buttons handle Enter and Space themselves.
    if (e.code === "Escape") leave();
    else if (e.code === "ArrowLeft") previous.click();
    else if (
      e.code === "ArrowRight" ||
      (e.target === root && ["Enter", "Space"].includes(e.code))
    ) {
      if (!e.repeat) next.click();
    } else return;
    e.preventDefault();
  };
  display(0);
  main.replaceChildren(root);
  root.focus({ preventScroll: true });
}
