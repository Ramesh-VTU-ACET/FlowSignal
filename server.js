"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const http = require("node:http");
const path = require("node:path");

const STATUSES = ["backlog", "in-progress", "blocked", "review", "done"];
const TYPES = ["story", "bug", "chore"];
const POINTS = [1, 2, 3, 5, 8, 13];
const MAX_BODY_BYTES = 16 * 1024;
const STATIC_FILES = {
  "/": ["index.html", "text/html; charset=utf-8"],
  "/index.html": ["index.html", "text/html; charset=utf-8"],
  "/app.js": ["app.js", "text/javascript; charset=utf-8"],
  "/styles.css": ["styles.css", "text/css; charset=utf-8"],
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function subtractHours(date, hours) {
  return new Date(date.getTime() - hours * 60 * 60 * 1000).toISOString();
}

function buildSeedBoard(now) {
  const timestamp = now.toISOString();
  const item = (id, title, summary, type, owner, points, status, ageHours, extra = {}) => ({
    id,
    title,
    summary,
    type,
    owner,
    points,
    status,
    createdAt: subtractHours(now, ageHours + 30),
    updatedAt: subtractHours(now, ageHours),
    statusChangedAt: subtractHours(now, ageHours),
    completedAt: status === "done" ? subtractHours(now, ageHours) : null,
    blockedAt: status === "blocked" ? subtractHours(now, ageHours) : null,
    blockerNote: extra.blockerNote || "",
    nextAction: extra.nextAction || "",
  });
  const sprintStart = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const sprintEnd = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return {
    version: 1,
    sprint: {
      name: "Sprint 08",
      goal: "Make deployment previews easier to trust and recover.",
      startDate: sprintStart,
      endDate: sprintEnd,
    },
    items: [
      item("FS-108", "Add deployment preview health", "Show whether a preview environment is ready before QA begins.", "story", "N. Patel", 5, "in-progress", 10),
      item("FS-109", "Make job retries idempotent", "Prevent duplicate work when a worker retries after a timeout.", "bug", "A. Kim", 8, "blocked", 31, {
        blockerNote: "The shared staging queue is not provisioned for retry tests.",
        nextAction: "Platform owner to enable the queue and share a test window.",
      }),
      item("FS-110", "Document webhook replay", "Clarify the replay contract and expected response codes.", "chore", "J. Lee", 3, "review", 5),
      item("FS-111", "Add request correlation IDs", "Carry a request identifier through service logs.", "story", "M. Rao", 3, "in-progress", 58),
      item("FS-112", "Surface retry-after headers", "Return a consistent retry hint when a client is throttled.", "bug", "T. Shah", 2, "backlog", 21),
      item("FS-113", "Persist delivery attempt count", "Store the attempt number with each outbound delivery.", "story", "A. Kim", 2, "done", 26),
    ],
    updatedAt: timestamp,
  };
}

function validateBoard(board) {
  if (!board || board.version !== 1 || !board.sprint || !Array.isArray(board.items)) {
    throw new Error("The saved FlowSignal board has an unsupported or invalid format.");
  }
  for (const item of board.items) {
    if (!item || typeof item.id !== "string" || !STATUSES.includes(item.status)) {
      throw new Error("The saved FlowSignal board contains an invalid work item.");
    }
  }
  return board;
}

function hoursSince(timestamp, now) {
  const value = Date.parse(timestamp);
  return Number.isFinite(value) ? Math.max(0, (now.getTime() - value) / 3_600_000) : 0;
}

function calculateMetrics(board, now) {
  const committed = board.items.filter((item) => item.status !== "backlog");
  const done = committed.filter((item) => item.status === "done");
  const blocked = board.items
    .filter((item) => item.status === "blocked")
    .map((item) => ({ ...item, blockedHours: Math.floor(hoursSince(item.blockedAt, now)) }))
    .sort((first, second) => second.blockedHours - first.blockedHours);
  const aging = board.items.filter((item) => {
    if (item.status === "blocked") return hoursSince(item.blockedAt, now) >= 24;
    if (item.status === "in-progress" || item.status === "review") return hoursSince(item.statusChangedAt, now) >= 48;
    return false;
  });
  const plannedPoints = committed.reduce((sum, item) => sum + item.points, 0);
  const completedPoints = done.reduce((sum, item) => sum + item.points, 0);
  const activeWip = board.items.filter((item) => item.status === "in-progress" || item.status === "review").length;
  return {
    plannedPoints,
    completedPoints,
    progressPercent: plannedPoints ? Math.round((completedPoints / plannedPoints) * 100) : 0,
    activeWip,
    blockedCount: blocked.length,
    agingCount: aging.length,
    blocked,
  };
}

async function writeBoardAtomically(dataFile, board) {
  await fs.mkdir(path.dirname(dataFile), { recursive: true });
  const temporaryFile = `${dataFile}.${process.pid}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(temporaryFile, `${JSON.stringify(board, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
  try {
    await fs.rename(temporaryFile, dataFile);
  } catch (error) {
    await fs.rm(temporaryFile, { force: true });
    throw error;
  }
}

function sendJson(response, status, value) {
  response.writeHead(status, {
    "Cache-Control": "no-store",
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(JSON.stringify(value));
}

async function readJsonBody(request) {
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new HttpError(413, "Request body is too large.");
    chunks.push(chunk);
  }
  if (!size) throw new HttpError(400, "A JSON request body is required.");
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!body || Array.isArray(body) || typeof body !== "object") throw new Error("Expected an object.");
    return body;
  } catch {
    throw new HttpError(400, "Request body must be valid JSON.");
  }
}

function requiredText(value, label, maxLength) {
  if (typeof value !== "string") throw new HttpError(400, `${label} is required.`);
  const clean = value.trim();
  if (!clean) throw new HttpError(400, `${label} is required.`);
  if (clean.length > maxLength) throw new HttpError(400, `${label} must be ${maxLength} characters or fewer.`);
  return clean;
}

function createFlowServer(options = {}) {
  const dataFile = path.resolve(options.dataFile || path.join(__dirname, "data", "board.json"));
  const staticDir = path.resolve(options.staticDir || path.join(__dirname, "public"));
  const now = options.now || (() => new Date());
  let board;
  let mutationQueue = Promise.resolve();

  const ready = (async () => {
    try {
      const saved = await fs.readFile(dataFile, "utf8");
      board = validateBoard(JSON.parse(saved));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      board = buildSeedBoard(now());
      await writeBoardAtomically(dataFile, board);
    }
  })();

  function mutateBoard(mutator) {
    const operation = mutationQueue.then(async () => {
      await ready;
      const draft = JSON.parse(JSON.stringify(board));
      const result = mutator(draft);
      draft.updatedAt = now().toISOString();
      await writeBoardAtomically(dataFile, draft);
      board = draft;
      return result;
    });
    mutationQueue = operation.then(() => undefined, () => undefined);
    return operation;
  }

  async function handleApi(request, response, pathname) {
    await ready;
    if (request.method === "GET" && pathname === "/api/board") {
      sendJson(response, 200, { sprint: board.sprint, items: board.items, metrics: calculateMetrics(board, now()) });
      return;
    }

    if (request.method === "POST" && pathname === "/api/items") {
      const body = await readJsonBody(request);
      const title = requiredText(body.title, "Title", 90);
      const summary = requiredText(body.summary, "Summary", 240);
      const owner = requiredText(body.owner, "Owner", 40);
      if (!TYPES.includes(body.type)) throw new HttpError(400, "Choose a valid work item type.");
      if (!POINTS.includes(body.points)) throw new HttpError(400, "Choose a valid Fibonacci estimate.");
      const created = await mutateBoard((draft) => {
        const timestamp = now().toISOString();
        let id;
        do {
          id = `FS-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
        } while (draft.items.some((candidate) => candidate.id === id));
        const item = {
          id,
          title,
          summary,
          owner,
          type: body.type,
          points: body.points,
          status: "backlog",
          createdAt: timestamp,
          updatedAt: timestamp,
          statusChangedAt: timestamp,
          completedAt: null,
          blockedAt: null,
          blockerNote: "",
          nextAction: "",
        };
        draft.items.unshift(item);
        return item;
      });
      sendJson(response, 201, { item: created });
      return;
    }

    const itemRoute = pathname.match(/^\/api\/items\/([^/]+)$/);
    if (request.method === "PATCH" && itemRoute) {
      let id;
      try {
        id = decodeURIComponent(itemRoute[1]);
      } catch {
        throw new HttpError(400, "Work item ID is invalid.");
      }
      const body = await readJsonBody(request);
      if (!STATUSES.includes(body.status)) throw new HttpError(400, "Choose a valid workflow status.");
      const changed = await mutateBoard((draft) => {
        const item = draft.items.find((candidate) => candidate.id === id);
        if (!item) throw new HttpError(404, "Work item was not found.");
        const timestamp = now().toISOString();
        if (body.status === "blocked") {
          item.blockerNote = requiredText(body.blockerNote, "Blocker detail", 180);
          item.nextAction = requiredText(body.nextAction, "Next action", 180);
          item.blockedAt = item.status === "blocked" && item.blockedAt ? item.blockedAt : timestamp;
        } else {
          item.blockerNote = "";
          item.nextAction = "";
          item.blockedAt = null;
        }
        if (item.status !== body.status) item.statusChangedAt = timestamp;
        item.status = body.status;
        item.updatedAt = timestamp;
        item.completedAt = body.status === "done" ? timestamp : null;
        return item;
      });
      sendJson(response, 200, { item: changed });
      return;
    }

    if (request.method !== "GET" && (pathname.startsWith("/api/"))) {
      sendJson(response, 405, { error: "Method not allowed." });
      return;
    }
    sendJson(response, 404, { error: "API endpoint was not found." });
  }

  async function handleStatic(request, response, pathname) {
    if (request.method !== "GET" && request.method !== "HEAD") {
      sendJson(response, 405, { error: "Method not allowed." });
      return;
    }
    const entry = STATIC_FILES[pathname];
    if (!entry) {
      sendJson(response, 404, { error: "Page was not found." });
      return;
    }
    const [fileName, contentType] = entry;
    const body = await fs.readFile(path.join(staticDir, fileName));
    response.writeHead(200, {
      "Cache-Control": "no-cache",
      "Content-Security-Policy": "default-src 'self'; connect-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'",
      "Content-Type": contentType,
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
    });
    response.end(request.method === "HEAD" ? undefined : body);
  }

  const server = http.createServer(async (request, response) => {
    try {
      const url = new URL(request.url, "http://127.0.0.1");
      if (url.pathname.startsWith("/api/")) {
        await handleApi(request, response, url.pathname);
      } else {
        await handleStatic(request, response, url.pathname);
      }
    } catch (error) {
      if (error instanceof HttpError) {
        sendJson(response, error.status, { error: error.message });
      } else {
        console.error("FlowSignal request failed:", error);
        sendJson(response, 500, { error: "The request could not be completed. Check the server log for details." });
      }
    }
  });

  return server;
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  const server = createFlowServer();
  server.listen(port, "127.0.0.1", () => {
    console.log(`FlowSignal is running at http://127.0.0.1:${port}`);
  });
}

module.exports = { createFlowServer, calculateMetrics };
