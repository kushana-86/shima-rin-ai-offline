const fs = require("fs");
const path = require("path");

function loadPersona() {
  const personaPath = path.join(__dirname, "..", "data", "persona-config.json");
  const raw = fs.readFileSync(personaPath, "utf8");
  return JSON.parse(raw);
}

module.exports = {
  loadPersona,
};
