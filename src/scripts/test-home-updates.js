const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const nunjucks = require("nunjucks");

const source = fs.readFileSync(path.join(__dirname, "..", "index.njk"), "utf8");
const section = source.match(/<section class="hero">[\s\S]*?<\/section>/)[0] +
  source.match(/<section class="section home-updates"[\s\S]*?<\/section>/)[0];
const env = nunjucks.configure(path.join(__dirname, "..", "_includes"), { autoescape: true });
env.addFilter("url", (value) => `/club${value}`);
env.addFilter("czDate", (value) => value);

function render(news, matchesComputed) {
  return env.renderString('{% from "partials/match-url.njk" import matchUrl, matchLinkLabel %}' + section, {
    collections: { news },
    matchesComputed
  });
}

test("home updates show useful fallbacks when there are no news or matches", () => {
  const html = render([], { nextMatch: null, lastResult: null });
  assert.match(html, /Zatím tu nejsou žádné novinky/);
  assert.match(html, /Další zápas zatím není vypsaný/);
  assert.match(html, /Zatím nemáme zapsaný žádný výsledek/);
  assert.equal((html.match(/Nejbližší zápas/g) || []).length, 1);
  assert.equal((html.match(/Poslední výsledek/g) || []).length, 1);
  assert.match(html, /href="\/club\/muzi\/zapasy\/"/);
  assert.match(html, /href="\/club\/novinky\/"/);
});

test("home updates link news, match details and live stream", () => {
  const html = render(
    [{ url: "/novinky/test/", date: "2026-01-01", data: { title: "Klubová novinka", excerpt: "Zpráva" } }],
    {
      nextMatch: { team: "mladez", category: "skolicka", slug: "pristi", home: "Domácí", away: "Hosté", _dateStr: "2026-01-02", liveUrl: "https://example.com/live" },
      lastResult: { team: "muzi", slug: "odehrany", home: "Domácí", away: "Hosté", homeScore: 2, awayScore: 1, _dateStr: "2026-01-01" }
    }
  );
  assert.match(html, /href="\/club\/novinky\/test\/"/);
  assert.match(html, /href="\/club\/mladez\/skolicka\/zapasy\/pristi\/"/);
  assert.match(html, /href="https:\/\/example\.com\/live"/);
  assert.match(html, /href="\/club\/muzi\/zapasy\/odehrany\/"/);
  assert.match(html, />2 : 1</);
});
