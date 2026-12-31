import { origins } from "./origins.mjs";
export const langs = ["zh-cn","en-us"] as const;
export type Lang = typeof langs[number];
export type App = "site" | "docs" | "hub";
export const roots = origins(import.meta.env);
export const alt = (lang: Lang): Lang => lang === "zh-cn" ? "en-us" : "zh-cn";
export function local(lang:Lang, path = "") {
  const route = path.replace(/^\/+|\/+$/g, "");
  return "/" + lang + "/" + (route ? route + "/" : "");
}
export function href(app:App, lang:Lang, path = "") {
  return roots[app] + local(lang,path);
}
