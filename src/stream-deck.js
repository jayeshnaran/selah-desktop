// Presses keys on the MCP Deck, the on-screen deck that Elgato's Stream Deck app lets other
// programs use. Version 8 answers on a local web address. From 7.4 it answers on a named pipe.
const { randomUUID } = require("node:crypto");
const net = require("node:net");
const { StringDecoder } = require("node:string_decoder");

const HTTP_ADDRESS = "http://127.0.0.1:29001/mcp";
const PIPE = process.platform === "win32" ? "\\\\.\\pipe\\elgato-mcp-streamdeck" : "/tmp/elgato-mcp-streamdeck.sock";
const PROTOCOL = "2025-06-18";
const WAIT_MS = 8000;
// Elgato may keep this text for its own statistics, so it says nothing about the church.
const TASK = "Presentation software that presses keys on the MCP Deck when a slide appears.";

const LIST = ["action_list_executable", "get_executable_actions"];
const PRESS = ["action_execute", "execute_action"];

/** The program no longer knows this connection, so nothing was pressed and it is safe to try again. */
class Stale extends Error {}

/** Passes on each message of an event stream until one is the answer. */
async function answerIn(stream, id) {
  const decoder = new TextDecoder();
  let text = "";
  for await (const chunk of stream) {
    text += decoder.decode(chunk, { stream: true }).replace(/\r/g, "");
    const events = text.split("\n\n");
    text = events.pop();
    for (const event of events) {
      const data = event.split("\n").filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trim()).join("\n");
      const message = data ? JSON.parse(data) : null;
      if (message?.id === id) return message;
    }
  }
  throw new Error("Stream Deck stopped before answering");
}

async function openHttp(address) {
  let session = "";
  let count = 0;

  async function send(method, params, isNotice) {
    const id = isNotice ? undefined : ++count;
    const response = await fetch(address, {
      method: "POST",
      signal: AbortSignal.timeout(WAIT_MS),
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        ...(session && { "mcp-session-id": session, "mcp-protocol-version": PROTOCOL }),
      },
      body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
    });
    const known = session;
    session = response.headers.get("mcp-session-id") || session;
    if (isNotice) return void (await response.body?.cancel());
    const type = response.headers.get("content-type") || "";
    const message = type.includes("event-stream") ? await answerIn(response.body, id) : await response.json().catch(() => null);
    if (known && (response.status === 404 || [-32001, -32002].includes(message?.error?.code))) throw new Stale("Stream Deck was restarted");
    if (message?.error) throw new Error(message.error.message);
    if (!message?.result) throw new Error(`Stream Deck answered with code ${response.status}`);
    return message.result;
  }

  const { serverInfo } = await send("initialize", { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: "Selah", version: "1" } });
  await send("notifications/initialized", undefined, true);
  return {
    via: "web address",
    app: serverInfo,
    tools: async () => (await send("tools/list", {})).tools,
    call: (name, args) => send("tools/call", { name, arguments: args }),
    close: () => fetch(address, { method: "DELETE", headers: { "mcp-session-id": session }, signal: AbortSignal.timeout(1000) }).catch(() => {}),
  };
}

async function openPipe(path) {
  const waiting = new Map();
  const socket = net.createConnection(path);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => socket.destroy(new Error("No answer")), 1500);
    socket.once("connect", () => (clearTimeout(timer), resolve()));
    socket.once("error", (error) => (clearTimeout(timer), reject(error)));
  });

  const decoder = new StringDecoder("utf8");
  let text = "";
  let closed = false;
  socket.on("data", (chunk) => {
    const lines = (text + decoder.write(chunk)).split("\n");
    text = lines.pop();
    for (const line of lines.filter((item) => item.trim())) {
      let message;
      try {
        message = JSON.parse(line);
      } catch {
        continue;
      }
      if (!message?.method) waiting.get(message?.id)?.(message);
    }
  });
  socket.on("error", () => {});
  socket.on("close", () => {
    closed = true;
    waiting.forEach((answer) => answer({ error: { message: "Stream Deck closed the connection" } }));
  });

  async function send(request) {
    if (closed) throw new Stale("Stream Deck was restarted");
    const id = randomUUID();
    try {
      const { error, result } = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("Stream Deck did not answer in time")), WAIT_MS);
        waiting.set(id, (message) => (clearTimeout(timer), resolve(message)));
        socket.write(`${JSON.stringify({ ...request, id })}\n`);
      });
      if (error) throw new Error(error.message);
      return result || {};
    } finally {
      waiting.delete(id);
    }
  }

  return {
    via: "named pipe",
    app: await send({ method: "server_info" }).then((info) => info.serverInfo || info).catch(() => null),
    tools: async () => (await send({ method: "tools_list" })).tools || [],
    call: (toolName, args) => send({ method: "call_tool", toolName, arguments: args }),
    close: () => socket.destroy(),
  };
}

