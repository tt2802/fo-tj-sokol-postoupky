const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const Immutable = require("immutable");

async function setup() {
  const handlers = {};
  let boot;
  const data = {
    "players.json": { men: [{ name: "Původní jméno", number: 7 }], youth: {} },
    "calendar_events.json": { items: [{ title: "Akce" }] }
  };
  const context = {
    Immutable,
    console: { log() {}, warn() {} },
    location: { pathname: "/admin/" },
    localStorage: { getItem() { return null; }, setItem() {} },
    document: {
      readyState: "loading",
      addEventListener(name, callback) { if (name === "DOMContentLoaded") boot = callback; }
    },
    CMS: {
      registerWidget() {},
      registerEventListener(event) { handlers[event.name] = event.handler; },
      init() {}
    },
    createClass(spec) { return spec; },
    h() {},
    fetch(url) {
      const key = Object.keys(data).find((name) => url.includes(name));
      return Promise.resolve({ ok: true, json: () => Promise.resolve(data[key] || { items: [] }) });
    },
    confirm() { return false; },
    dispatchEvent() {},
    setInterval,
    clearInterval
  };
  context.window = context;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "admin", "autofill-plugin.js"), "utf8"), context);
  boot();
  await new Promise((resolve) => setImmediate(resolve));
  return { context, preSave: handlers.preSave };
}

function entry(pathname, data) {
  return Immutable.fromJS({ path: pathname, slug: "test", data });
}

test("admin save keeps clean data and preserves renamed player aliases", async () => {
  const { preSave } = await setup();
  const result = preSave({ entry: entry("src/_data/players.json", {
    men: [{ name: "Nové jméno", number: 7 }], youth: {}
  }) });
  assert.deepEqual(result.toJS(), {
    men: [{ name: "Nové jméno", number: 7, aliases: ["Původní jméno"] }], youth: {}
  });
  const staff = preSave({ entry: entry("src/_data/staff.json", { items: [{ name: "Trenér" }] }) });
  assert.deepEqual(staff.toJS(), { items: [{ name: "Trenér" }] });
});

test("admin gallery save merges selected photos without duplicates", async () => {
  const { preSave } = await setup();
  const result = preSave({ entry: entry("src/_data/gallery.yml", {
    albums: [{ name: "Album", photos: [{ photo: "/one.jpg" }], bulkPhotos: ["/one.jpg", "/two.jpg"] }]
  }) });
  assert.deepEqual(result.toJS(), {
    albums: [{ name: "Album", photos: [{ photo: "/one.jpg" }, { photo: "/two.jpg" }] }]
  });
});

test("admin preserves standings metadata and explicitly entered values", async () => {
  const { preSave } = await setup();
  const table = {
    season: "2026/2027", competition: "9. liga", sourceUrl: "https://www.fotbal.cz/tabulka",
    verifiedAt: "2026-12-12",
    teams: [{ pos: 1, name: "Postoupky", played: 2, wins: 1, draws: 0, losses: 1, goalsFor: 3, goalsAgainst: 2, points: 4 }]
  };
  assert.deepEqual(preSave({ entry: entry("src/_data/league_table.json", table) }).toJS(), table);
  table.verifiedAt = "";
  assert.deepEqual(preSave({ entry: entry("src/_data/league_table.json", table) }).toJS(), table);
});

test("admin blocks unsafe saves when dependencies are missing or deletion is cancelled", async () => {
  const { preSave, context } = await setup();
  assert.throws(() => preSave({ entry: entry("src/_data/calendar_events.json", { items: [] }) }), /Uložení zrušeno/);
  context.Immutable = undefined;
  assert.throws(() => preSave({ entry: entry("src/_data/staff.json", { items: [] }) }), /bezpečnému uložení/);
});
