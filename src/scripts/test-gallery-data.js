const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const yaml = require("js-yaml");

test("gallery combines bulk photos with existing captions without changing the album address", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "_data", "galleryComputed.js"), "utf8");
  const data = `albums:
  - title: Zápas
    slug: puvodni-adresa
    photos:
      - photo: /assets/img/uploads/one.jpg
        caption: Původní popisek
    bulkSelect:
      - /assets/img/uploads/one.jpg
      - /assets/img/uploads/two.jpg
`;
  const module = { exports: {} };
  const load = vm.runInNewContext("(function (require, module, __dirname) {\n" + source + "\n})", { console });
  load(function (name) {
      if (name === "fs") return { existsSync: () => true, readFileSync: () => data };
      if (name === "path") return path;
      if (name === "js-yaml") return yaml;
      throw new Error("Unexpected module: " + name);
  }, module, ".");
  const album = module.exports.albums[0];
  assert.equal(album.slug, "puvodni-adresa");
  assert.equal(album.photos.length, 2);
  assert.equal(album.photos[0].caption, "Původní popisek");
  assert.equal(album.photos[1].photo, "/assets/img/uploads/two.jpg");
});
