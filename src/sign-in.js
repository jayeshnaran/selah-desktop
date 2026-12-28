const { dialog, shell } = require("electron");
const { randomBytes } = require("node:crypto");
const http = require("node:http");
const { APP_ORIGIN, APP_URL } = require("./config");

const WAIT_MS = 10 * 60 * 1000;
const LONGEST = 20000;
const DONE = `<!doctype html><meta charset="utf-8"><title>Selah</title><body style="font:16px system-ui;display:grid;place-items:center;height:90vh"><p>You are signed in. Go back to the Selah app.</p>`;

let current = null;

function stop() {
  current?.server.close();
  clearTimeout(current?.timer);
  current?.closeNotice.abort();
  current = null;
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
      if (body.length > LONGEST) request.destroy(new Error("Too long"));
    });
    request.on("end", () => resolve(new URLSearchParams(body)));
    request.on("error", reject);
  });
}

/**
 * Signs in through the person's own browser. Selah's website asks them to confirm, then
 * sends the sign-in to this computer only. It is accepted once, and only with the
 * secret this app made for this attempt.
 */
async function signInWithBrowser(window, onToken) {
  stop();
  const state = randomBytes(24).toString("hex");
  const code = state.slice(0, 4).toUpperCase();
  const server = http.createServer(async (request, response) => {
    const refuse = (status) => response.writeHead(status).end();
    if (request.method !== "POST" || request.url !== "/signed-in") return refuse(404);
    // Some browsers leave the origin out for a local address. The secret below is what counts.
    const { origin } = request.headers;
    if (origin && origin !== "null" && origin !== APP_ORIGIN) return refuse(403);
    const form = await readBody(request).catch(() => null);
    const token = form?.get("token");
    if (!token || form.get("state") !== state) return refuse(403);
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", Connection: "close" }).end(DONE);
    stop();
    onToken(token);
  });
  await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));

  const closeNotice = new AbortController();
  const attempt = { server, closeNotice, timer: setTimeout(stop, WAIT_MS) };
  current = attempt;
  await shell.openExternal(`${APP_URL}/connect-desktop?port=${server.address().port}&state=${state}`);
  const { response } = await dialog.showMessageBox(window, {
    type: "info",
    message: "Finish signing in with your browser",
    detail: `Your browser has opened. Check that it shows the code ${code}, then press Connect there.`,
    buttons: ["Cancel"],
    signal: closeNotice.signal,
  });
  // The notice also closes by itself once signed in, and by then this attempt is over.
  if (response === 0 && current === attempt) stop();
}

module.exports = { signInWithBrowser };
