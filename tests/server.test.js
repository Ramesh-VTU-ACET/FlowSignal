"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { createFlowServer } = require("../server");

async function startTestServer(t, options = {}) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "flowsignal-test-"));
  const server = createFlowServer({
    dataFile: path.join(directory, "board.json"),
    ...options,
  });
  server.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  t.after(async () => {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    await fs.rm(directory, { recursive: true, force: true });
  });
  return {
    server,
    url: `http://127.0.0.1:${server.address().port}`,
    dataFile: path.join(directory, "board.json"),
  };
}

async function getJson(url, options) {
  const response = await fetch(url, options);
  return { response, body: await response.json() };
}

function createItem(title, extra = {}) {
  return {
    title,
    summary: "Deliver a small, testable improvement for the team.",
    owner: "Demo team",
    type: "story",
    points: 3,
    ...extra,
  };
}

test("serves the sprint board, seed work, and visible flow metrics", async (t) => {
  const { url } = await startTestServer(t);
  const page = await fetch(url);
  assert.equal(page.status, 200);
  assert.match(page.headers.get("content-security-policy"), /default-src 'self'/);
  assert.match(await page.text(), /Sprint board/);

  const { response, body } = await getJson(`${url}/api/board`);
  assert.equal(response.status, 200);
  assert.equal(body.sprint.name, "Sprint 08");
  assert.ok(body.items.some((item) => item.status === "blocked"));
  assert.equal(body.metrics.plannedPoints, 21);
  assert.equal(body.metrics.blockedCount, 1);
});

test("creates work items durably and serializes concurrent additions", async (t) => {
  const { url, dataFile } = await startTestServer(t);
  const additions = await Promise.all([
    getJson(`${url}/api/items`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(createItem("Add trace context")) }),
    getJson(`${url}/api/items`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(createItem("Document retry limits")) }),
  ]);
  assert.deepEqual(additions.map(({ response }) => response.status), [201, 201]);
  const { body } = await getJson(`${url}/api/board`);
  assert.ok(body.items.some((item) => item.title === "Add trace context"));
  assert.ok(body.items.some((item) => item.title === "Document retry limits"));

  const saved = JSON.parse(await fs.readFile(dataFile, "utf8"));
  assert.equal(saved.items.filter((item) => item.status === "backlog").length, 3);
});

test("records an actionable blocker, ages it, and clears it when work resumes", async (t) => {
  let time = new Date("2027-01-01T00:00:00.000Z");
  const { url } = await startTestServer(t, { now: () => new Date(time) });
  const created = await getJson(`${url}/api/items`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(createItem("Add service health endpoint")),
  });
  const id = created.body.item.id;
  const blocked = await getJson(`${url}/api/items/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      status: "blocked",
      blockerNote: "The test environment is not available.",
      nextAction: "Platform team to share a test window.",
    }),
  });
  assert.equal(blocked.body.item.status, "blocked");
  assert.equal(blocked.body.item.nextAction, "Platform team to share a test window.");

  time = new Date(time.getTime() + 25 * 60 * 60 * 1000);
  const aged = await getJson(`${url}/api/board`);
  assert.ok(aged.body.metrics.blocked.some((item) => item.id === id && item.blockedHours === 25));

  const resumed = await getJson(`${url}/api/items/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: "in-progress" }),
  });
  assert.equal(resumed.body.item.status, "in-progress");
  assert.equal(resumed.body.item.blockedAt, null);
  assert.equal(resumed.body.item.blockerNote, "");
});

test("rejects malformed work items and workflow states with actionable errors", async (t) => {
  const { url } = await startTestServer(t);
  const missingTitle = await getJson(`${url}/api/items`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(createItem("  ")),
  });
  assert.equal(missingTitle.response.status, 400);
  assert.match(missingTitle.body.error, /Title is required/);

  const invalidState = await getJson(`${url}/api/items/FS-108`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: "teleported" }),
  });
  assert.equal(invalidState.response.status, 400);
  assert.match(invalidState.body.error, /valid workflow status/);

  const missingBlocker = await getJson(`${url}/api/items/FS-108`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: "blocked", blockerNote: "A dependency is missing." }),
  });
  assert.equal(missingBlocker.response.status, 400);
  assert.match(missingBlocker.body.error, /Next action is required/);
});
