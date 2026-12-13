const test = require("node:test");
const assert = require("node:assert/strict");
const relatedMatchLinks = require("../_includes/match-related.cjs");
const MenDetail = require("../muzi-match-detail.11ty.js");
const YouthDetail = require("../mladez-match-detail.11ty.js");

test("match pages link published reports and directly or indirectly associated albums", () => {
  const data = {
    match: { slug: "zapas", team: "muzi", category: "skolicka", home: "A", away: "B", date: "2026-01-01" },
    collections: { news: [
      { url: "/novinky/report/", data: { title: "Report & výsledek", articleType: "report", match: "zapas", album: "prvni" } },
      { url: "/novinky/jina/", data: { title: "Jiné", articleType: "news", match: "zapas" } }
    ] },
    galleryComputed: { albums: [
      { slug: "prvni", title: "První" },
      { slug: "druhy album", title: "Druhé", match: "zapas" },
      { slug: "jine", title: "Jiné", match: "jiny" }
    ] }
  };
  for (const Detail of [MenDetail, YouthDetail]) {
    const html = new Detail().render(data);
    assert.match(html, /href="\/novinky\/report\/"/);
    assert.match(html, /Report &amp; výsledek/);
    assert.match(html, /href="\/galerie\/prvni\/"/);
    assert.match(html, /href="\/galerie\/druhy%20album\/"/);
    assert.doesNotMatch(html, /\/novinky\/jina\/|\/galerie\/jine\//);
  }
});

test("match links respect the deployment prefix and omit absent links", () => {
  assert.equal(relatedMatchLinks({ slug: "x" }, [], [], "/club/"), "");
  const html = relatedMatchLinks({ slug: "x" }, [
    { url: "/novinky/report/", data: { articleType: "report", match: "x", title: "Report" } }
  ], [{ slug: "album", title: "Album", match: "x" }], "/club/");
  assert.match(html, /href="\/club\/novinky\/report\/"/);
  assert.match(html, /href="\/club\/galerie\/album\/"/);
});
