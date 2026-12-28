// Decisions that need no windows, kept apart so they can be tested.

const SCREENS = { output: "audience", stage: "stage", stream: "stream" };

/** Which of Selah's own screens an address is, or null for anything else. */
function screenOf(address, origin) {
  try {
    const url = new URL(address);
    const [, page, id, extra] = url.pathname.split("/");
    return url.origin === origin && id && extra === undefined ? SCREENS[page] || null : null;
  } catch {
    return null;
  }
}

/** Sign-in with Google and others is not allowed inside apps, so it goes through the real browser. */
function needsBrowserSignIn(address, origin) {
  try {
    const url = new URL(address);
    if (url.origin === origin) return /^\/api\/apps\/(auth(\/[^/]+)?|[^/]+\/auth\/sso)\/login$/.test(url.pathname);
    return /^(accounts\.google\.com|login\.microsoftonline\.com|appleid\.apple\.com|(www\.)?facebook\.com)$/.test(url.hostname);
  } catch {
    return false;
  }
}

const isOwnPage = (address, origin) => {
  try {
    return new URL(address).origin === origin;
  } catch {
    return false;
  }
};

/**
 * Where a screen should open: the chosen display if it is plugged in, otherwise a
 * spare one. Never the display the operator is using. Null means an ordinary window.
 */
function pickDisplay({ displays, operatorId, chosenId, takenIds = [] }) {
  const spare = displays.filter(({ id }) => id !== operatorId);
  const chosen = spare.find(({ id }) => id === chosenId);
  return chosen || spare.find(({ id }) => !takenIds.includes(id)) || null;
}

module.exports = { screenOf, needsBrowserSignIn, isOwnPage, pickDisplay };
