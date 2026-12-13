const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const Immutable = require("immutable");

test("roster search filters names and numbers without altering the underlying list", () => {
  let widget;
  const context = {
    CMS: { getWidget: () => ({ control: "list" }), registerWidget: (_, control) => { widget = control; } },
    createClass: value => value,
    h() {}
  };
  context.window = context;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "admin", "roster-editor.js"), "utf8"), context);
  const nodes = [0, 1].map(() => ({ hidden: false, style: {}, parentElement: { closest: () => null } }));
  const players = Immutable.fromJS([{ name: "Jan Novák", number: 7 }, { name: "Pavel", number: 22 }]);
  const picker = {
    ...widget, props: { value: players }, root: { querySelectorAll: () => nodes },
    status: {}, state: { query: "novak", error: "" },
    setState(next) { Object.assign(this.state, next); }
  };
  picker.applyFilter();
  assert.deepEqual(nodes.map(node => node.hidden), [false, true]);
  picker.state.query = "22";
  picker.applyFilter();
  assert.deepEqual(nodes.map(node => node.hidden), [true, false]);
  assert.equal(picker.status.textContent, "Nalezeno hráčů: 1");
  assert.equal(picker.props.value, players);
  picker.root.querySelectorAll = () => [nodes[0]];
  picker.applyFilter();
  assert.match(picker.state.error, /bezpečně filtrovat/);
  assert.equal(nodes[0].hidden, false);
});
