const { app, BrowserWindow, dialog, screen, session, shell } = require("electron");
const path = require("node:path");
const { APP_ORIGIN, APP_URL } = require("./config");
const { buildMenu } = require("./menu");
const { isOwnPage, needsBrowserSignIn, screenOf } = require("./rules");
const screens = require("./screens");
const { signInWithBrowser } = require("./sign-in");

// Electron asks for "midiSysex" even when a page only wants ordinary MIDI.
const ALLOWED = new Set(["midi", "midiSysex", "persistent-storage", "fullscreen", "clipboard-sanitized-write"]);
const PAGE = { contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false };

let main = null;
let triedStoredSignIn = false;

// Videos on the audience screen start with sound, without anyone clicking the projector.
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");

const goHome = () => main?.loadURL(APP_URL);
const signIn = () =>
  signInWithBrowser(main, (token) => {
    // The same return address Base44 uses after its own sign-in page.
    main.loadURL(`${APP_URL}/?access_token=${encodeURIComponent(token)}`);
    main.show();
    main.focus();
  }).catch(() => dialog.showErrorBox("Sign-in did not start", "Your browser could not be opened. Sign in with your email and password instead."));

const refreshMenu = () => main && !main.isDestroyed() && buildMenu({ main, goHome, signIn });

function openOutside(address) {
  if (/^(https:|mailto:)/i.test(address)) shell.openExternal(address);
}

/** Pages stay on Selah. Everything else opens in the person's browser. */
function guard(contents) {
  const check = (event, address) => {
    if (address === "selah-retry:now") {
      event.preventDefault();
      goHome();
    } else if (needsBrowserSignIn(address, APP_ORIGIN)) {
      event.preventDefault();
      signIn();
    } else if (!isOwnPage(address, APP_ORIGIN)) {
      event.preventDefault();
      openOutside(address);
    }
  };
  contents.on("will-navigate", (event) => check(event, event.url));
  contents.on("will-redirect", (event) => event.isMainFrame && check(event, event.url));
  contents.setWindowOpenHandler(({ url }) => {
    if (screenOf(url, APP_ORIGIN)) {
      return { action: "allow", overrideBrowserWindowOptions: { show: false, autoHideMenuBar: true, backgroundColor: "#000000", webPreferences: PAGE } };
    }
    if (needsBrowserSignIn(url, APP_ORIGIN)) signIn();
    else openOutside(url);
    return { action: "deny" };
  });
  contents.on("did-create-window", (window, { url }) => addScreen(window, url));
}

function addScreen(window, url) {
  guard(window.webContents);
  recover(window);
  screens.addScreen(screenOf(url, APP_ORIGIN), window, main, refreshMenu);
}

/** A page that crashes in the middle of a service comes straight back. */
function recover(window) {
  window.webContents.on("render-process-gone", (_event, { reason }) => {
    if (reason !== "clean-exit" && !window.isDestroyed()) window.webContents.reload();
  });
}

/**
 * The site may ask for a new sign-in after the app restarts, even though this computer
 * still holds a good one. That one is offered first, once per start.
 */
async function reuseSignIn(address) {
  if (triedStoredSignIn || !isOwnPage(address, APP_ORIGIN) || new URL(address).pathname !== "/login") return;
  triedStoredSignIn = true;
  const token = await main.webContents.executeJavaScript("localStorage.getItem('base44_access_token')").catch(() => null);
  if (token) main.loadURL(`${APP_URL}/?access_token=${encodeURIComponent(token)}`);
}

function createMain() {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  main = new BrowserWindow({
    width: Math.min(1440, width),
    height: Math.min(900, height),
    minWidth: 380,
    minHeight: 560,
    backgroundColor: "#111013",
    webPreferences: PAGE,
  });
  guard(main.webContents);
  recover(main);
  main.webContents.on("did-finish-load", () => reuseSignIn(main.webContents.getURL()));
  main.webContents.on("did-fail-load", (_event, code, _text, _url, isMainFrame) => {
    const cancelled = code === -3;
    if (isMainFrame && !cancelled) main.loadFile(path.join(__dirname, "offline.html"));
  });
  main.on("close", (event) => {
    if (!screens.isShowing("audience")) return;
    const choice = dialog.showMessageBoxSync(main, {
      type: "warning",
      message: "The audience screen is still showing",
      detail: "Closing Selah turns it off.",
      buttons: ["Keep going", "Close Selah"],
      defaultId: 0,
      cancelId: 0,
    });
    if (choice === 0) event.preventDefault();
  });
  main.on("closed", () => {
    main = null;
    screens.closeScreens();
  });
  refreshMenu();
  goHome();
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => {
    if (main?.isMinimized()) main.restore();
    main?.focus();
  });

  app.whenReady().then(() => {
    const allowed = (permission, origin) => ALLOWED.has(permission) && isOwnPage(origin, APP_ORIGIN);
    session.defaultSession.setPermissionRequestHandler((contents, permission, done) => done(allowed(permission, contents?.getURL())));
    session.defaultSession.setPermissionCheckHandler((_contents, permission, origin) => allowed(permission, origin));
    createMain();
    for (const change of ["display-added", "display-removed", "display-metrics-changed"]) {
      screen.on(change, () => {
        if (!main) return;
        if (change !== "display-metrics-changed") screens.replaceAll(main);
        refreshMenu();
      });
    }
    app.on("activate", () => !main && createMain());
  });

  app.on("window-all-closed", () => process.platform !== "darwin" && app.quit());
}
