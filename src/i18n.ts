import english from "./locales/en.json" with { type: "json" };

export const languages = { ja: "日本語", en: "English" };
type Language = keyof typeof languages;

export function localeFromPath(path: string): Language {
  return /\/en(?:\/(?:index\.html)?)?$/.test(path) ? "en" : "ja";
}
const here = globalThis.location;
const standalone = (url: Location | URL) =>
  url.protocol === "file:" || /\/Frontbound\.html$/i.test(url.pathname);

export const locale: Language =
  here && standalone(here)
    ? new URLSearchParams(here.search).get("lang") === "en"
      ? "en"
      : "ja"
    : localeFromPath(here?.pathname ?? "/");

// The two web pages share the same public assets. The standalone edition
// supplies these from embedded data instead.
export const assetRoot =
  here && !standalone(here) && /\/en\/(?:index\.html)?$/.test(here.pathname)
    ? "../"
    : "./";

export function languageHref(language: Language, url: URL) {
  const next = new URL(url);
  if (standalone(next)) {
    next.searchParams.set("lang", language);
  } else {
    const root = next.pathname.replace(/\/(?:en\/?)?(?:index\.html)?$/, "/");
    next.pathname = root + (language === "en" ? "en/" : "");
  }
  return next.href;
}

const dictionary: Record<string, string> = english;
export function tr(
  message: string,
  values?: Record<string, unknown>,
  language = locale,
) {
  const text = language === "ja" ? message : dictionary[message];
  if (text === undefined) throw Error(`Missing translation: ${message}`);
  if (!text.includes("{")) return text;
  return text.replace(/\{(\w+)\}/g, (_, key) => {
    if (!values || !Object.hasOwn(values, key))
      throw Error(`Missing translation value: ${key}`);
    return String(values[key]);
  });
}

// Radio messages in checkpoints retain the Japanese keys, including old saves.
// A retired message must never make a saved battle unplayable.
export function savedMessage(key: string) {
  return locale === "en" && Object.hasOwn(dictionary, key)
    ? dictionary[key]
    : key;
}
