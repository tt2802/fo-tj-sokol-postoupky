const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const getProfiles = require("../_data/playerProfiles.js");
const getStats = require("../_data/playerStatsComputed.js");

const output = process.env.SITE_OUTPUT || path.join(__dirname, "..", "..", "_site");
const prefix = (process.env.ELEVENTY_PATH_PREFIX || "/").replace(/\/$/, "");
const profiles = getProfiles();

function readPage(url) {
  return fs.readFileSync(path.join(output, ...url.split("/").filter(Boolean), "index.html"), "utf8");
}

test("each roster links to its generated player profile and back", () => {
  assert.ok(profiles.men.length > 0);
  assert.ok(profiles.all.length > profiles.men.length);
  for (const profile of profiles.all) {
    const roster = readPage(profile.rosterUrl);
    const card = [...roster.matchAll(/<a class="card-link player-card__link" href="([^"]+)">([\s\S]*?)<\/a>/g)]
      .find((match) => match[1] === `${prefix}${profile.url}`);
    assert.ok(card, profile.url);
    const heading = card[2].match(/<h3 class="card__title">([\s\S]*?)<\/h3>/);
    assert.ok(heading && heading[1].includes(profile.name.trim()), `Wrong name on ${profile.url}`);
    if (profile.photo) {
      assert.ok(card[2].includes(`alt="Fotografie: ${profile.name}"`), `Wrong photo on ${profile.url}`);
    }
    assert.ok(readPage(profile.url).includes(`href="${prefix}${profile.rosterUrl}"`), profile.url);
  }
});

test("men's profile uses the same computed statistics as the team table", () => {
  const expected = getStats().men.find((stats) => stats.goals > 0);
  assert.ok(expected, "Expected at least one player with a goal");
  const profile = profiles.men.find((player) => player.name === expected.name);
  const html = readPage(profile.url);
  for (const [label, value] of [
    ["Zápasy", expected.matches], ["Góly", expected.goals], ["Asistence", expected.assists],
    ["Žluté karty", expected.yellowCards], ["Červené karty", expected.redCards]
  ]) {
    assert.ok(html.includes(`<dt>${label}</dt><dd>${value}</dd>`), `${label}: ${value}`);
  }
});

test("youth profiles without statistics or photos do not invent values", () => {
  const profile = profiles.all.find((player) => !player.stats && !player.photo);
  assert.ok(profile);
  const html = readPage(profile.url);
  assert.ok(html.includes("Statistiky pro tuto kategorii zatím nejsou k dispozici."));
  assert.ok(html.includes("Bez fotky"));
  assert.ok(!html.includes("player-profile__stats"));
});
