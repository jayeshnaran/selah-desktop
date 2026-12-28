const assert = require("node:assert");
const test = require("node:test");
const { createStreamDeck } = require("../src/stream-deck");
const { pipeName, version7, version8 } = require("./fake-stream-deck");

const NOWHERE = "http://127.0.0.1:9/mcp";
test("version 8: lists keys and presses one once", async () => {
  const fake = await version8();
  const deck = createStreamDeck({ address: fake.address, pipe: pipeName() });
  const found = await deck.look();
  assert.deepEqual([found.state, found.version, found.keys], ["ready", "8.0.0", [{ id: "k1", title: "Sunday playlist" }]]);
  assert.ok((await deck.press("k1")).ok);
  assert.deepEqual(fake.state.presses, ["k1"]);
  const wrong = await deck.press("gone");
  assert.deepEqual([wrong.ok, wrong.problem], [false, "Action not found"]);
  fake.state.session = 2;
  assert.ok((await deck.press("k1")).ok, "works after Stream Deck restarts");
  assert.equal(fake.state.presses.length, 2);
  deck.close();
  fake.stop();
});

test("version 8 with the MCP Deck off says so", async () => {
  const fake = await version8({ deckOn: false });
  const deck = createStreamDeck({ address: fake.address, pipe: pipeName() });
  assert.equal((await deck.look()).state, "deck-off");
  assert.equal((await deck.press("k1")).ok, false);
  fake.stop();
});

test("version 7.4: uses the pipe, whatever the key's id is called", async () => {
  for (const field of ["id", "action_id", "actionId"]) {
    const fake = await version7(field);
    const deck = createStreamDeck({ address: NOWHERE, pipe: fake.pipe });
    const found = await deck.look();
    assert.deepEqual([found.state, found.keys[0].id], ["ready", "k1"]);
    fake.state.sockets.forEach((socket) => socket.destroy());
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.ok((await deck.press("k1")).ok, "reconnects");
    assert.deepEqual(fake.state.presses, ["k1"]);
    deck.close();
    fake.stop();
  }
});

test("without Stream Deck it says so quickly", async () => {
  const started = Date.now();
  const deck = createStreamDeck({ address: NOWHERE, pipe: pipeName() });
  assert.equal((await deck.look()).state, "not-found");
  assert.equal((await deck.press("k1")).problem, "Stream Deck was not found");
  assert.ok(Date.now() - started < 6000);
});
