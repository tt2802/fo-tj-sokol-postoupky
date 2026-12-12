const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const output = process.env.SITE_OUTPUT || path.join(__dirname, "..", "..", "_site");
const prefix = (process.env.ELEVENTY_PATH_PREFIX || "/").replace(/\/$/, "");
const teams = [
  "muzi", "mladez/dorostenci", "mladez/dorostenky-d19", "mladez/mlads-zaci-b",
  "mladez/mlads-zaci", "mladez/starsi-zaci", "mladez/skolicka"
];

test("team navigation links to the correct match and roster pages", () => {
  for (const team of teams) {
    const html = fs.readFileSync(path.join(output, ...team.split("/"), "index.html"), "utf8");
    for (const destination of ["zapasy", "tym"]) {
      const url = `${prefix}/${team}/${destination}/`;
      assert.ok(html.includes(`href="${url}" class="card-link page-nav-card"`), url);
      assert.ok(fs.existsSync(path.join(output, ...team.split("/"), destination, "index.html")), url);
    }
  }
});
