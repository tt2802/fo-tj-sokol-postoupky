const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const nunjucks = require("nunjucks");
const { parseStandings, syncStandings } = require("./sync-league-table.js");

const config = {
  sourceUrl: "https://www.fotbal.cz/souteze/turnaje/hlavni/a3d7e97f-24f1-40c5-88ab-0dc74e8d023e",
  season: "2026/2027", competition: "9.liga skupina C", expectedTeams: 2
};
const html = `<h1>9. liga skupina C 2026/2027</h1><h2>Tabulka soutěže</h2>
<table><thead><tr><th>P.</th><th>Klub</th><th>Z</th><th>V</th><th>R</th><th>P</th><th>Skóre</th><th>B</th></tr></thead>
<tbody><tr><td>1.</td><td>TJ Sokol Postoupky</td><td>2</td><td>0</td><td>1</td><td>1</td><td>3:5</td><td>7</td></tr>
<tr><td>2.</td><td>Jiný tým</td><td>2</td><td>2</td><td>0</td><td>0</td><td>8:1</td><td>6</td></tr></tbody></table>`;

function response(body, status = 200) {
  return {
    ok: status === 200, status, url: config.sourceUrl,
    headers: new Headers({ "content-type": "text/html; charset=utf-8" }),
    text: async () => body
  };
}

test("source order, results, scores and points are preserved rather than recalculated", () => {
  const teams = parseStandings(html, config);
  assert.deepEqual(teams[0], {
    pos: 1, name: "TJ Sokol Postoupky", played: 2, wins: 0, draws: 1, losses: 1,
    goalsFor: 3, goalsAgainst: 5, points: 7
  });
  assert.equal(teams[1].name, "Jiný tým");
  assert.equal(teams[1].points, 6);
});

test("rejects missing tables, wrong competitions, incomplete rows and missing Postoupky", () => {
  assert.throws(() => parseStandings("<h1>Just a moment</h1>", config));
  assert.throws(() => parseStandings(html.replace("2026/2027", "2025/2026"), config));
  assert.throws(() => parseStandings(html.replace("<td>3:5</td>", "<td>neznámé</td>"), config));
  assert.throws(() => parseStandings(html.replace("TJ Sokol Postoupky", "Jiný klub"), config));
  assert.throws(() => parseStandings(html.replace("<td>2</td><td>2</td><td>0</td><td>0</td>", "<td>3</td><td>2</td><td>0</td><td>0</td>"), config));
  assert.throws(() => parseStandings(html.replace("<th>Skóre</th>", "<th>Něco jiného</th>"), config));
  assert.throws(() => parseStandings(html, { ...config, expectedTeams: 3 }));
});

test("failed downloads and invalid pages leave the last snapshot untouched", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "league-sync-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const destination = path.join(dir, "table.json");
  fs.writeFileSync(destination, '{"previous":"valid"}\n');
  for (const fetchImpl of [
    async () => response("", 403),
    async () => response("<html>Bez tabulky</html>"),
    async () => { throw new Error("Nedostupná síť"); },
    async () => ({ ...response(html), url: "https://www.fotbal.cz/jina-soutez/" })
  ]) {
    await assert.rejects(syncStandings(config, destination, fetchImpl));
    assert.equal(fs.readFileSync(destination, "utf8"), '{"previous":"valid"}\n');
  }
  const snapshot = await syncStandings(config, destination, async () => response(html));
  assert.deepEqual(JSON.parse(fs.readFileSync(destination, "utf8")), snapshot);
  assert.equal(snapshot.teams[0].points, 7);
  assert.ok(!Number.isNaN(Date.parse(snapshot.syncedAt)));
});

test("men's table renders official order, source values and synchronization time", () => {
  const modulePath = require.resolve("../_data/league_table_sync.json");
  const previous = require(modulePath);
  const snapshot = { season: config.season, competition: config.competition, sourceUrl: config.sourceUrl,
    syncedAt: "2026-12-12T12:34:00.000Z", teams: parseStandings(html, config) };
  require.cache[modulePath].exports = snapshot;
  try {
    const standings = require("../_data/leagueTableComputed.js")();
    assert.deepEqual(standings.teams, snapshot.teams);
    const source = fs.readFileSync(path.join(__dirname, "..", "muzi", "index.njk"), "utf8");
    const section = source.match(/{% if leagueTableComputed\.teams \| length > 0 %}[\s\S]*?{% endif %}\s*{% set menMatches/)[0]
      .replace(/{% set menMatches$/, "");
    const env = nunjucks.configure(path.join(__dirname, "..", "_includes"), { autoescape: true });
    env.addFilter("czDateTime", () => "12. 12. 2026 13:34");
    const rendered = env.renderString(section, { leagueTableComputed: standings });
    assert.match(rendered, /TJ Sokol Postoupky[\s\S]*3:5[\s\S]*<strong>7<\/strong>[\s\S]*Jiný tým/);
    assert.match(rendered, /12\. 12\. 2026 13:34/);
    assert.ok(rendered.includes(config.sourceUrl));
  } finally {
    require.cache[modulePath].exports = previous;
  }
});

test("standings status shows paused updates for manual and previously synchronized data", () => {
  const env = nunjucks.configure(path.join(__dirname, "..", "_includes"), { autoescape: true });
  env.addFilter("czDateTime", () => "12. 12. 2026 13:34");
  for (const syncedAt of [null, "2026-12-12T12:34:00.000Z"]) {
    const rendered = env.render("partials/league-sync-status.njk", {
      leagueTableComputed: { syncedAt, sourceUrl: config.sourceUrl }
    });
    assert.match(rendered, /Automatická aktualizace je nyní vypnutá/);
    assert.match(rendered, syncedAt ? /12\. 12\. 2026 13:34/ : /Ručně spravovaná data/);
    assert.ok(rendered.includes(config.sourceUrl));
  }
});
