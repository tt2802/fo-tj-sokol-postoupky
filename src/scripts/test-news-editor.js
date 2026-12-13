const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const Immutable = require("immutable");

function setup() {
  const components = [];
  const widgets = {};
  const listeners = new Set();
  let preview;
  const context = {
    CMS: {
      getWidget(name) { return { control: name, preview: name + "-preview", schema: {} }; },
      registerWidget(name, control) { widgets[name] = control; },
      registerEditorComponent(component) { components.push(component); },
      registerPreviewTemplate(name, component) { assert.equal(name, "news"); preview = component; }
    },
    createClass(spec) { return spec; },
    h(type, props, ...children) { return { type, props, children }; },
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options.detail; } },
    addEventListener(name, callback) { if (name === "sokol-news-type") listeners.add(callback); },
    removeEventListener(name, callback) { listeners.delete(callback); },
    dispatchEvent(event) { listeners.forEach(callback => callback(event)); },
    console, Promise
  };
  context.window = context;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "admin", "news-editor.js"), "utf8"), context);
  return { components, preview, widgets, context };
}

test("new report prefills only an empty new article", () => {
  const { widgets, context } = setup();
  let pending = JSON.stringify({ match: "zapas" });
  let patch;
  const alerts = [];
  context.location = { hash: "#/collections/news/new" };
  context.sessionStorage = { getItem: () => pending, removeItem: () => { pending = null; } };
  context.alert = message => alerts.push(message);
  context.CMS.editor = {
    getCurrentEntry: () => ({ collection: "news", newRecord: true, data: {} }),
    applyFieldPatch: fields => { patch = fields; return { rejected: [] }; }
  };
  const widget = widgets["news-article-type"];
  const control = { notify() {} };
  widget.prefillReport.call(control);
  assert.deepEqual(JSON.parse(JSON.stringify(patch)), [
    { path: "articleType", value: "report" }, { path: "match", value: "zapas" }
  ]);
  assert.equal(pending, null);
  pending = JSON.stringify({ match: "zapas" });
  context.CMS.editor.getCurrentEntry = () => ({ collection: "news", newRecord: true, data: { body: "Rozepsáno" } });
  patch = null;
  const originalError = context.console.error;
  context.console.error = () => {};
  try { widget.prefillReport.call(control); } finally { context.console.error = originalError; }
  assert.equal(patch, null);
  assert.match(alerts[0], /Rozepsaná/);
});

test("news fields follow the selected type without changing draft contents", () => {
  const { widgets } = setup();
  let changes = 0;
  const data = { articleType: "news", body: "Rozepsaný text", thumbnail: "/foto.jpg", match: "zapas", eventDate: "2026-12-12" };
  const props = { entry: Immutable.fromJS({ data }), value: "zapas", onChange() { changes++; } };
  const report = widgets["news-report-match"];
  const invitation = widgets["news-invitation-date"];
  const makeInstance = widget => {
    const instance = { props, state: widget.getInitialState.call({ props }), setState(next) { Object.assign(this.state, next); } };
    instance.onTypeChange = widget.onTypeChange.bind(instance);
    widget.componentDidMount.call(instance);
    return instance;
  };
  const reportInstance = makeInstance(report);
  const invitationInstance = makeInstance(invitation);
  const typeWidget = widgets["news-article-type"];
  const typeInstance = { props: { onChange(value) { props.entry = props.entry.setIn(["data", "articleType"], value); } } };
  typeInstance.notify = typeWidget.notify.bind(typeInstance);
  const changeType = typeWidget.render.call(typeInstance).props.onChange;
  assert.equal(report.render.call(reportInstance).props["data-news-field-hidden"], "");
  assert.equal(invitation.render.call(invitationInstance).props["data-news-field-hidden"], "");
  changeType("report");
  assert.equal(report.render.call(reportInstance).children[0].type, "relation");
  assert.equal(invitation.render.call(invitationInstance).props["data-news-field-hidden"], "");
  changeType("invitation");
  assert.equal(invitation.render.call(invitationInstance).type, "datetime");
  assert.equal(report.render.call(reportInstance).props["data-news-field-hidden"], "");
  assert.equal(props.entry.getIn(["data", "body"]), data.body);
  assert.equal(props.entry.getIn(["data", "thumbnail"]), data.thumbnail);
  assert.equal(props.entry.getIn(["data", "match"]), data.match);
  assert.equal(changes, 0);
});

test("article outlines round-trip edited text without replacing it", () => {
  const { components } = setup();
  assert.equal(components.length, 3);
  for (const component of components) {
    assert.equal(component.pattern.multiline, false);
    const text = "Rozepsaný text\n\nDalší odstavec";
    const markdown = component.toBlock({ text });
    const match = markdown.match(component.pattern);
    assert.ok(match);
    assert.equal(("předchozí text\n" + markdown).match(component.pattern), null);
    assert.equal(component.fromBlock(match).text, text);
  }
});

test("article preview uses the album cover and selected match", () => {
  const { preview } = setup();
  const instance = {
    state: {
      albums: [{ slug: "album", cover: "/cover.jpg" }],
      matches: [{ slug: "match", home: "Postoupky", away: "Soupeř", homeScore: 2, awayScore: 1, date: "2026-12-12" }],
      loadError: false
    },
    props: {
      entry: Immutable.fromJS({ data: { title: "Test", album: "album", match: "match", articleType: "report" } }),
      getAsset: (url) => url,
      widgetFor: () => "Obsah"
    }
  };
  const rendered = JSON.stringify(preview.render.call(instance));
  assert.match(rendered, /\/cover\.jpg/);
  assert.match(rendered, /Postoupky/);
  assert.match(rendered, /2:1/);
});
