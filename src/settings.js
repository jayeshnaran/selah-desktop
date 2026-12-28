const { app } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

const file = () => path.join(app.getPath("userData"), "settings.json");

function read() {
  try {
    return JSON.parse(fs.readFileSync(file(), "utf8"));
  } catch {
    return {};
  }
}

exports.getSetting = (name) => read()[name];
exports.setSetting = (name, value) => fs.writeFileSync(file(), JSON.stringify({ ...read(), [name]: value }, null, 2));
