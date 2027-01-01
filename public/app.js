"use strict";

const STATUSES = ["backlog", "in-progress", "blocked", "review", "done"];
const STATUS_LABELS = {
  backlog: "Backlog",
  "in-progress": "In progress",
  blocked: "Blocked",
  review: "In review",
  done: "Done",
};
const TYPE_LABELS = { story: "Story", bug: "Bug", chore: "Chore" };
let board = null;
let toastTimer = null;

const $ = (selector, root = document) => root.querySelector(selector);
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
})[character]);

async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || `Request failed (${response.status}).`);
  return result;
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("visible");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove("visible"), 2800);
}

function formatDate(value) {
  return new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function elapsedLabel(timestamp) {
  const elapsedHours = Math.max(0, Math.floor((Date.now() - Date.parse(timestamp)) / 3_600_000));
  if (elapsedHours < 1) return "Moved just now";
  if (elapsedHours < 24) return `Moved ${elapsedHours}h ago`;
  const days = Math.floor(elapsedHours / 24);
  return `Moved ${days}d ago`;
}

function blockedAgeLabel(hours) {
  if (hours < 1) return "Blocked less than 1h";
  if (hours < 24) return `Blocked ${hours}h`;
  const days = Math.floor(hours / 24);
  const remaining = hours % 24;
  return remaining ? `Blocked ${days}d ${remaining}h` : `Blocked ${days}d`;
}

function ownerInitials(owner) {
  return owner.split(/[\s-]+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join("");
}

function renderSprint() {
  const { sprint, metrics } = board;
  $("#sprint-name").textContent = sprint.name;
  $("#sprint-goal").textContent = sprint.goal;
  $("#sprint-goal-short").textContent = sprint.goal;
  $("#sprint-date-range").textContent = `${formatDate(sprint.startDate)} — ${formatDate(sprint.endDate)}`;
  $("#sprint-progress").value = metrics.progressPercent;
  $("#progress-value").textContent = `${metrics.progressPercent}%`;
  const daysLeft = Math.ceil((Date.parse(`${sprint.endDate}T23:59:59`) - Date.now()) / 86_400_000);
  $("#sprint-days").textContent = daysLeft >= 0 ? `${daysLeft} DAYS LEFT` : "SPRINT ENDED";

  $("#metric-planned").textContent = metrics.plannedPoints;
  $("#metric-done").textContent = metrics.completedPoints;
  $("#metric-done-caption").textContent = `${metrics.completedPoints} of ${metrics.plannedPoints} committed points`;
  $("#metric-wip").textContent = metrics.activeWip;
  $("#metric-blocked").textContent = metrics.blocked.filter((item) => item.blockedHours >= 24).length;

  const banner = $("#signal-banner");
  const longBlocked = metrics.blocked.filter((item) => item.blockedHours >= 24);
  banner.classList.remove("is-clear", "is-risk");
  if (longBlocked.length) {
    banner.classList.add("is-risk");
    $("#signal-count").textContent = longBlocked.length;
    $("#signal-title").textContent = `${longBlocked.length} blocker${longBlocked.length === 1 ? "" : "s"} waiting over 24 hours`;
    $("#signal-description").textContent = `Start with ${longBlocked[0].id}: ${longBlocked[0].nextAction}`;
  } else if (metrics.agingCount) {
    banner.classList.add("is-risk");
    $("#signal-count").textContent = metrics.agingCount;
    $("#signal-title").textContent = `${metrics.agingCount} item${metrics.agingCount === 1 ? "" : "s"} may need a check-in`;
    $("#signal-description").textContent = "Work has been in the same active state for two days or more.";
  } else {
    banner.classList.add("is-clear");
    $("#signal-count").textContent = "0";
    $("#signal-title").textContent = "No long-lived blockers detected";
    $("#signal-description").textContent = "Keep the daily check-in focused on work movement and the next helpful action.";
  }
}

function renderCard(item) {
  const blockedHours = item.status === "blocked"
    ? Math.max(0, Math.floor((Date.now() - Date.parse(item.blockedAt)) / 3_600_000))
    : 0;
  const overdue = item.status === "blocked" && blockedHours >= 24;
  const statusOptions = STATUSES.map((status) => `<option value="${status}"${status === item.status ? " selected" : ""}>${STATUS_LABELS[status]}</option>`).join("");
  return `<article class="work-card${item.status === "blocked" ? " is-blocked" : ""}" data-item-card="${escapeHtml(item.id)}">
    <div class="card-top"><span class="work-id">${escapeHtml(item.id)}</span><span class="card-points">${item.points} pts</span></div>
    <h4>${escapeHtml(item.title)}</h4><p class="work-summary">${escapeHtml(item.summary)}</p>
    <span class="card-type ${escapeHtml(item.type)}">${TYPE_LABELS[item.type]}</span>
    ${item.status === "blocked" ? `<div class="blocker-detail"><strong>${escapeHtml(item.blockerNote)}</strong><small>↳ ${escapeHtml(item.nextAction)}</small><small class="blocker-age">${blockedAgeLabel(blockedHours)}${overdue ? " · NEEDS CHECK-IN" : ""}</small></div>` : ""}
    <div class="card-footer"><span class="owner-name" title="${escapeHtml(item.owner)}"><span class="owner-avatar" aria-hidden="true">${escapeHtml(ownerInitials(item.owner))}</span>${escapeHtml(item.owner)} <small>· ${elapsedLabel(item.statusChangedAt)}</small></span><select class="status-select" id="move-${escapeHtml(item.id)}" data-move-item="${escapeHtml(item.id)}" aria-label="Move ${escapeHtml(item.title)}">${statusOptions}</select></div>
  </article>`;
}

function renderColumns() {
  const query = $("#board-search").value.trim().toLowerCase();
  const visible = board.items.filter((item) => [item.id, item.title, item.summary, item.owner].some((value) => value.toLowerCase().includes(query)));
  $("#item-total").textContent = `${visible.length} ${visible.length === 1 ? "ITEM" : "ITEMS"}`;
  for (const status of STATUSES) {
    const items = visible.filter((item) => item.status === status);
    $(`#count-${status}`).textContent = items.length;
    $(`#cards-${status}`).innerHTML = items.map(renderCard).join("") || `<p class="empty-column">${query ? "No matching work" : "Nothing here yet"}</p>`;
  }
}

function renderBoard() {
  renderSprint();
  renderColumns();
}

async function loadBoard() {
  try {
    board = await requestJson("/api/board");
    renderBoard();
  } catch (error) {
    showToast(`Could not load the sprint board: ${error.message}`);
    $("#signal-title").textContent = "Sprint board unavailable";
    $("#signal-description").textContent = "Check that the FlowSignal server is running, then refresh.";
  }
}

function openBlockDialog(item) {
  const form = $("#block-form");
  form.reset();
  form.elements.itemId.value = item.id;
  $("#block-item-title").textContent = `${item.id} · ${item.title}`;
  $("#block-error").hidden = true;
  $("#block-dialog").showModal();
  form.elements.blockerNote.focus();
}

async function handleMove(select) {
  const id = select.dataset.moveItem;
  const item = board.items.find((candidate) => candidate.id === id);
  if (!item) return;
  const status = select.value;
  if (status === item.status) return;
  if (status === "blocked") {
    select.value = item.status;
    openBlockDialog(item);
    return;
  }
  select.disabled = true;
  try {
    await requestJson(`/api/items/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    await loadBoard();
    showToast(`${id} moved to ${STATUS_LABELS[status].toLowerCase()}.`);
  } catch (error) {
    showToast(`Could not move this item: ${error.message}`);
    await loadBoard();
  }
}

$("#new-item-button").addEventListener("click", () => {
  $("#create-error").hidden = true;
  $("#create-form").reset();
  $("#create-dialog").showModal();
  $("#create-form").elements.title.focus();
});
document.querySelectorAll("[data-close-dialog]").forEach((button) => {
  button.addEventListener("click", () => button.closest("dialog").close());
});
document.querySelectorAll("dialog").forEach((dialog) => {
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
});
$("#create-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const body = Object.fromEntries(new FormData(form));
  body.points = Number(body.points);
  const submit = form.querySelector('[type="submit"]');
  submit.disabled = true;
  $("#create-error").hidden = true;
  try {
    await requestJson("/api/items", { method: "POST", body: JSON.stringify(body) });
    $("#create-dialog").close();
    form.reset();
    await loadBoard();
    showToast("Work item added to the sprint backlog.");
  } catch (error) {
    $("#create-error").textContent = error.message;
    $("#create-error").hidden = false;
  } finally {
    submit.disabled = false;
  }
});
$("#block-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const body = Object.fromEntries(new FormData(form));
  const id = body.itemId;
  delete body.itemId;
  body.status = "blocked";
  const submit = form.querySelector('[type="submit"]');
  submit.disabled = true;
  $("#block-error").hidden = true;
  try {
    await requestJson(`/api/items/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(body) });
    $("#block-dialog").close();
    form.reset();
    await loadBoard();
    showToast("Blocker captured with a next action.");
  } catch (error) {
    $("#block-error").textContent = error.message;
    $("#block-error").hidden = false;
  } finally {
    submit.disabled = false;
  }
});
$(".board-columns").addEventListener("change", (event) => {
  if (event.target.matches("[data-move-item]")) handleMove(event.target);
});
$("#board-search").addEventListener("input", renderColumns);
document.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    $("#board-search").focus();
  }
});

loadBoard();
