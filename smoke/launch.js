// Opens an installed copy the way a person would and checks the parts that differ
// between operating systems. It uses the live site but never signs in.
const assert = require("node:assert");
const { _electron } = require("playwright-core");

const ORIGIN = "https://luminaworship.base44.app";
const executablePath = process.argv[2];

(async () => {
  const app = await _electron.launch({ executablePath, timeout: 90000 });
  const window = await app.firstWindow({ timeout: 90000 });
  await window.waitForURL(`${ORIGIN}/login**`, { timeout: 90000 });
  console.log("opens on the Selah sign-in page");

  const midi = await window.evaluate(() => navigator.requestMIDIAccess().then(() => "allowed", (error) => error.name));
  assert.notEqual(midi, "NotAllowedError", "MIDI must not be blocked");
  console.log("MIDI:", midi);
  assert.equal(await window.evaluate(() => typeof require), "undefined", "pages must not reach the computer");

  const [screen] = await Promise.all([
    app.waitForEvent("window"),
    window.evaluate(() => void window.open("/output/smoke-test", "selah-output")),
  ]);
  await screen.waitForLoadState();
  const state = await app.evaluate(({ BrowserWindow, screen: displays, powerSaveBlocker }) => ({
    windows: BrowserWindow.getAllWindows().map((item) => ({ visible: item.isVisible(), full: item.isFullScreen() })),
    displays: displays.getAllDisplays().length,
    awake: powerSaveBlocker.isStarted(0) || powerSaveBlocker.isStarted(1),
  }));
  console.log(JSON.stringify(state));
  assert.equal(state.windows.length, 2);
  assert.ok(state.windows.every(({ visible }) => visible), "both windows must show");
  assert.ok(state.awake, "the computer must stay awake");
  if (state.displays === 1) assert.ok(state.windows.every(({ full }) => !full), "one display must never be covered");
  await window.screenshot({ path: `smoke-${process.platform}.png` });

  await app.evaluate(({ app: self }) => void setTimeout(() => self.exit(0), 200)).catch(() => {});
  console.log("passed");
  process.exit(0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
