const TEXTS = {
  "not-found": ["Stream Deck was not found", "Open the Stream Deck app on this computer, then follow the steps below."],
  "deck-off": ["The MCP Deck is off", "Stream Deck answered, but it does not let other programs press keys yet. Follow the steps below."],
  empty: ["The MCP Deck has no keys yet", "In the Stream Deck app, choose MCP Deck from the list of devices and drag an action onto it."],
  failed: ["Stream Deck answered in a way Selah did not expect", "Copy the details below and send them to Claude."],
  ready: ["Connected to Stream Deck", "Press a key here. Its action should run as if you had pressed it on your Stream Deck."],
};
const get = (id) => document.getElementById(id);
let details = "";

function showDetails(notes) {
  details = [`Windows app test, ${navigator.platform}`, ...notes].join("\n");
  get("notes").textContent = details;
}

function keyRow({ id, title }) {
  const row = document.createElement("li");
  const name = document.createElement("span");
  const result = document.createElement("small");
  const button = document.createElement("button");
  name.textContent = title;
  button.textContent = "Press";
  button.setAttribute("aria-label", `Press ${title}`);
  button.onclick = async () => {
    button.disabled = true;
    result.textContent = "Pressing…";
    const answer = await window.streamDeck.press(id);
    result.textContent = answer.ok ? "Stream Deck accepted it" : answer.problem;
    button.disabled = false;
    showDetails(answer.notes);
  };
  row.append(name, result, button);
  return row;
}

async function look() {
  get("again").disabled = true;
  get("title").textContent = "Looking for Stream Deck…";
  get("text").textContent = "";
  const { state, keys, notes } = await window.streamDeck.look();
  const [title, text] = TEXTS[state];
  get("title").textContent = title;
  get("text").textContent = text;
  get("steps").hidden = state === "ready" || state === "failed";
  get("keys").replaceChildren(...keys.map(keyRow));
  showDetails(notes);
  get("again").disabled = false;
}

get("again").onclick = look;
get("copy").onclick = async () => {
  await window.streamDeck.copy(details);
  get("copy").textContent = "Copied";
  setTimeout(() => (get("copy").textContent = "Copy details"), 1500);
};
look();
