// Runs before the page is drawn, on the English pages only: they are what a
// plain link or an unmatched search leads to. A visitor whose browser prefers
// another language Afar has goes to that version of the page, once; a language
// picked in the menu wins over the browser's. `pages` is this page's address
// in each language, put in by the build. The matching is the phone app's
// (web/src/i18n/locales.ts).
(pages => {
  const isTraditional = tags => !tags.includes("hans") && tags.some(tag => ["hant", "tw", "hk", "mo"].includes(tag));
  const fit = tag => {
    const [language, ...rest] = tag.toLowerCase().split(/[-_]/);
    if (language === "zh") return isTraditional(rest) ? undefined : "zh-CN";
    if (language === "pt") return "pt-BR";
    return pages[language] && language;
  };
  // Someone who came from another page of the site is already reading the language they want.
  if (document.referrer.startsWith(location.origin + "/afar/")) return;
  let chosen;
  try {
    chosen = localStorage.getItem("afar.site.language");
  } catch {}
  const language = pages[chosen] ? chosen : (navigator.languages || [navigator.language]).map(fit).find(Boolean);
  if (language && language !== "en") location.replace(pages[language] + location.search + location.hash);
})(PAGES);
