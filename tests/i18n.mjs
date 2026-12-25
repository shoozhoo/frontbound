import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";
import english from "../src/locales/en.json" with { type: "json" };
import data from "../src/data.json" with { type: "json" };
import finales from "../src/finale.json" with { type: "json" };
globalThis.location = new URL("https://example.org/en/");
const { tr, localeFromPath, languageHref } = await import("../src/i18n.ts");
delete globalThis.location;

const japanese = /[ぁ-んァ-ヶ一-龠]/;
test("language links keep deployment path, query and fragment", () => {
  for (const path of ["/en", "/en/", "/games/en/index.html"])
    assert.equal(localeFromPath(path), "en");
  for (const path of ["/", "/index.html", "/green/", "/english/"])
    assert.equal(localeFromPath(path), "ja");
  const home = new URL("https://example.org/green/?demo=1#map");
  const en = languageHref("en", home);
  assert.equal(en, "https://example.org/green/en/?demo=1#map");
  assert.equal(languageHref("ja", new URL(en)), home.href);
  assert.equal(
    languageHref("en", new URL("file:///games/Frontbound.html?x=2&lang=ja")),
    "file:///games/Frontbound.html?x=2&lang=en",
  );
});

test("English messages preserve all named values", () => {
  const slots = (s) => s.match(/\{\w+\}/g)?.sort() ?? [];
  for (const [key, text] of Object.entries(english)) {
    assert.ok(text.trim(), key);
    assert.doesNotMatch(text, japanese);
    assert.deepEqual(slots(key), slots(text), key);
    const values = Object.fromEntries(
      slots(key).map((s) => [s.slice(1, -1), 42]),
    );
    for (const locale of ["ja", "en"])
      assert.deepEqual(slots(tr(key, values, locale)), []);
  }
  assert.throws(() => tr("未翻訳", {}, "en"), /Missing translation/);
  assert.throws(
    () => tr("第{number}戦", {}, "en"),
    /Missing translation value/,
  );
});

test("all static messages and campaign data have English translations", () => {
  const check = (key) => assert.ok(Object.hasOwn(english, key), key);
  const files = readdirSync("src")
    .filter((s) => s.endsWith(".ts"))
    .map((s) => "src/" + s);
  for (const path of [...files, "docs/atlas.js"]) {
    const source = ts.createSourceFile(
      path,
      readFileSync(path, "utf8"),
      ts.ScriptTarget.Latest,
    );
    function visit(node) {
      if (
        ts.isCallExpression(node) &&
        node.expression.getText(source) === "tr"
      ) {
        const arg = node.arguments[0];
        if (ts.isStringLiteralLike(arg)) check(arg.text);
        if (ts.isConditionalExpression(arg))
          for (const branch of [arg.whenTrue, arg.whenFalse])
            if (ts.isStringLiteralLike(branch)) check(branch.text);
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  JSON.stringify([data, finales], (_, value) => {
    if (typeof value === "string" && japanese.test(value)) check(value);
    return value;
  });
});

test("all stages, both routes and endings display English with stable save names", async () => {
  const { campaign, units, weapons } = await import("../src/world.ts");
  const { Game } = await import("../src/game.ts");
  const { operations, grades, report } = await import("../src/operation.ts");
  const { opening, passages, illustrations } =
    await import("../src/chronicle.ts");
  const { endings } = await import("../src/ending.ts");
  assert.deepEqual(
    campaign.map((s) => s.name),
    data.campaign.map((s) => s.name),
  );
  assert.equal(operations.length, campaign.length);
  assert.doesNotMatch(
    JSON.stringify([
      operations,
      grades,
      opening,
      passages,
      illustrations,
      endings,
      units,
      weapons,
    ]),
    japanese,
  );
  for (const stage of campaign) {
    const game = new Game(stage, stage.preset);
    const m = game.mission;
    assert.doesNotMatch(
      JSON.stringify([
        tr(stage.name),
        stage.tip,
        stage.theme,
        m.brief,
        m.zones.map((z) => z.label),
        m.finale?.status,
        m.north?.status,
      ]),
      japanese,
    );
    game.result = "勝利";
    assert.equal(report(game).won, true);
  }
});
