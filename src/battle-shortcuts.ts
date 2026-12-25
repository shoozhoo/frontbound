import { tr } from "./i18n.ts";
// Each key activates its on-screen button, including its disabled state.
const commands: Record<string, [string, string]> = {
  pause: ["Space", tr("一時停止・再開")],
  fast: ["F", tr("4倍速・等速の切り替え")],
  all: ["Control+A", tr("全機を選択")],
  box: ["B", tr("ドラッグで範囲選択")],
  clear: ["Escape", tr("選択を解除")],
  stop: ["H", tr("選択した部隊を停止")],
  range: ["R", tr("攻撃圏 → 索敵圏 → 表示OFF")],
  register: ["G", tr("登録の切り替え")],
  elevation: ["E", tr("標高と等高線の表示切り替え")],
  map: ["M", tr("ミニマップの表示切り替え")],
};

export function bindBattleShortcuts(root: HTMLElement) {
  const tip = document.createElement("div");
  tip.className = "commandTip";
  tip.setAttribute("role", "tooltip");
  tip.hidden = true;
  root.append(tip);
  const hide = () => (tip.hidden = true);

  for (const button of root.querySelectorAll<HTMLButtonElement>(
    ".timeControls button, .commands button, .mapControls button",
  )) {
    const action = button.dataset.do!;
    const [key, label] =
      action === "group"
        ? [
            button.textContent!,
            button.getAttribute("aria-label") + tr("を選択"),
          ]
        : commands[action];
    button.setAttribute(
      "aria-keyshortcuts",
      action === "group" ? key + " Control+" + key : key,
    );
    const show = () => {
      const row = document.createElement("div");
      const kbd = document.createElement("kbd");
      kbd.textContent = key.replace("Control", "Ctrl").replace("Escape", "Esc");
      row.append(label, kbd);
      tip.replaceChildren(row);
      if (action === "group") {
        const save = document.createElement("kbd");
        save.textContent = "Ctrl+" + key;
        row.append(tr("登録"), save);
      }
      if (action === "register" || action === "fast") {
        const note = document.createElement("span");
        note.textContent =
          action === "register"
            ? tr("続けて 1〜3 で選択中の部隊を登録")
            : tr("敵の発見や拠点への侵入で等速に戻ります");
        tip.append(note);
      }
      tip.hidden = false;
      const box = button.getBoundingClientRect();
      const bounds = root.getBoundingClientRect();
      const x = box.left - bounds.left + (box.width - tip.offsetWidth) / 2;
      tip.style.left =
        Math.max(6, Math.min(x, bounds.width - tip.offsetWidth - 6)) + "px";
      const top = root.querySelector(".commands")!.getBoundingClientRect().top;
      tip.style.bottom = bounds.bottom - Math.min(top, box.top) + 8 + "px";
    };
    button.onpointerenter = (event) => {
      if (event.pointerType === "mouse") show();
      else hide();
    };
    button.onpointerleave = hide;
    button.onfocus = () => {
      if (button.matches(":focus-visible")) show();
    };
    button.onblur = hide;
  }
}

export function battleShortcut(e: KeyboardEvent, root: HTMLElement) {
  if (
    e.altKey ||
    e.metaKey ||
    e.isComposing ||
    e.defaultPrevented ||
    (e.ctrlKey && e.shiftKey)
  )
    return;
  const key = e.ctrlKey
    ? e.code === "KeyA"
      ? "Control+A"
      : ""
    : /^[123]$/.test(e.key)
      ? e.key
      : e.code.replace(/^Key/, "");
  if (!key) return;
  const button = root.querySelector<HTMLButtonElement>(
    `button[aria-keyshortcuts~="${CSS.escape(key)}"]`,
  );
  if (!button) return;
  e.preventDefault();
  if (!e.repeat) button.click();
}
