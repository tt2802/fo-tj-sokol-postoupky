const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const nunjucks = require("nunjucks");
const yaml = require("js-yaml");

const root = path.join(__dirname, "..", "..");
const env = nunjucks.configure(path.join(root, "src", "_includes"), { autoescape: true });

test("contact links retain their actions, labels and escaped values", () => {
  const template = '{% from "partials/contact-link.njk" import contactLink %}{{ contactLink(type, value) }}';
  const phone = env.renderString(template, { type: "phone", value: "+420 123 456 789" });
  const email = env.renderString(template, { type: "email", value: "name+club@example.com" });
  assert.match(phone, /href="tel:\+420 123 456 789"/);
  assert.match(phone, />Telefon</);
  assert.match(email, /href="mailto:name\+club@example\.com"/);
  assert.match(email, />E-mail</);
  assert.match(env.renderString(template, { type: "email", value: 'a"b@example.com' }), /a&quot;b@example\.com/);
});

test("generated contact, recruitment and men's team pages retain contact links", () => {
  const contacts = yaml.load(fs.readFileSync(path.join(root, "src", "_data", "contacts.yml"), "utf8"));
  const recruitment = require("../_data/nabor_content.json");
  const staff = require("../_data/staff.json");
  const board = require("../_data/executive_board.json");
  const cases = [
    ["kontakty", contacts.people],
    ["nabor", [{ phone: recruitment.contactPhone, email: recruitment.contactEmail }]],
    ["muzi/tym", [...staff.items, ...board.items]]
  ];
  for (const [page, people] of cases) {
    const html = fs.readFileSync(path.join(root, "_site", ...page.split("/"), "index.html"), "utf8");
    for (const person of people) {
      for (const [field, protocol] of [["phone", "tel"], ["email", "mailto"]]) {
        if (person[field]) assert.ok(html.includes(`href="${protocol}:${person[field]}"`), `${page}: ${field}`);
      }
    }
  }
});
