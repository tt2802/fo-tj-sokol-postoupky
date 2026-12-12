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
    albums: [{ title: "Album", slug: "stara-adresa", photos: [{ photo: "/one.jpg" }], bulkPhotos: ["/one.jpg", "/two.jpg"] }]
  }) });
  assert.deepEqual(result.toJS(), {
    albums: [{ title: "Album", slug: "stara-adresa", photos: [{ photo: "/one.jpg" }, { photo: "/two.jpg" }] }]
  });
});

test("gallery save creates unique new slugs and rejects HEIC without changing existing slugs", async () => {
  const { preSave } = await setup();
  const pathname = "src/_data/gallery.yml";
  const albums = [
    { title: "Přejmenované album", slug: "stara-adresa", photos: [] },
    { title: "Zápas v Postoupkách", bulkSelect: ["/one.jpg", "/two.jpg"] }
  ];
  const saved = preSave({ entry: entry(pathname, { albums }) }).toJS().albums;
  assert.equal(saved[0].slug, "stara-adresa");
  assert.equal(saved[1].slug, "zapas-v-postoupkach");
  assert.deepEqual(saved[1].photos, [{ photo: "/one.jpg" }, { photo: "/two.jpg" }]);
  assert.throws(() => preSave({ entry: entry(pathname, { albums: [...albums, { title: "Zápas v Postoupkách" }] }) }), /jedinečnou adresu/);
  assert.throws(() => preSave({ entry: entry(pathname, { albums: [{ title: "Foto", cover: "/photo.HEIC" }] }) }), /HEIC\/HEIF/);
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

test("admin imports a complete copied standings table and discards the input on save", async () => {
  const { preSave } = await setup();
  const pathname = "src/_data/league_table.json";
  const table = {
    season: "2026/2027", competition: "9. liga", sourceUrl: "https://www.fotbal.cz/tabulka",
    teams: [{ name: "Postoupky" }, { name: "Koryčany" }, { name: "Bařice" }],
    leagueImport: [
      "#\tKLUB\tZ\tV\tR\tP\tSKÓRE\tB",
      '1.\tKoryčany "B"\t2\t1\t1\t0\t3:2\t4',
      "2. Postoupky 2 0 2 0 3 : 3 2",
      "3. Bařice 2 0 1 1 1:2 -1"
    ].join("\r\n")
  };
  const expectedDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Prague" }).format(new Date());
  for (const draft of [entry(pathname, table), { path: pathname, data: table }]) {
    const saved = preSave({ entry: draft }).toJS();
    assert.equal(saved.sourceUrl, table.sourceUrl);
    assert.equal(saved.verifiedAt, expectedDate);
    assert.equal(saved.leagueImport, undefined);
    assert.deepEqual(saved.teams, [
      { pos: 1, name: 'Koryčany "B"', played: 2, wins: 1, draws: 1, losses: 0, goalsFor: 3, goalsAgainst: 2, points: 4 },
      { pos: 2, name: "Postoupky", played: 2, wins: 0, draws: 2, losses: 0, goalsFor: 3, goalsAgainst: 3, points: 2 },
      { pos: 3, name: "Bařice", played: 2, wins: 0, draws: 1, losses: 1, goalsFor: 1, goalsAgainst: 2, points: -1 }
    ]);
  }
  table.leagueImport = table.leagueImport.split("\r\n").slice(0, 3).join("\r\n");
  assert.throws(() => preSave({ entry: entry(pathname, table) }), /Očekáváno: 3/);
  table.leagueImport = "Neplatná data";
  assert.throws(() => preSave({ entry: entry(pathname, table) }), /nemá očekávané sloupce/);
});

test("admin blocks unsafe saves when dependencies are missing or deletion is cancelled", async () => {
  const { preSave, context } = await setup();
  assert.throws(() => preSave({ entry: entry("src/_data/calendar_events.json", { items: [] }) }), /Uložení zrušeno/);
  context.Immutable = undefined;
  assert.throws(() => preSave({ entry: entry("src/_data/staff.json", { items: [] }) }), /bezpečnému uložení/);
});
