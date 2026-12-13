import { expect, it } from "vitest"
import { listedOrigin } from "./cors"
import { escapeHtml, homePage } from "./home"

it("links the first plain app origin and leaves the link out when none is set", () => {
  expect(homePage("https://phone.example, https://second.example")).toContain('<a href="https://phone.example">')
  expect(homePage("*, https://phone.example/path, https://second.example")).toContain('<a href="https://second.example">')
  for (const configured of [undefined, "", " , ", '"><b>x</b>', "https://phone.example/"]) {
    const page = homePage(configured)
    expect(page, String(configured)).not.toContain("<a ")
    expect(page).toContain("<p>This is an Afar relay. It is working.</p>")
  }
})

it("takes only an origin whose host has hostname characters, and escapes what goes into the page", () => {
  for (const origin of ['https://a"b.example', "https://a'b.example", "https://a&b.example", "https://a{b}.example", "https://a(b).example"]) {
    expect(listedOrigin(origin, origin), origin).toBe(false)
    expect(homePage(origin), origin).not.toContain("<a ")
  }
  for (const origin of ["https://phone.example", "http://127.0.0.1:5174", "https://xn--fsq.example", "http://[::1]:5174"]) {
    expect(listedOrigin(origin, origin), origin).toBe(true)
  }
  expect(escapeHtml(`<a href="x" title='y'>&</a>`)).toBe("&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;")
})
