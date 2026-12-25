import { defineConfig } from "vite";
import english from "./src/locales/en.json";

function englishPage(html: string) {
  return (
    html
      .replace('<html lang="ja">', '<html lang="en">')
      // Leave fragment URLs in the inline atlas and forecast SVGs local.
      .replaceAll('src="./assets/', 'src="../assets/')
      .replaceAll('href="./assets/', 'href="../assets/')
      .replace("作戦資料を読み込み中…", english["作戦資料を読み込み中…"])
  );
}

export default defineConfig({
  plugins: [
    {
      name: "frontbound-languages",
      transformIndexHtml(html, context) {
        return context.server &&
          /^\/en(?:\/|\?|$)/.test(context.originalUrl ?? "")
          ? englishPage(html)
          : html;
      },
      generateBundle: {
        order: "post",
        handler(_, bundle) {
          const page = bundle["index.html"];
          if (page?.type !== "asset") throw Error("Missing game page");
          this.emitFile({
            type: "asset",
            fileName: "en/index.html",
            source: englishPage(String(page.source)),
          });
        },
      },
    },
  ],
});
