const { BrowserWindow, clipboard, ipcMain } = require("electron");
const path = require("node:path");
const { createStreamDeck } = require("./stream-deck");

const deck = createStreamDeck();
let window = null;

/** Only this window may reach the Stream Deck. Selah's own pages cannot, while this is a test. */
function handle(name, work) {
  ipcMain.handle(name, (event, value) => {
    if (!window || event.sender !== window.webContents) throw new Error("Not allowed");
    return work(value);
  });
}
handle("stream-deck:look", () => deck.look());
handle("stream-deck:press", (id) => deck.press(String(id)));
handle("stream-deck:copy", (text) => clipboard.writeText(String(text)));

exports.openStreamDeckTest = (parent) => {
  if (window) return window.focus();
  window = new BrowserWindow({
    parent,
    width: 560,
    height: 680,
    title: "Stream Deck test",
    autoHideMenuBar: true,
    backgroundColor: "#111013",
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, preload: path.join(__dirname, "stream-deck-preload.js") },
  });
  window.setMenuBarVisibility(false);
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  window.on("closed", () => {
    window = null;
    deck.close();
  });
  window.loadFile(path.join(__dirname, "stream-deck.html"));
};
