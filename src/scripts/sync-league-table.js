const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { parseDocument } = require("htmlparser2");

const configPath = path.join(__dirname, "..", "_data", "leagueSyncConfig.json");
const outputPath = path.join(__dirname, "..", "_data", "league_table.json");
const fields = {
  pos: ["#", "poradi", "por", "pozice", "p", "c"],
  name: ["klub", "tym", "druzstvo"],
  played: ["z", "zapasy", "odehrano"],
  wins: ["v", "vyhry"],
  draws: ["r", "remizy"],
  losses: ["p", "prohry"],
  score: ["skore"],
  points: ["b", "body", "bod"]
};

function normalize(value) {
  return String(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9#]+/g, "");
}

function elements(node, name) {
  const found = [];
  function visit(current) {
    for (const child of current.children || []) {
      if (child.type === "tag" && child.name === name) found.push(child);
      visit(child);
    }
  }
  visit(node);
  return found;
}

function text(node) {
  if (node.type === "text") return node.data;
  if (node.name === "script" || node.name === "style") return "";
  return (node.children || []).map(text).join(" ");
}

function cells(row) {
  return (row.children || []).filter((node) => node.name === "th" || node.name === "td");
}

function headerMapping(row) {
  const headers = cells(row).map((cell) => normalize(text(cell)));
  const mapping = {};
  const used = new Set();
  for (const [field, aliases] of Object.entries(fields)) {
    const index = headers.findIndex((header, i) => !used.has(i) && aliases.includes(header));
    if (index < 0) return null;
    mapping[field] = index;
    used.add(index);
  }
  return mapping;
}

function integer(value, label) {
  const str = value.trim();
  if (!/^\d+$/.test(str)) throw new Error(`Neplatná hodnota ${label}: ${str}`);
  const result = Number(str);
  if (!Number.isSafeInteger(result) || result > 10000) throw new Error(`Hodnota ${label} je mimo rozsah`);
  return result;
}

function validateConfig(config) {
  const url = new URL(config.sourceUrl);
  if (url.protocol !== "https:" || url.hostname !== "www.fotbal.cz" ||
      !/^\/souteze\/turnaje\/hlavni\/[0-9a-f-]+\/?$/i.test(url.pathname) ||
      url.search || url.hash) {
    throw new Error("Konfigurace musí obsahovat HTTPS adresu hlavní stránky soutěže na www.fotbal.cz.");
  }
  if (!/^\d{4}\/\d{4}$/.test(config.season) || !String(config.competition || "").trim() ||
      !Number.isInteger(config.expectedTeams) || config.expectedTeams < 2 || config.expectedTeams > 50) {
    throw new Error("Neplatná konfigurace sezony, soutěže nebo očekávaného počtu týmů.");
  }
}

function parseStandings(html, config) {
  validateConfig(config);
  const doc = parseDocument(html);
  const pageText = normalize(text(doc));
  if (!pageText.includes(normalize("Tabulka soutěže")) ||
      !pageText.includes(normalize(config.competition)) ||
      !pageText.includes(normalize(config.season))) {
    throw new Error("Stránka neobsahuje očekávanou soutěž, sezonu a nadpis tabulky.");
  }
  const matches = [];
  for (const table of elements(doc, "table")) {
    const rows = elements(table, "tr");
    for (const row of rows) {
      if (!cells(row).some((cell) => cell.name === "th")) continue;
      const mapping = headerMapping(row);
      if (mapping) matches.push({ table, mapping });
    }
  }
  if (matches.length !== 1) throw new Error(`Očekávána právě jedna tabulka s požadovanými sloupci, nalezeno ${matches.length}.`);
  const { table, mapping } = matches[0];
  const bodies = elements(table, "tbody");
  const rows = (bodies.length ? bodies.flatMap((body) => elements(body, "tr")) : elements(table, "tr"))
    .filter((row) => cells(row).some((cell) => cell.name === "td"));
  if (rows.length !== config.expectedTeams) {
    throw new Error(`Nesouhlasí počet týmů: ${rows.length}, očekáváno ${config.expectedTeams}.`);
  }
  const names = new Set();
  const teams = rows.map((row, index) => {
    const values = cells(row).map((cell) => text(cell).replace(/\s+/g, " ").trim());
    if (values.length <= Math.max(...Object.values(mapping))) throw new Error(`Neúplný řádek ${index + 1}.`);
    const name = values[mapping.name];
    const nameKey = normalize(name);
    if (!nameKey || names.has(nameKey)) throw new Error(`Prázdný nebo duplicitní tým v řádku ${index + 1}.`);
    names.add(nameKey);
    const pos = integer(values[mapping.pos].replace(/\.$/, ""), "pořadí");
    const played = integer(values[mapping.played], "zápasy");
    const wins = integer(values[mapping.wins], "výhry");
    const draws = integer(values[mapping.draws], "remízy");
    const losses = integer(values[mapping.losses], "prohry");
    const points = integer(values[mapping.points], "body");
    const score = values[mapping.score].match(/^(\d+)\s*:\s*(\d+)$/);
    if (!score) throw new Error(`Neplatné skóre v řádku ${index + 1}.`);
    if (pos !== index + 1 || played !== wins + draws + losses) {
      throw new Error(`Nesouhlasí pořadí nebo počet zápasů v řádku ${index + 1}.`);
    }
    return { pos, name, played, wins, draws, losses,
      goalsFor: integer(score[1], "vstřelené góly"),
      goalsAgainst: integer(score[2], "obdržené góly"), points };
  });
  if (teams.filter((team) => normalize(team.name).includes("postoupky")).length !== 1) {
    throw new Error("Tabulka neobsahuje právě jeden tým Postoupek.");
  }
  return teams;
}

async function syncStandings(config, destination, fetchImpl = fetch) {
  validateConfig(config);
  const response = await fetchImpl(config.sourceUrl, {
    headers: { Accept: "text/html" },
    signal: AbortSignal.timeout(30000)
  });
  if (!response.ok) throw new Error(`Fotbal.cz vrátil HTTP ${response.status}; data zůstala beze změny.`);
  const source = new URL(config.sourceUrl);
  const finalUrl = new URL(response.url);
  const competitionId = source.pathname.split("/").filter(Boolean).pop();
  if (finalUrl.protocol !== "https:" || finalUrl.hostname !== source.hostname ||
      !finalUrl.pathname.split("/").includes(competitionId)) {
    throw new Error("Zdroj přesměroval mimo požadovanou soutěž.");
  }
  if (!/^text\/html(?:;|$)/i.test(response.headers.get("content-type") || "")) {
    throw new Error("Zdroj nevrátil HTML stránku.");
  }
  const html = await response.text();
  if (html.length > 5_000_000) throw new Error("Odpověď zdroje je příliš velká.");
  const teams = parseStandings(html, config);
  const snapshot = {
    season: config.season,
    competition: config.competition,
    sourceUrl: config.sourceUrl,
    verifiedAt: new Date().toISOString().slice(0, 10),
    teams
  };
  const temporary = `${destination}.${randomUUID()}.tmp`;
  try {
    fs.writeFileSync(temporary, `${JSON.stringify(snapshot, null, 2)}\n`, { flag: "wx" });
    fs.renameSync(temporary, destination);
  } finally {
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
  }
  return snapshot;
}

if (require.main === module) {
  syncStandings(JSON.parse(fs.readFileSync(configPath, "utf8")), outputPath)
    .then((snapshot) => console.log(`Synchronizováno ${snapshot.teams.length} týmů: ${snapshot.verifiedAt}`))
    .catch((error) => {
      console.error(`Synchronizace tabulky selhala: ${error.message}`);
      process.exitCode = 1;
    });
}

module.exports = { parseStandings, syncStandings };
