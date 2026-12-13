const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const nunjucks = require("nunjucks");

const env = nunjucks.configure(path.join(__dirname, "..", "_includes"), { autoescape: true });

test("category details use shared training and contact information without inventing missing values", () => {
  const cat = { name: "Přípravka", shortName: "U11", coach: "Trenér", coachPhone: "+420 123", age: "8–10 let" };
  const contacts = { trainings: [{ team: "Přípravka", day: "Středa", time: "16:30", place: "Hřiště" }] };
  const result = env.render("partials/youth-category-info.njk", { cat, contacts });
  assert.match(result, /8–10 let/);
  assert.match(result, /Středa 16:30 · Hřiště/);
  assert.doesNotMatch(result, /Upřesníme/);
  assert.match(result, /href="tel:\+420 123"/);
  const empty = env.render("partials/youth-category-info.njk", { cat: { name: "Jiné" }, contacts });
  assert.match(empty, /Upřesníme/);
  assert.doesNotMatch(empty, /Středa/);
});
