import data from "./finale.json" with { type: "json" };
import { tr } from "./i18n.ts";

export default data.map((s) => ({
  ...s,
  location: tr(s.location),
  day: tr(s.day),
  situation: tr(s.situation),
  intel: tr(s.intel),
  radio: tr(s.radio),
  order: tr(s.order),
  headline: tr(s.headline),
  report: tr(s.report),
  epilogue: tr(s.epilogue),
  brief: {
    title: tr(s.brief.title),
    victory: tr(s.brief.victory),
    defeat: tr(s.brief.defeat),
    secondary: tr(s.brief.secondary),
    rules: tr(s.brief.rules),
  },
  sites: s.sites.map((site) => ({ ...site, label: tr(site.label) })),
}));
