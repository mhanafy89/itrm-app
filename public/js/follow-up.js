// ---- Follow-up screen: flag records whose current stage's planned end date ----
// ---- is overdue or due within the next few days.                            ----
const STAGE_DUE_DATE_FIELDS = {
  ba: { field: "analysis_planned_end_date", label: "Analysis Planned End" },
  analysis: { field: "analysis_planned_end_date", label: "Analysis Planned End" },
  development: { field: "dev_planned_end_date", label: "Dev Planned End" },
  qa: { field: "qa_planned_end_date", label: "QA Planned End" },
  uat: { field: "uat_planned_date", label: "UAT Planned End" },
  cab: { field: "cab_date", label: "CAB Date" },
  deployment: { field: "deployment_planned_end_date", label: "Deployment Planned End" },
};

const FOLLOWUP_DONE_STATUSES = new Set(["compeleted", "completed", "cancelled", "canceled"]);
const FOLLOWUP_THRESHOLD_DAYS = 5;

function daysRemaining(dateStr) {
  const due = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(due.getTime())) return null;
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((due.getTime() - today) / 86400000);
}

// ---- Aging / staleness: flags open records with no update in a while. ----
const STALE_THRESHOLD_DAYS = 14;

function parseDateLoose(s) {
  if (!s) return null;
  let iso = s;
  if (!s.includes("T")) iso = s.length <= 10 ? s : s.replace(" ", "T") + "Z";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

function daysSince(dtStr) {
  const d = parseDateLoose(dtStr);
  if (!d) return null;
  return Math.floor((Date.now() - d.getTime()) / 86400000);
}

// Adds computed age_days/is_stale fields to each row, based on updated_at.
function enrichAging(rows) {
  for (const r of rows) {
    r.age_days = daysSince(r.updated_at);
    r.is_stale = !isDoneStatus(r.status) && r.age_days != null && r.age_days >= STALE_THRESHOLD_DAYS ? 1 : 0;
  }
  return rows;
}

function computeFollowupRows() {
  const includeIncidents = document.getElementById("followupIncludeIncidents").checked;
  const sources = [{ type: "requests", rows: state.requests, idField: "br_no" }];
  if (includeIncidents) sources.push({ type: "incidents", rows: state.incidents, idField: "incident_id" });

  const out = [];
  for (const { type, rows, idField } of sources) {
    for (const r of rows) {
      const mapping = STAGE_DUE_DATE_FIELDS[String(r.stage || "").trim().toLowerCase()];
      if (!mapping) continue;
      const dateValue = r[mapping.field];
      if (!dateValue) continue;
      if (FOLLOWUP_DONE_STATUSES.has(String(r.status || "").trim().toLowerCase())) continue;
      const remaining = daysRemaining(dateValue);
      if (remaining === null || remaining > FOLLOWUP_THRESHOLD_DAYS) continue;
      out.push({ type, idField, record: r, refNo: r[idField], dueLabel: mapping.label, dueDate: dateValue, remaining });
    }
  }
  out.sort((a, b) => a.remaining - b.remaining);
  return out;
}

function followupRemainingLabel(remaining) {
  if (remaining < 0) return `${Math.abs(remaining)}d overdue`;
  if (remaining === 0) return "Due today";
  return `${remaining}d left`;
}

function renderFollowupTable() {
  const tbody = document.getElementById("followupBody");
  const footer = document.getElementById("followupFooter");
  const rows = computeFollowupRows();

  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="12" class="empty">Nothing overdue or due soon.</td></tr>`;
    footer.textContent = "0 records";
    return;
  }
  footer.textContent = `${rows.length} record${rows.length !== 1 ? "s" : ""}`;

  tbody.innerHTML = rows.map((f) => {
    const r = f.record;
    const cls = f.remaining < 0 ? "followup-overdue" : "followup-soon";
    return `<tr class="clickable-row ${cls}" data-type="${f.type}" data-id="${r.id}">
      <td>${f.type === "incidents" ? "Incident" : "BR"}</td>
      <td>${escapeHtml(f.refNo)}</td>
      <td>${escapeHtml(r.cr)}</td>
      <td class="td-wrap">${escapeHtml(r.title)}</td>
      <td>${escapeHtml(r.business_unit)}</td>
      <td>${escapeHtml(r.stage)}</td>
      <td>${escapeHtml(r.status)}</td>
      <td>${escapeHtml(r.priority)}</td>
      <td>${escapeHtml(f.dueLabel)}: ${escapeHtml(f.dueDate)}</td>
      <td><span class="followup-badge ${cls}">${followupRemainingLabel(f.remaining)}</span></td>
      <td>${escapeHtml(r.tech_owner)}</td>
      <td>${escapeHtml(r.rm)}</td>
    </tr>`;
  }).join("");
}

async function loadFollowupData() {
  const tasks = [loadRequests()];
  if (document.getElementById("followupIncludeIncidents").checked) tasks.push(loadIncidents());
  await Promise.all(tasks);
  renderFollowupTable();
}

function openFollowupRecord(type, id) {
  const record = (type === "incidents" ? state.incidents : state.requests).find((r) => r.id === id);
  if (record) openViewPanel(record, type === "incidents" ? "incidents" : "requests");
}

function wireFollowupEvents() {
  document.getElementById("followupBody").addEventListener("click", (e) => {
    const row = e.target.closest("tr[data-id]");
    if (row) openFollowupRecord(row.dataset.type, Number(row.dataset.id));
  });
  document.getElementById("followupRefreshBtn").addEventListener("click", loadFollowupData);
  document.getElementById("followupIncludeIncidents").addEventListener("change", loadFollowupData);
}

// ---- My Follow-ups screen: records the current user chose to bookmark. ----
const MY_FOLLOWUPS_SORT = { key: "refNo", direction: "asc" };

function computeMyFollowupRows() {
  const sources = [
    { type: "requests", rows: state.requests, idField: "br_no" },
    { type: "incidents", rows: state.incidents, idField: "incident_id" },
  ];
  const out = [];
  for (const { type, rows, idField } of sources) {
    const followedIds = followedSetForType(type);
    for (const r of rows) {
      if (followedIds.has(r.id)) out.push({ type, idField, record: r, refNo: r[idField] });
    }
  }
  return out;
}

function setMyFollowupFilterOptions(selectId, defaultLabel, options) {
  const select = document.getElementById(selectId);
  const oldValue = select.value;
  select.innerHTML = `<option value="">${escapeHtml(defaultLabel)}</option>` + options
    .map(([value, label]) => `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`).join("");
  if (options.some(([value]) => value === oldValue)) select.value = oldValue;
}

function populateMyFollowupFilters(rows) {
  const units = new Map();
  const priorities = new Map();
  const stages = new Map();
  const statuses = new Map();
  for (const { record } of rows) {
    if (record.business_unit_id != null) units.set(String(record.business_unit_id), record.business_unit || "(Unnamed)");
    else units.set("__none__", "Unassigned");
    if (record.priority_id != null) priorities.set(String(record.priority_id), record.priority || "(Unnamed)");
    else priorities.set("__none__", "Unassigned");
    stages.set(String(record.stage || "Unspecified"), String(record.stage || "Unspecified"));
    statuses.set(String(record.status || "Unspecified"), String(record.status || "Unspecified"));
  }
  setMyFollowupFilterOptions("myFollowupsBusinessUnit", "All Business Units", [...units.entries()].sort((a, b) => a[1].localeCompare(b[1])));
  setMyFollowupFilterOptions("myFollowupsPriority", "All Priorities", [...priorities.entries()].sort((a, b) => a[1].localeCompare(b[1])));
  setMyFollowupFilterOptions("myFollowupsStage", "All Stages", [...stages.entries()].sort((a, b) => a[1].localeCompare(b[1])));
  setMyFollowupFilterOptions("myFollowupsStatus", "All Statuses", [...statuses.entries()].sort((a, b) => a[1].localeCompare(b[1])));
}

function filterMyFollowupRows(rows) {
  const search = document.getElementById("myFollowupsSearch").value.trim().toLowerCase();
  const type = document.getElementById("myFollowupsType").value;
  const unit = document.getElementById("myFollowupsBusinessUnit").value;
  const stage = document.getElementById("myFollowupsStage").value;
  const status = document.getElementById("myFollowupsStatus").value;
  const priority = document.getElementById("myFollowupsPriority").value;
  return rows.filter(({ type: rowType, record, refNo }) => {
    if (type && rowType !== type) return false;
    if (unit === "__none__" ? record.business_unit_id != null : unit && String(record.business_unit_id) !== unit) return false;
    if (priority === "__none__" ? record.priority_id != null : priority && String(record.priority_id) !== priority) return false;
    if (stage && String(record.stage || "Unspecified") !== stage) return false;
    if (status && String(record.status || "Unspecified") !== status) return false;
    if (search && ![refNo, record.cr, record.title].some((value) => String(value || "").toLowerCase().includes(search))) return false;
    return true;
  });
}

function sortMyFollowupRows(rows) {
  const { key, direction } = MY_FOLLOWUPS_SORT;
  const valueFor = (item) => key === "type"
    ? (item.type === "incidents" ? "Incident" : "Business Request")
    : key === "refNo" ? item.refNo : key === "priority_rank" ? item.record.priority_rank : item.record[key];
  return [...rows].sort((a, b) => {
    const av = valueFor(a);
    const bv = valueFor(b);
    if (key === "priority_rank") {
      const aMissing = av === null || av === undefined || av === "";
      const bMissing = bv === null || bv === undefined || bv === "";
      if (aMissing !== bMissing) return aMissing ? 1 : -1;
      if (!aMissing && Number(av) !== Number(bv)) return (Number(av) - Number(bv)) * (direction === "asc" ? 1 : -1);
    }
    const compare = String(av || "").localeCompare(String(bv || ""), undefined, { numeric: true, sensitivity: "base" });
    return direction === "asc" ? compare : -compare;
  });
}

function renderMyFollowupSortIndicators() {
  document.querySelectorAll("#myFollowupsTable th[data-my-followup-sort]").forEach((th) => {
    const active = MY_FOLLOWUPS_SORT.key === th.dataset.myFollowupSort;
    const direction = active ? MY_FOLLOWUPS_SORT.direction : "none";
    th.setAttribute("aria-sort", direction === "none" ? "none" : direction === "asc" ? "ascending" : "descending");
    th.innerHTML = `${escapeHtml(th.dataset.label)}${active ? `<span class="th-sort-arrow">${direction === "asc" ? "▲" : "▼"}</span>` : ""}`;
  });
}

function updateMyFollowupsClearButton() {
  const active = document.getElementById("myFollowupsSearch").value || document.getElementById("myFollowupsType").value ||
    document.getElementById("myFollowupsBusinessUnit").value || document.getElementById("myFollowupsStage").value ||
    document.getElementById("myFollowupsStatus").value ||
    document.getElementById("myFollowupsPriority").value;
  document.getElementById("myFollowupsClearFilters").classList.toggle("hidden", !active);
}

function renderMyFollowupsTable() {
  const tbody = document.getElementById("myFollowupsBody");
  const footer = document.getElementById("myFollowupsFooter");
  renderMyFollowupSortIndicators();
  const allRows = computeMyFollowupRows();
  const rows = sortMyFollowupRows(filterMyFollowupRows(allRows));

  if (!allRows.length) {
    tbody.innerHTML = `<tr><td colspan="10" class="empty">You're not following anything yet. Use the \u2606 star button to follow a request or incident.</td></tr>`;
    footer.textContent = "0 records";
    return;
  }
  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="10" class="empty">No followed records match these filters.</td></tr>`;
    footer.textContent = `0 of ${allRows.length} followed records`;
    return;
  }
  footer.textContent = `${rows.length} of ${allRows.length} followed records`;

  tbody.innerHTML = rows.map((f) => {
    const r = f.record;
    return `<tr class="clickable-row" data-type="${f.type}" data-id="${r.id}">
      <td>${f.type === "incidents" ? "Incident" : "BR"}</td>
      <td>${escapeHtml(f.refNo)}</td>
      <td class="td-wrap">${escapeHtml(r.title)}</td>
      <td>${escapeHtml(r.business_unit)}</td>
      <td>${escapeHtml(r.stage)}</td>
      <td>${escapeHtml(r.status)}</td>
      <td>${escapeHtml(r.priority_rank ?? "")}</td>
      <td>${escapeHtml(r.priority)}</td>
      <td>${escapeHtml(r.tech_owner)}</td>
      <td><button type="button" class="btn btn-ghost myfollowups-unfollow" data-type="${f.type}" data-id="${r.id}">Unfollow</button></td>
    </tr>`;
  }).join("");
}

async function loadMyFollowupsData() {
  await Promise.all([loadRequests(), loadIncidents(), loadFollowedIds()]);
  populateMyFollowupFilters(computeMyFollowupRows());
  updateMyFollowupsClearButton();
  renderMyFollowupsTable();
}

function wireMyFollowupsEvents() {
  document.querySelector("#myFollowupsTable thead").addEventListener("click", (event) => {
    const header = event.target.closest("th[data-my-followup-sort]");
    if (!header) return;
    MY_FOLLOWUPS_SORT.direction = MY_FOLLOWUPS_SORT.key === header.dataset.myFollowupSort && MY_FOLLOWUPS_SORT.direction === "asc" ? "desc" : "asc";
    MY_FOLLOWUPS_SORT.key = header.dataset.myFollowupSort;
    renderMyFollowupsTable();
  });
  document.getElementById("myFollowupsBody").addEventListener("click", (e) => {
    const unfollowBtn = e.target.closest(".myfollowups-unfollow");
    if (unfollowBtn) {
      toggleFollow(unfollowBtn.dataset.type, Number(unfollowBtn.dataset.id), false);
      return;
    }
    const row = e.target.closest("tr[data-id]");
    if (row) openFollowupRecord(row.dataset.type, Number(row.dataset.id));
  });
  document.getElementById("myFollowupsRefreshBtn").addEventListener("click", loadMyFollowupsData);
  for (const id of ["myFollowupsType", "myFollowupsBusinessUnit", "myFollowupsStage", "myFollowupsStatus", "myFollowupsPriority"]) {
    document.getElementById(id).addEventListener("change", () => { updateMyFollowupsClearButton(); renderMyFollowupsTable(); });
  }
  document.getElementById("myFollowupsSearch").addEventListener("input", () => { updateMyFollowupsClearButton(); renderMyFollowupsTable(); });
  document.getElementById("myFollowupsClearFilters").addEventListener("click", () => {
    document.getElementById("myFollowupsSearch").value = "";
    for (const id of ["myFollowupsType", "myFollowupsBusinessUnit", "myFollowupsStage", "myFollowupsStatus", "myFollowupsPriority"]) document.getElementById(id).value = "";
    updateMyFollowupsClearButton();
    renderMyFollowupsTable();
  });
}

// ---- Dashboard screen: KPI tiles + breakdowns summarizing both trackers. ----
function isDoneStatus(status) {
  return FOLLOWUP_DONE_STATUSES.has(String(status || "").trim().toLowerCase());
}

function isClosedRecord(record) {
  const stage = String(record.stage || "").trim().toLowerCase();
  const status = String(record.status || "").trim().toLowerCase();
  return ["deployment", "closed"].includes(stage) && ["completed", "cancelled", "closed"].includes(status);
}

function countBy(rows, key) {
  const counts = new Map();
  for (const r of rows) {
    const label = r[key] && String(r[key]).trim() ? String(r[key]).trim() : "(none)";
    counts.set(label, (counts.get(label) || 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]);
}

function renderBreakdown(containerId, entries, suffix = "") {
  const container = document.getElementById(containerId);
  if (!entries.length) {
    container.innerHTML = `<div class="breakdown-empty">No data.</div>`;
    return;
  }
  const max = Math.max(...entries.map(([, count]) => count));
  container.innerHTML = entries.map(([label, count]) => `
    <div class="breakdown-row">
      <span class="breakdown-label" title="${escapeHtml(label)}">${escapeHtml(label)}</span>
      <div class="breakdown-bar-track"><div class="breakdown-bar-fill" style="width: ${max ? Math.round((count / max) * 100) : 0}%"></div></div>
      <span class="breakdown-count">${count}${suffix}</span>
    </div>`).join("");
}

function dashboardTile(num, label, variant = "") {
  return `<div class="kpi-tile ${variant}"><div class="kpi-num">${num}</div><div class="kpi-lbl">${escapeHtml(label)}</div></div>`;
}

// ---- Cycle-time: average days from submission/creation to close, grouped by a lookup field. ----
function computeAvgCloseDays(rows, groupKey) {
  const sums = new Map(); // label -> { total, count }
  for (const r of rows) {
    if (!isDoneStatus(r.status)) continue;
    const start = parseDateLoose(r.submission_date) || parseDateLoose(r.created_at);
    const end = parseDateLoose(r.closed_date) || parseDateLoose(r.updated_at);
    if (!start || !end) continue;
    const days = Math.round((end.getTime() - start.getTime()) / 86400000);
    if (days < 0) continue;
    const label = r[groupKey] && String(r[groupKey]).trim() ? String(r[groupKey]).trim() : "(none)";
    const cur = sums.get(label) || { total: 0, count: 0 };
    cur.total += days;
    cur.count += 1;
    sums.set(label, cur);
  }
  return [...sums.entries()]
    .map(([label, { total, count }]) => [label, Math.round((total / count) * 10) / 10])
    .sort((a, b) => b[1] - a[1]);
}

// ---- Monthly volume trend: records created vs. closed per month. ----
function monthKeyFromDate(d) {
  return d ? `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}` : null;
}

function monthLabelFromKey(key) {
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleString(undefined, { month: "short", year: "numeric" });
}

function computeMonthlyTrend(rows, months = 6) {
  const now = new Date();
  const keys = [];
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    keys.push(monthKeyFromDate(d));
  }
  const created = Object.fromEntries(keys.map((k) => [k, 0]));
  const closed = Object.fromEntries(keys.map((k) => [k, 0]));
  for (const r of rows) {
    const createdKey = monthKeyFromDate(parseDateLoose(r.submission_date) || parseDateLoose(r.created_at));
    if (createdKey && createdKey in created) created[createdKey]++;
    if (isDoneStatus(r.status)) {
      const closedKey = monthKeyFromDate(parseDateLoose(r.closed_date) || parseDateLoose(r.updated_at));
      if (closedKey && closedKey in closed) closed[closedKey]++;
    }
  }
  return keys.map((k) => ({ label: monthLabelFromKey(k), created: created[k], closed: closed[k] }));
}

function renderMonthlyTrend(containerId, rows) {
  const container = document.getElementById(containerId);
  const maxVal = Math.max(1, ...rows.flatMap((r) => [r.created, r.closed]));
  container.innerHTML = `<table class="trend-table">
    <thead><tr><th>Month</th><th>Created</th><th>Closed</th></tr></thead>
    <tbody>${rows.map((r) => `
      <tr>
        <td>${escapeHtml(r.label)}</td>
        <td><div class="trend-bar-wrap"><div class="trend-bar trend-bar-created" style="width:${Math.round((r.created / maxVal) * 100)}%"></div><span>${r.created}</span></div></td>
        <td><div class="trend-bar-wrap"><div class="trend-bar trend-bar-closed" style="width:${Math.round((r.closed / maxVal) * 100)}%"></div><span>${r.closed}</span></div></td>
      </tr>`).join("")}</tbody></table>`;
}

function renderDashboard() {
  const requests = state.requests;
  const incidents = state.incidents;
  const openRequests = requests.filter((r) => !isDoneStatus(r.status));
  const openIncidents = incidents.filter((r) => !isDoneStatus(r.status));
  const regulatoryOpen = requests.filter((r) => r.regulatory && !isDoneStatus(r.status));
  const followup = computeFollowupRows();
  const overdue = followup.filter((f) => f.remaining < 0);
  const dueSoon = followup.filter((f) => f.remaining >= 0);
  const staleRequests = openRequests.filter((r) => r.is_stale);
  const staleIncidents = openIncidents.filter((r) => r.is_stale);

  document.getElementById("dashboardTiles").innerHTML = [
    dashboardTile(requests.length, "Business Requests"),
    dashboardTile(openRequests.length, "Open Business Requests"),
    dashboardTile(incidents.length, "Incidents"),
    dashboardTile(openIncidents.length, "Open Incidents"),
    dashboardTile(overdue.length, "Overdue", overdue.length ? "kpi-danger" : ""),
    dashboardTile(dueSoon.length, "Due within 5 Days", dueSoon.length ? "kpi-warning" : ""),
    dashboardTile(regulatoryOpen.length, "Open Regulatory BRs"),
    dashboardTile(staleRequests.length, `Stale BRs (${STALE_THRESHOLD_DAYS}+ days)`, staleRequests.length ? "kpi-warning" : ""),
    dashboardTile(staleIncidents.length, `Stale Incidents (${STALE_THRESHOLD_DAYS}+ days)`, staleIncidents.length ? "kpi-warning" : ""),
  ].join("");

  renderBreakdown("dashboardBrStage", countBy(requests, "stage"));
  renderBreakdown("dashboardBrStatus", countBy(requests, "status"));
  renderBreakdown("dashboardBrUnit", countBy(requests, "business_unit"));
  renderBreakdown("dashboardIncStatus", countBy(incidents, "status"));

  renderBreakdown("dashboardAvgCloseUnit", computeAvgCloseDays([...requests, ...incidents], "business_unit"), "d");
  renderBreakdown("dashboardAvgCloseCategory", computeAvgCloseDays(requests, "business_category"), "d");
  renderMonthlyTrend("dashboardTrend", computeMonthlyTrend([...requests, ...incidents]));
}


async function loadDashboardData() {
  const [, , baStats] = await Promise.all([loadRequests(), loadIncidents(), api("/api/business-requests/ba-statistics")]);
  state.baStats = baStats;
  renderDashboard();
  renderBaStatistics();
}

function wireDashboardEvents() {
  document.getElementById("dashboardRefreshBtn").addEventListener("click", loadDashboardData);
}
