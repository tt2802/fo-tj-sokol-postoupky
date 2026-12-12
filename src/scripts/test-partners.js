const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const nunjucks = require("nunjucks");

const root = path.join(__dirname, "..", "..");
const source = fs.readFileSync(path.join(root, "src", "pages", "partneri.njk"), "utf8");
const env = nunjucks.configure({ autoescape: true });
env.addFilter("url", (value) => value.startsWith("/") ? `/club${value}` : value);

test("partners without links or logos remain readable and linked logos use the path prefix", () => {
  const html = env.renderString(source, { sponsors: { items: [
    { name: "První & partner", logo: "/assets/img/logo.png", url: "https://example.com/" },
    { name: "Druhý partner" }
  ] } });
  assert.match(html, /href="https:\/\/example\.com\/"/);
  assert.match(html, /src="\/club\/assets\/img\/logo\.png"/);
  assert.match(html, /První &amp; partner/);
  assert.match(html, /<div class="partner-card">[\s\S]*Druhý partner[\s\S]*<\/div>/);
  assert.match(html, /partner-card__initial">D</);
});

test("an empty partner list displays an empty state", () => {
  const html = env.renderString(source, { sponsors: { items: [] } });
  assert.match(html, /Zatím tu nejsou uvedeni žádní partneři/);
  assert.doesNotMatch(html, /class="partners-grid"/);
});

test("generated page contains every configured partner and destination", () => {
  const partners = require("../_data/sponsors.json").items;
  const html = fs.readFileSync(path.join(root, "_site", "partneri", "index.html"), "utf8");
  for (const partner of partners) {
    assert.ok(html.includes(partner.name.trim()), partner.name);
    if (partner.url) assert.ok(html.includes(`href="${partner.url.replace(/&/g, "&amp;")}"`), partner.name);
    if (partner.logo) assert.ok(html.includes(`src="${partner.logo}"`), partner.name);
  }
});
