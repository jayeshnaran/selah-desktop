const { powerSaveBlocker, screen } = require("electron");
const { pickDisplay } = require("./rules");
const { getSetting, setSetting } = require("./settings");

const open = new Map();
let blocker = null;

const placeKey = (name) => `${name}Display`;

function place(name, main) {
  const window = open.get(name);
  if (!window || window.isDestroyed()) return;
  const display = name === "stream" ? null : pickDisplay({
    displays: screen.getAllDisplays(),
    operatorId: screen.getDisplayMatching(main.getBounds()).id,
    chosenId: getSetting(placeKey(name)),
    takenIds: [...open].filter(([other]) => other !== name).map(([, other]) => screen.getDisplayMatching(other.getBounds()).id),
  });
  if (display) {
    window.setFullScreen(false);
    window.setBounds(display.bounds);
    window.setFullScreen(true);
  } else if (window.isFullScreen()) {
    // The projector was unplugged. Never cover the operator's own screen.
    window.setFullScreen(false);
    window.setSize(960, 540);
    window.center();
  }
}

/** The computer must not dim or sleep while anyone is looking at a screen. */
function keepAwake() {
  if (open.size && blocker === null) blocker = powerSaveBlocker.start("prevent-display-sleep");
  if (!open.size && blocker !== null) {
    powerSaveBlocker.stop(blocker);
    blocker = null;
  }
}

function addScreen(name, window, main, onChange) {
  open.set(name, window);
  window.setMenuBarVisibility(false);
  place(name, main);
  window.showInactive();
  main.focus();
  keepAwake();
  window.webContents.on("before-input-event", (event, input) => {
    if (input.type === "keyDown" && input.key === "Escape") window.close();
  });
  window.on("closed", () => {
    if (open.get(name) === window) open.delete(name);
    keepAwake();
    onChange();
  });
  onChange();
}

function chooseDisplay(name, id, main) {
  setSetting(placeKey(name), id);
  place(name, main);
}

module.exports = {
  addScreen,
  chooseDisplay,
  chosenDisplay: (name) => getSetting(placeKey(name)),
  closeScreens: () => [...open.values()].forEach((window) => window.close()),
  isShowing: (name) => open.has(name),
  replaceAll: (main) => [...open.keys()].forEach((name) => place(name, main)),
};
