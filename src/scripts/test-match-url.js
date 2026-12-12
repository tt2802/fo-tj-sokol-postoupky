const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const nunjucks = require("nunjucks");

const env = nunjucks.configure(path.join(__dirname, "..", "_includes"), { autoescape: true });
env.addFilter("url", (value) => `/prefix${value}`);

function matchUrl(match) {
  return env.renderString('{% from "partials/match-url.njk" import matchUrl %}{{ matchUrl(match) }}', { match });
}

function matchLinkLabel(match) {
  return env.renderString('{% from "partials/match-url.njk" import matchLinkLabel %}{{ matchLinkLabel(match) }}', { match });
}

test("match links use the generated detail for men and youth", () => {
  assert.equal(matchUrl({ team: "muzi", slug: "domaci-hoste" }), "/prefix/muzi/zapasy/domaci-hoste/");
  assert.equal(matchUrl({ team: "mladez", category: "skolicka", slug: "domaci-hoste" }), "/prefix/mladez/skolicka/zapasy/domaci-hoste/");
  assert.equal(matchLinkLabel({ team: "muzi", slug: "domaci-hoste" }), "Detail zápasu");
});

test("match links fall back to a real listing when detail data is missing", () => {
  assert.equal(matchUrl(null), "/prefix/muzi/zapasy/");
  assert.equal(matchUrl({ team: "muzi" }), "/prefix/muzi/zapasy/");
  assert.equal(matchUrl({ team: "mladez", slug: "domaci-hoste" }), "/prefix/mladez/");
  assert.equal(matchUrl({ team: "mladez", category: "skolicka" }), "/prefix/mladez/");
  assert.equal(matchLinkLabel({ team: "mladez", slug: "domaci-hoste" }), "Přejít na zápasy");
  assert.equal(matchLinkLabel(null), "Přejít na zápasy");
});
