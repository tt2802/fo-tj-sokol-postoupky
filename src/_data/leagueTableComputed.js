const rawTable = require("./league_table.json");
const { extractObjectPayload } = require("./adminPayload.js");

module.exports = function () {
  return extractObjectPayload(rawTable, ["season", "competition", "teams"]);
};
