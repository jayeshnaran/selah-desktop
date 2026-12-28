// Stand-ins for the two versions of Elgato's Stream Deck app, for tests only.
const http = require("node:http");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");

let count = 0;
// On Windows this is a real named pipe, as the Stream Deck app uses.
const pipeName = () => (process.platform === "win32" ? `\\\\.\\pipe\\selah-test-${process.pid}-${++count}` : path.join(os.tmpdir(), `selah-${process.pid}-${++count}.sock`));
const ACTION = { id: "k1", title: "Sunday\nplaylist", controller: "Keypad" };
const listen = (server, ...where) => new Promise((resolve) => server.listen(...where, resolve));

/** Behaves like Stream Deck 8: sessions, a task id on every call, answers as an open event stream. */
async function version8({ deckOn = true, port = 0 } = {}) {
  const state = { presses: [], session: 1, deletes: 0 };
  const server = http.createServer(async (request, response) => {
    if (request.method === "DELETE") return void (state.deletes++, response.end());
    let body = "";
    for await (const chunk of request) body += chunk;
    const { id, method, params } = JSON.parse(body);
    const current = `s${state.session}`;
    const send = (message) => {
      response.writeHead(200, { "content-type": "text/event-stream", "mcp-session-id": current });
      response.write(": connected\n\ndata: {\"jsonrpc\":\"2.0\",\"method\":\"notifications/x\"}\r\n\r\n");
      response.write(`event: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", id, ...message })}\n\n`);
    };
    if (method === "initialize") return send({ result: { serverInfo: { name: "Stream Deck", version: "8.0.0" } } });
    if (request.headers["mcp-session-id"] !== current) return void response.writeHead(404).end();
    if (id === undefined) return void response.writeHead(202).end();
    if (method === "tools/list") return send({ result: { tools: ["generation_start", "action_list_executable", ...(deckOn ? ["action_execute"] : [])].map((name) => ({ name })) } });
    if (params.name === "generation_start") return send({ result: { structuredContent: { generation_id: `g${state.session}` } } });
    if (params.arguments.generation_id !== `g${state.session}`) return send({ result: { isError: true, content: [{ type: "text", text: "error: unknown_generation_id" }] } });
    if (params.name === "action_list_executable") return send({ result: { structuredContent: { actions: [ACTION, { id: "dial", controller: "Encoder" }] } } });
    if (params.arguments.id !== "k1") return send({ result: { isError: true, content: [{ type: "text", text: "Action not found" }] } });
    state.presses.push(params.arguments.id);
    return send({ result: { structuredContent: { status: "ok" } } });
  });
  await listen(server, port, "127.0.0.1");
  return { state, address: `http://127.0.0.1:${server.address().port}/mcp`, stop: () => (server.closeAllConnections(), server.close()) };
}

/** Behaves like Stream Deck 7.4: one line of JSON per message, split anywhere. */
async function version7(field = "id") {
  const state = { presses: [], sockets: new Set() };
  const pipe = pipeName();
  const server = net.createServer((socket) => {
    state.sockets.add(socket);
    let text = "";
    socket.on("error", () => {});
    socket.on("data", (chunk) => {
      const lines = (text + chunk).split("\n");
      text = lines.pop();
      for (const line of lines) {
        const { id, method, toolName, arguments: args } = JSON.parse(line);
        let answer = { result: {} };
        if (method === "tools_list") answer = { result: { tools: [{ name: "get_executable_actions" }, { name: "execute_action", inputSchema: { properties: { [field]: {} }, required: [field] } }] } };
        if (toolName === "get_executable_actions") answer = { result: { content: [{ type: "text", text: JSON.stringify({ actions: [ACTION] }) }] } };
        if (toolName === "execute_action") state.presses.push(args[field]);
        const reply = Buffer.from(`${JSON.stringify({ id, note: "é", ...answer })}\n`);
        socket.write(reply.subarray(0, 60));
        setTimeout(() => socket.write(reply.subarray(60)), 5);
      }
    });
  });
  await listen(server, pipe);
  return { state, pipe, stop: () => (state.sockets.forEach((socket) => socket.destroy()), server.close()) };
}

module.exports = { pipeName, version7, version8 };