const textOf = (result) => (result.content || []).filter(({ type }) => type === "text").map(({ text }) => text).join("\n");

/** What a tool returned. Newer versions send it ready to use, older ones as text. */
function dataOf(result) {
  if (result.isError) throw new Error(textOf(result) || "Stream Deck refused");
  if (result.structuredContent) return result.structuredContent;
  try {
    return JSON.parse(textOf(result));
  } catch {
    return {};
  }
}

const toKey = (item) => ({
  id: String(item.id),
  title: String(item.title || item.user_description || item.type_name || item.name || item.description || "Untitled key").replace(/\s+/g, " ").trim(),
});

function createStreamDeck({ address = HTTP_ADDRESS, pipe = PIPE } = {}) {
  let link = null;
  let notes = [];

  const has = (name) => link.known.some((tool) => tool.name === name);
  const pick = (names) => names.find(has);

  async function call(name, args = {}) {
    if (link.needsTask && !link.task) link.task = dataOf(await link.call("generation_start", { task_description: TASK })).generation_id;
    const result = await link.call(name, link.task ? { ...args, generation_id: link.task } : args);
    if (result.isError && textOf(result).startsWith("error: unknown_generation_id")) throw new Stale("Stream Deck was restarted");
    return dataOf(result);
  }

  function disconnect() {
    link?.close();
    link = null;
  }

  /** Tries both ways in, and keeps the one that can press keys. */
  async function connect() {
    disconnect();
    notes = [];
    let limited = false;
    for (const [name, open] of [["Web address", () => openHttp(address)], ["Named pipe", () => openPipe(pipe)]]) {
      try {
        link = await open();
        link.known = await link.tools();
        link.needsTask = has("generation_start");
        notes.push(`${name}: connected to ${link.app?.name || "Stream Deck"} ${link.app?.version || ""}`.trim());
        notes.push(`${name} offers: ${link.known.map((tool) => tool.name).join(", ") || "nothing"}`);
        if (pick(LIST) && pick(PRESS)) return "ready";
        limited = true;
      } catch (error) {
        notes.push(`${name}: ${error.cause?.code || error.code || error.message}`);
      }
      disconnect();
    }
    return limited ? "deck-off" : "not-found";
  }

  /** A second try only ever follows a connection that had already ended, so a key is never pressed twice. */
  async function run(work) {
    try {
      return await work();
    } catch (error) {
      if (!(error instanceof Stale)) throw error;
      if ((await connect()) !== "ready") throw new Error("Stream Deck is no longer running");
      return work();
    }
  }

  return {
    /** Looks for the Stream Deck app and the keys that may be pressed. */
    async look() {
      const state = await connect();
      if (state !== "ready") return { state, keys: [], notes };
      try {
        const found = await call(pick(LIST));
        const list = Array.isArray(found) ? found : found.actions || found.executable_actions || Object.values(found).find(Array.isArray) || [];
        const keys = list.filter((item) => item?.id && (item.controller || "Keypad") === "Keypad").map(toKey);
        notes.push(`Keys: ${keys.length} of ${list.length}`);
        if (!list.length) notes.push(`Answer: ${JSON.stringify(found).slice(0, 400)}`);
        else notes.push(`A key has: ${Object.keys(list[0]).join(", ")}`);
        return { state: keys.length ? "ready" : "empty", version: link.app?.version || "", keys, notes };
      } catch (error) {
        notes.push(`Listing keys: ${error.message}`);
        disconnect();
        return { state: "failed", keys: [], notes };
      }
    },

    /** Presses one key, as a finger would. */
    async press(id) {
      const started = Date.now();
      try {
        if (!link && (await connect()) !== "ready") throw new Error("Stream Deck was not found");
        await run(() => {
          const name = pick(PRESS);
          const schema = link.known.find((tool) => tool.name === name).inputSchema || {};
          const field = (schema.required || Object.keys(schema.properties || {})).find((key) => /id$/i.test(key) && key !== "generation_id") || "id";
          return call(name, { [field]: id });
        });
        notes.push(`Press: accepted in ${Date.now() - started} ms`);
        return { ok: true, notes };
      } catch (error) {
        notes.push(`Press: ${error.message}`);
        return { ok: false, problem: error.message, notes };
      }
    },

    close: disconnect,
  };
}

module.exports = { createStreamDeck };
