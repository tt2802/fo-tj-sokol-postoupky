const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const head = fs.readFileSync(path.join(__dirname, "..", "_includes", "partials", "head.njk"), "utf8");
const initialScript = head.match(/<script>([\s\S]*?)<\/script>/)[1];
const siteScript = fs.readFileSync(path.join(__dirname, "..", "assets", "js", "site.js"), "utf8");

function openPage(storage) {
  const attributes = {};
  const buttonAttributes = {};
  let onClick;
  const themeButton = {
    setAttribute(name, value) { buttonAttributes[name] = value; },
    addEventListener(name, callback) { if (name === "click") onClick = callback; }
  };
  const context = {
    localStorage: {
      getItem(key) { return storage[key] || null; },
      setItem(key, value) { storage[key] = value; }
    },
    document: {
      documentElement: {
        setAttribute(name, value) { attributes[name] = value; },
        getAttribute(name) { return attributes[name]; }
      },
      querySelector() { return { addEventListener() {} }; },
      querySelectorAll() { return []; },
      getElementById() { return themeButton; },
      addEventListener() {}
    }
  };
  vm.runInNewContext(initialScript, context);
  const initialTheme = attributes["data-theme"];
  vm.runInNewContext(siteScript, context);
  return {
    initialTheme, attributes, buttonAttributes,
    click() { onClick({ stopPropagation() {} }); }
  };
}

test("light is the default even for an invalid saved preference", () => {
  for (const storage of [{}, { theme: "other" }]) {
    const page = openPage(storage);
    assert.equal(page.initialTheme, "light");
    assert.equal(page.attributes["data-theme"], "light");
    assert.equal(page.buttonAttributes["aria-label"], "Přepnout na tmavý režim");
  }
});

test("the selected theme persists across pages and can be changed back", () => {
  const storage = {};
  const firstPage = openPage(storage);
  firstPage.click();
  assert.equal(firstPage.attributes["data-theme"], "dark");
  assert.equal(storage.theme, "dark");
  const nextPage = openPage(storage);
  assert.equal(nextPage.initialTheme, "dark");
  assert.equal(nextPage.buttonAttributes["aria-label"], "Přepnout na světlý režim");
  nextPage.click();
  assert.equal(storage.theme, "light");
  assert.equal(openPage(storage).initialTheme, "light");
});
