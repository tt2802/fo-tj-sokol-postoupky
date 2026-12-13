const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

test("partner link check opens valid addresses and rejects unsafe ones", () => {
  let widget;
  const opened = [];
  const context = {
    URL,
    CMS: {
      getWidget: () => ({ control: "string" }),
      registerWidget: (name, control) => { assert.equal(name, "partner-url"); widget = control; }
    },
    createClass: spec => spec,
    h: (type, props, ...children) => ({ type, props, children }),
    open: (...args) => opened.push(args)
  };
  context.window = context;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "admin", "partner-editor.js"), "utf8"), context);
  const control = { props: { value: "https://example.com/partner" }, state: {},
    setState(next) { Object.assign(this.state, next); } };
  widget.checkLink.call(control);
  assert.deepEqual(opened[0], ["https://example.com/partner", "_blank", "noopener,noreferrer"]);
  for (const value of ["javascript:alert(1)", "https://user:pass@example.com/", "https://bad host/"]) {
    control.props.value = value;
    widget.checkLink.call(control);
    assert.match(control.state.error, /Zadejte/);
  }
  assert.equal(opened.length, 1);
});
