const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const Immutable = require("immutable");

async function setup() {
  const handlers = {};
  const widgets = {};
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
      registerWidget(name, control) { widgets[name] = control; },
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
  return { context, widgets, preSave: handlers.preSave };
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

test("saving a result rejects repeated lineup players without discarding them", async () => {
  const { preSave } = await setup();
  const pathname = "src/_data/played_matches.json";
  const match = { slug: "test", lineup: [{ player: "Jan Novák" }, { player: "jan novak" }] };
  assert.throws(() => preSave({ entry: entry(pathname, { items: [match] }) }), /vícekrát/);
  assert.throws(() => preSave({ entry: { path: pathname, data: { items: [match] } } }), /vícekrát/);
});

test("previous lineup uses the latest earlier match of the same team without saving it", async () => {
  const { context, widgets } = await setup();
  const scope = {
    textContent: "Domácí Hosté",
    querySelectorAll: () => [{
      textContent: "Slug (URL)",
      parentElement: { querySelector: () => ({ value: "current" }) }
    }]
  };
  context.document.getElementById = () => ({ parentElement: scope });
  const matches = [
    { slug: "old", team: "mladez", category: "skolicka", date: "2026-01-01", lineup: [{ player: "Starší" }] },
    { slug: "other", team: "mladez", category: "starsi-zaci", date: "2026-01-03", lineup: [{ player: "Jiný tým" }] },
    { slug: "last", team: "mladez", category: "skolicka", date: "2026-01-02", lineup: [{ player: "Poslední" }] },
    { slug: "current", team: "mladez", category: "skolicka", date: "2026-01-04" },
    { slug: "future", team: "mladez", category: "skolicka", date: "2026-01-05", lineup: [{ player: "Budoucí" }] }
  ];
  let selected;
  const picker = {
    ...widgets["lineup-picker"],
    props: { forID: "lineup", value: null, getEntry: () => entry("src/_data/played_matches.json", { items: matches }),
      onChange: value => { selected = value; } },
    state: {},
    setState(next) { Object.assign(this.state, next); }
  };
  picker.handlePreviousLineup();
  assert.deepEqual(JSON.parse(JSON.stringify(selected)), [{ player: "Poslední" }]);
  assert.equal(picker.state.lineupError, "");
  picker.props.value = Immutable.fromJS([{ player: "Zadaný" }]);
  selected = undefined;
  picker.handlePreviousLineup();
  assert.equal(selected, undefined);
});

test("gallery save applies the selected cover while preserving existing captions", async () => {
  const { preSave } = await setup();
  const result = preSave({ entry: entry("src/_data/gallery.yml", {
    albums: [{
      title: "Album", slug: "stara-adresa", cover: "/old.jpg",
      photos: [{ photo: "/one.jpg", caption: "Původní popisek" }],
      bulkSelect: ["/one.jpg", { photo: "/two.jpg", galleryCover: true }]
    }]
  }) });
  assert.deepEqual(result.toJS(), {
    albums: [{
      title: "Album", slug: "stara-adresa", cover: "/two.jpg",
      photos: [{ photo: "/one.jpg", caption: "Původní popisek" }, { photo: "/two.jpg" }]
    }]
  });
});

test("local match to report scenario preserves links, photos and the chosen cover", async () => {
  const { context, widgets, preSave } = await setup();
  const session = new Map();
  context.CMS.getWidget = () => ({ control: "base" });
  context.sessionStorage = {
    getItem: key => session.get(key) || null,
    setItem: (key, value) => session.set(key, value),
    removeItem: key => session.delete(key)
  };
  context.confirm = () => true;
  context.h = (type, props, ...children) => ({ type, props, children });
  context.URL = { createObjectURL: file => "blob:" + file.name, revokeObjectURL() {} };
  context.document.createElement = () => ({ webkitdirectory: false });
  context.console.error = () => {};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "admin", "match-actions.js"), "utf8"), context);
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "admin", "gallery-folder.js"), "utf8"), context);
  const make = (name, props) => {
    const widget = widgets[name];
    const item = { ...widget, props, setState(next) { Object.assign(this.state, typeof next === "function" ? next(this.state) : next); } };
    item.state = widget.getInitialState.call(item);
    return item;
  };
  const planned = { slug: "test-zapas", team: "muzi", season: "2026/2027", home: "Postoupky", away: "Soupeř", date: "2026-12-10" };
  const upcoming = make("upcoming-match-slug", {
    value: planned.slug, getEntry: () => entry("src/_data/upcoming_matches.json", { items: [planned] })
  });
  upcoming.startResult();
  let matches;
  const played = make("played-match-list", {
    value: Immutable.fromJS([]), onChange: value => { matches = value.toJS(); }
  });
  played.prepare();
  matches[0].homeScore = 2;
  matches[0].awayScore = 1;
  const savedMatches = preSave({ entry: entry("src/_data/played_matches.json", { items: matches }) }).toJS().items;
  assert.equal(savedMatches[0].relatedUpcoming, planned.slug);

  const media = [];
  let selection = [];
  const gallery = make("gallery-folder", {
    config: { media_folder: "src/assets/img/uploads", public_folder: "/assets/img/uploads" },
    field: {}, value: [], onPersistMedia: async file => {
      media.push(file.name);
      return { type: "ADD_DRAFT_ENTRY_MEDIA_FILE", payload: { path: "src/assets/img/uploads/" + file.name } };
    },
    onChange: value => { selection = value; gallery.props.value = value; }
  });
  gallery.selectPhotos({ target: { files: [{ name: "one.jpg" }, { name: "two.jpg" }], value: "" } });
  gallery.state.coverPreview = "blob:two.jpg";
  await gallery.uploadPending();
  assert.deepEqual(media, ["one.jpg", "two.jpg"]);
  const albums = preSave({ entry: entry("src/_data/gallery.yml", {
    albums: [{ title: "Testovací album", slug: "test-album", match: planned.slug, bulkSelect: selection }]
  }) }).toJS().albums;
  assert.equal(albums[0].cover, "/assets/img/uploads/two.jpg");
  assert.equal(albums[0].photos.length, 2);

  const draft = { title: "Testovací report", articleType: "report", match: planned.slug, album: albums[0].slug };
  let preview;
  context.CMS.registerEditorComponent = () => {};
  context.CMS.registerPreviewTemplate = (name, control) => { if (name === "news") preview = control; };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "admin", "news-editor.js"), "utf8"), context);
  const previewHtml = JSON.stringify(preview.render.call({
    props: { entry: Immutable.fromJS({ data: draft }), getAsset: value => value, widgetFor: () => "Text reportu" },
    state: { albums, matches: savedMatches, loadError: false }
  }));
  assert.match(previewHtml, /2:1/);
  assert.match(previewHtml, /two\.jpg/);
  const MatchDetail = require("../muzi-match-detail.11ty.js");
  const html = new MatchDetail().render({
    match: savedMatches[0], collections: { news: [{ url: "/novinky/test-report/", data: draft }] },
    galleryComputed: { albums }
  });
  assert.match(html, /\/novinky\/test-report\//);
  assert.match(html, /\/galerie\/test-album\//);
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
