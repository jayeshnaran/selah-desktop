const { app, Menu, screen, shell } = require("electron");
const { APP_URL } = require("./config");
const screens = require("./screens");
const { openStreamDeckTest } = require("./stream-deck-window");

const isMac = process.platform === "darwin";

function displayChoices(name, main) {
  const operator = screen.getDisplayMatching(main.getBounds()).id;
  const displays = screen.getAllDisplays().filter(({ id }) => id !== operator);
  if (!displays.length) return [{ label: "No other display is connected", enabled: false }];
  return displays.map((display, index) => ({
    label: `${display.label || `Display ${index + 2}`} (${display.size.width} × ${display.size.height})`,
    type: "checkbox",
    checked: screens.chosenDisplay(name) === display.id,
    click: () => {
      screens.chooseDisplay(name, display.id, main);
      buildMenu.latest();
    },
  }));
}

function buildMenu({ main, goHome, signIn }) {
  buildMenu.latest = () => !main.isDestroyed() && buildMenu({ main, goHome, signIn });
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(isMac ? [{ role: "appMenu" }] : []),
      {
        label: "File",
        submenu: [
          { label: "All presentations", accelerator: "CmdOrCtrl+Shift+H", click: goHome },
          { label: "Sign in with your browser", click: signIn },
          { type: "separator" },
          { role: isMac ? "close" : "quit" },
        ],
      },
      { role: "editMenu" },
      {
        label: "Screens",
        submenu: [
          { label: "Audience screen on", submenu: displayChoices("audience", main) },
          { label: "Stage display on", submenu: displayChoices("stage", main) },
          { type: "separator" },
          { label: "Close all screens", click: screens.closeScreens },
        ],
      },
      { label: "Stream Deck", submenu: [{ label: "Test the connection", click: () => openStreamDeckTest(main) }] },
      {
        label: "View",
        submenu: [{ role: "reload" }, { type: "separator" }, { role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" }, { type: "separator" }, { role: "togglefullscreen" }],
      },
      { role: "windowMenu" },
      {
        role: "help",
        submenu: [
          { label: "Open Selah in your browser", click: () => shell.openExternal(APP_URL) },
          { label: `Version ${app.getVersion()}`, enabled: false },
        ],
      },
    ]),
  );
}

module.exports = { buildMenu };
