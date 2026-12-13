const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

test("chat loads the latest 30 and requests older messages only on demand", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "pages", "diskuze.njk"), "utf8");
  const script = html.match(/<script>\s*([\s\S]*?)<\/script>/)[1]
    .replace("{{ firebase | dump | safe }}", '{"apiKey":"test"}');
  const elements = {};
  function element(id) {
    return elements[id] || (elements[id] = {
      style: {}, hidden: false, value: "", scrollHeight: 100, scrollTop: 0,
      addEventListener(type, fn) { this[type] = fn; },
      querySelectorAll() { return []; }, appendChild() {}, focus() {}
    });
  }
  const limits = [];
  let success, failure, authChange;
  const query = {
    orderBy(field, direction) {
      assert.equal(field, "createdAt");
      assert.equal(direction, "asc");
      return this;
    },
    limitToLast(limit) { limits.push(limit); return this; },
    onSnapshot(ok, fail) { success = ok; failure = fail; return () => {}; }
  };
  const auth = {
    setPersistence: () => Promise.resolve(),
    getRedirectResult: () => Promise.resolve(null),
    onAuthStateChanged(fn) { authChange = fn; }
  };
  function authFactory() { return auth; }
  authFactory.GoogleAuthProvider = function () { this.setCustomParameters = () => {}; };
  authFactory.Auth = { Persistence: { LOCAL: "local" } };
  vm.runInNewContext(script, {
    firebase: { apps: [{}], auth: authFactory, firestore: () => ({ collection: () => query }) },
    document: { getElementById: element, createElement: () => ({}) },
    console: { error() {}, warn() {} }
  });
  authChange({ uid: "u" });
  assert.deepEqual(limits, [30]);
  success({ size: 30, forEach() {} });
  assert.equal(element("chatLoadOlder").hidden, false);
  element("chatLoadOlder").click();
  assert.deepEqual(limits, [30, 60]);
  failure({ code: "unavailable" });
  assert.equal(element("chatLoadError").hidden, false);
  element("chatLoadOlder").click();
  assert.deepEqual(limits, [30, 60, 60]);
  success({ size: 42, forEach() {} });
  assert.equal(element("chatLoadOlder").hidden, true);
  authChange(null);
  assert.equal(element("chatLoadOlder").hidden, true);
});
