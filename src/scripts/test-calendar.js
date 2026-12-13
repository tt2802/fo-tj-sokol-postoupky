const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

test("calendar excludes upcoming matches linked to an already played result", () => {
  const module = { exports: {} };
  const payloads = {
    "./calendar_events.json": { items: [] },
    "./upcoming_matches.json": { items: [
      { slug: "planned", date: "2027-01-01", home: "A", away: "B" },
      { slug: "other", date: "2027-01-02", home: "C", away: "D" }
    ] },
    "./played_matches.json": { items: [{ slug: "different-result", relatedUpcoming: "planned" }] }
  };
  const context = {
    module,
    require(name) {
      if (payloads[name]) return payloads[name];
      if (name === "./adminPayload.js") return require("../_data/adminPayload.js");
      return require(name);
    }
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "_data", "calendarComputed.js"), "utf8"), context);
  const calendar = module.exports();
  assert.deepEqual(Array.from(calendar.allEvents, event => event.title), ["C vs D"]);
});
