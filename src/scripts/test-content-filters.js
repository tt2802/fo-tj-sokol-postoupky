const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

test("team and content-type filters combine and report an empty result", () => {
  const team = { value: "", addEventListener(_, fn) { this.change = fn; } };
  const type = { value: "", addEventListener(_, fn) { this.change = fn; } };
  const empty = { hidden: true };
  const items = [
    { dataset: { team: "muzi", type: "report" } },
    { dataset: { team: "mladez", type: "report" } },
    { dataset: { team: "muzi", type: "news" } }
  ];
  const filters = {
    hidden: true,
    querySelector(selector) {
      return { "[data-filter-team]": team, "[data-filter-type]": type, "[data-filter-empty]": empty }[selector];
    }
  };
  const document = {
    querySelector: () => filters,
    querySelectorAll: () => items
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "assets", "js", "content-filters.js"), "utf8"), { document });
  assert.equal(filters.hidden, false);
  team.value = "muzi";
  type.value = "report";
  team.change();
  assert.deepEqual(items.map(item => item.hidden), [false, true, true]);
  type.value = "invitation";
  type.change();
  assert.equal(empty.hidden, false);
  team.value = "";
  type.value = "";
  team.change();
  assert.deepEqual(items.map(item => item.hidden), [false, false, false]);
});
