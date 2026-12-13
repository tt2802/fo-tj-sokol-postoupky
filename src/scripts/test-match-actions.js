const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const Immutable = require("immutable");

function setup(now) {
  const widgets = {};
  const storage = new Map();
  const context = {
    Immutable,
    CMS: {
      getWidget(name) { return { control: name, preview: null, schema: {} }; },
      registerWidget(name, control) { widgets[name] = control; }
    },
    createClass: spec => spec,
    h: (type, props, ...children) => ({ type, props, children }),
    confirm: () => true,
    location: { hash: "" },
    sessionStorage: {
      getItem: key => storage.get(key) || null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: key => storage.delete(key)
    },
    console: { error() {} },
    Date: now ? class extends Date { constructor(...args) { super(...(args.length ? args : [now])); } } : Date
  };
  context.window = context;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "admin", "match-actions.js"), "utf8"), context);
  return { widgets, context, storage };
}

function instance(widget, props) {
  const result = { ...widget, props, setState(next) { Object.assign(this.state, next); } };
  result.state = widget.getInitialState.call(result);
  return result;
}

test("planned match prepares an editable result without changing existing matches", () => {
  const { widgets, context, storage } = setup();
  const match = { slug: "test", team: "muzi", home: "A", away: "B", date: "2026-02-01", isHome: false, time: "15:30" };
  const upcoming = instance(widgets["upcoming-match-slug"], {
    value: "test", getEntry: () => Immutable.fromJS({ data: { items: [match] } })
  });
  upcoming.startResult();
  assert.equal(context.location.hash, "#/collections/matches/entries/played_matches");
  let updated;
  const played = instance(widgets["played-match-list"], {
    value: Immutable.fromJS([{ slug: "existing", home: "Dřívější" }]),
    onChange: value => { updated = value.toJS(); }
  });
  played.prepare();
  assert.deepEqual(updated, [{ slug: "existing", home: "Dřívější" }, { ...match, relatedUpcoming: "test" }]);
  assert.equal(storage.size, 0);
});

test("duplicate results and ambiguous matches are not created", () => {
  const { widgets, storage } = setup();
  const items = Immutable.fromJS({ data: { items: [{ slug: "test" }, { slug: "test" }] } });
  const upcoming = instance(widgets["upcoming-match-slug"], { value: "test", getEntry: () => items });
  upcoming.startResult();
  assert.match(upcoming.state.error, /jedinečnou/);
  assert.equal(storage.size, 0);
  storage.set("sokol-pending-match-result", JSON.stringify({ slug: "test", relatedUpcoming: "test" }));
  let changed = false;
  const played = instance(widgets["played-match-list"], {
    value: Immutable.fromJS([{ slug: "test" }]), onChange: () => { changed = true; }
  });
  played.prepare();
  assert.equal(changed, false);
  assert.match(played.state.error, /již.*existuje/);
});

test("overdue overview excludes scored matches but includes incomplete results", async () => {
  const { widgets } = setup();
  const items = Immutable.fromJS([
    { slug: "complete", date: "2000-01-01", home: "Hotový", away: "A" },
    { slug: "missing", date: "2000-01-02", home: "Chybí", away: "B" },
    { slug: "draft", date: "2000-01-03", home: "Rozehraný", away: "C" },
    { slug: "future", date: "2999-01-01", home: "Budoucí", away: "D" }
  ]);
  const overview = instance(widgets["upcoming-match-list"], {
    value: items, loadEntry: async () => ({ data: { items: [
      { relatedUpcoming: "complete", homeScore: 0, awayScore: 0 },
      { relatedUpcoming: "draft", homeScore: 2 }
    ] } })
  });
  overview.loadResults();
  await new Promise(resolve => setImmediate(resolve));
  const output = JSON.stringify(overview.render().children[0]);
  assert.match(output, /Chybí/);
  assert.match(output, /Rozehraný/);
  assert.doesNotMatch(output, /Hotový|Budoucí/);
  overview.props.loadEntry = async () => { throw new Error("offline"); };
  overview.loadResults();
  await new Promise(resolve => setImmediate(resolve));
  assert.match(overview.state.error, /offline/);
  assert.equal(overview.state.played, null);
  overview.props.loadEntry = async () => ({ data: { items: [] } });
  overview.loadResults();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(overview.state.error, "");
  assert.ok(overview.state.played);
});

test("overdue times use the current day and time in Prague", () => {
  const { widgets } = setup("2027-02-28T23:30:00Z");
  const overview = instance(widgets["upcoming-match-list"], {
    value: Immutable.fromJS([
      { slug: "old", date: "2027-02-28", home: "Včera" },
      { slug: "before", date: "2027-03-01", time: "0.15", home: "Začal" },
      { slug: "later", date: "2027-03-01", time: "01:00", home: "Později" },
      { slug: "unknown", date: "2027-03-01", home: "Bez času" }
    ])
  });
  overview.state.played = [];
  const output = JSON.stringify(overview.render().children[0]);
  assert.match(output, /Včera/);
  assert.match(output, /Začal/);
  assert.doesNotMatch(output, /Později|Bez času/);
});

test("report shortcut offers existing drafts and never creates one when lookup fails", async () => {
  const { widgets, context, storage } = setup();
  const props = { value: "zapas", getEntry: () => Immutable.fromJS({ data: { items: [{ slug: "zapas" }] } }) };
  const control = instance(widgets["played-match-slug"], props);
  context.SokolFindReports = async () => [{ slug: "report", title: "Report", draft: true }];
  await control.findReports();
  assert.match(JSON.stringify(control.render()), /Report.*koncept/);
  control.openReport("report");
  assert.equal(context.location.hash, "#/collections/news/entries/report");
  context.SokolFindReports = async () => { throw new Error("offline"); };
  await control.findReports();
  assert.match(control.state.error, /offline/);
  assert.equal(control.state.reports, null);
  assert.equal(storage.size, 0);
  context.SokolFindReports = async () => [];
  await control.findReports();
  control.openReport(null);
  assert.equal(context.location.hash, "#/collections/news/new");
  assert.equal(JSON.parse(storage.get("sokol-pending-match-report")).match, "zapas");
});
