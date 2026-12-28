const assert = require("node:assert");
const test = require("node:test");
const { isOwnPage, needsBrowserSignIn, pickDisplay, screenOf } = require("../src/rules");

const O = "https://selah.example";

test("only Selah's own screens open as screens", () => {
  assert.equal(screenOf(`${O}/output/p1`, O), "audience");
  assert.equal(screenOf(`${O}/stage/local-1?x=1`, O), "stage");
  for (const bad of [`${O}/output`, `${O}/present/p1`, "https://evil.example/output/p1", `${O}.evil.example/output/p1`, "nonsense"]) assert.equal(screenOf(bad, O), null);
});

test("provider sign-in goes to the browser, email sign-in stays", () => {
  for (const url of [`${O}/api/apps/auth/login?app_id=1`, `${O}/api/apps/auth/microsoft/login`, `${O}/api/apps/abc/auth/sso/login`, "https://accounts.google.com/o/oauth2"]) assert.ok(needsBrowserSignIn(url, O), url);
  for (const url of [`${O}/login`, `${O}/?access_token=x`, "https://accounts.google.com.evil.example/"]) assert.ok(!needsBrowserSignIn(url, O), url);
});

test("own pages are matched by full origin", () => {
  assert.ok(isOwnPage(`${O}/songs`, O));
  assert.ok(!isOwnPage("http://selah.example/", O));
  assert.ok(!isOwnPage("file:///etc/passwd", O));
});

test("screens never land on the operator's display", () => {
  const displays = [{ id: 1 }, { id: 2 }, { id: 3 }];
  assert.equal(pickDisplay({ displays, operatorId: 1 }).id, 2);
  assert.equal(pickDisplay({ displays, operatorId: 1, takenIds: [2] }).id, 3);
  assert.equal(pickDisplay({ displays, operatorId: 1, chosenId: 3 }).id, 3);
  assert.equal(pickDisplay({ displays, operatorId: 3, chosenId: 3 }).id, 1);
  assert.equal(pickDisplay({ displays: [{ id: 1 }], operatorId: 1, chosenId: 2 }), null);
});
