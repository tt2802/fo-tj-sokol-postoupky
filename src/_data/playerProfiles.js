const { extractObjectPayload } = require("./adminPayload.js");
const getPlayerStats = require("./playerStatsComputed.js");

module.exports = function () {
  const players = extractObjectPayload(require("./players.json"), ["men", "youth"]);
  const statsByName = new Map(getPlayerStats().men.map((stats) => [stats.name, stats]));
  const categories = require("./categories.json").items || [];
  const usedUrls = new Set();
  const all = [];

  function makeProfile(player, category) {
    const name = String(player.name || "").trim();
    const slug = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    if (!slug) throw new Error(`Hráč nemá platné jméno pro profil: ${name}`);

    const base = category ? `/mladez/${category}/` : "/muzi/";
    const url = `${base}hraci/${slug}/`;
    if (usedUrls.has(url)) throw new Error(`Duplicitní adresa profilu hráče: ${url}`);
    usedUrls.add(url);

    const categoryInfo = categories.find((item) => item.id === category);
    const profile = {
      ...player,
      url,
      rosterUrl: `${base}tym/`,
      teamLabel: category ? (categoryInfo ? categoryInfo.name : "Mládež") : "Muži",
      stats: category ? null : statsByName.get(player.name)
    };
    all.push(profile);
    return profile;
  }

  const men = (players.men || []).map((player) => makeProfile(player, null));
  const youth = {};
  for (const [category, roster] of Object.entries(players.youth || {})) {
    youth[category] = roster.map((player) => makeProfile(player, category));
  }
  return { men, youth, all };
};
