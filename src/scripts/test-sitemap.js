const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const nunjucks = require("nunjucks");

test("sitemap excludes administration and includes existing match details with the path prefix", () => {
  const env = new nunjucks.Environment(null, { autoescape: true });
  env.addFilter("url", value => "/club" + value);
  const template = fs.readFileSync(path.join(__dirname, "..", "sitemap.xml.njk"), "utf8");
  const sitemap = env.renderString(template, {
    site: { url: "https://example.test" },
    collections: { all: [
      { url: "/admin/" }, { url: "/admin/README/" }, { url: "/novinky/" }
    ] },
    matchesArray: [
      { team: "muzi", slug: "first" },
      { team: "mladez", category: "dorostenci", slug: "second" },
      { team: "mladez", slug: "missing-category" }
    ]
  });
  assert.doesNotMatch(sitemap, /<loc>[^<]*\/admin\//);
  assert.match(sitemap, /<loc>https:\/\/example\.test\/club\/novinky\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/example\.test\/club\/muzi\/zapasy\/first\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/example\.test\/club\/mladez\/dorostenci\/zapasy\/second\/<\/loc>/);
  assert.doesNotMatch(sitemap, /missing-category/);
});
