const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const Immutable = require("immutable");

function setup() {
  const components = [];
  let preview;
  const context = {
    CMS: {
      registerEditorComponent(component) { components.push(component); },
      registerPreviewTemplate(name, component) { assert.equal(name, "news"); preview = component; }
    },
    createClass(spec) { return spec; },
    h(type, props, ...children) { return { type, props, children }; },
    console, Promise
  };
  context.window = context;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "admin", "news-editor.js"), "utf8"), context);
  return { components, preview };
}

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
