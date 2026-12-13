// Tells the search engines that share IndexNow (Bing, Yandex, Naver, Seznam and
// others) about the pages changed most recently. Google does not take part: it
// reads the sitemap added in Search Console. Run it once the new pages are live.
//
//   pnpm --filter @afar/site notify         pages with the newest date in the live sitemap
//   pnpm --filter @afar/site notify --all   every page
import { absolute, INDEXNOW_KEY, ORIGIN } from "../src/config.mjs";

const keyLocation = absolute(`/${INDEXNOW_KEY}.txt`);
const key = await fetch(keyLocation);
if (!key.ok || (await key.text()).trim() !== INDEXNOW_KEY) throw new Error(`${keyLocation} is not live yet`);

const sitemap = await (await fetch(absolute("/sitemap.xml"))).text();
const pages = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>\s*<lastmod>([^<]+)</g)].map(([, url, date]) => ({ url, date }));
const newest = pages.map(page => page.date).sort().at(-1);
const urlList = pages.filter(page => process.argv.includes("--all") || page.date === newest).map(page => page.url);

const answer = await fetch("https://api.indexnow.org/indexnow", {
  method: "POST",
  headers: { "content-type": "application/json; charset=utf-8" },
  body: JSON.stringify({ host: new URL(ORIGIN).host, key: INDEXNOW_KEY, keyLocation, urlList }),
});
// 200 and 202 both mean the list was taken.
console.log(`${urlList.length} pages sent, answer ${answer.status} ${answer.statusText}`);
if (!answer.ok) process.exitCode = 1;
