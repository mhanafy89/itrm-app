// ---- Follow-up screen: flag records whose current stage's planned end date ----
// ---- is overdue or due within the next few days.                            ----
const STAGE_DUE_DATE_FIELDS = {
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
  renderFollowupSlaTable();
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

function computeSlaRiskRows() {
  const includeIncidents = document.getElementById("followupIncludeIncidents").checked;
  const sources = [{ type: "requests", rows: state.requests, idField: "br_no" }];
  if (includeIncidents) sources.push({ type: "incidents", rows: state.incidents, idField: "incident_id" });

  const out = [];
  for (const { type, rows, idField } of sources) {
    for (const r of rows) {
      if (r.sla_flag === SLA_FLAG_AT_RISK || r.sla_flag === SLA_FLAG_PASSED) out.push({ type, record: r, refNo: r[idField] });
    }
  }
  out.sort((a, b) => (b.record.sla_gap_days ?? -Infinity) - (a.record.sla_gap_days ?? -Infinity));
  return out;
}

function renderFollowupSlaTable() {
  const tbody = document.getElementById("followupSlaBody");
  const footer = document.getElementById("followupSlaFooter");
  const rows = computeSlaRiskRows();
  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="11" class="empty">No SLA risks.</td></tr>`;
    footer.textContent = "0 records";
    return;
  }
  footer.textContent = `${rows.length} record${rows.length !== 1 ? "s" : ""}`;
  tbody.innerHTML = rows.map((f) => {
    const r = f.record;
    const gap = r.sla_gap_days == null ? "" : r.sla_gap_days > 0 ? `+${r.sla_gap_days}d` : `${r.sla_gap_days}d`;
    return `<tr class="clickable-row" data-type="${f.type}" data-id="${r.id}">
      <td>${f.type === "incidents" ? "Incident" : "BR"}</td>
      <td>${escapeHtml(f.refNo)}</td>
      <td class="td-wrap">${escapeHtml(r.title)}</td>
      <td>${escapeHtml(r.stage)}</td>
      <td>${escapeHtml(r.status)}</td>
      <td>${escapeHtml(r.priority)}</td>
      <td>${escapeHtml(r.deployment_planned_end_date)}</td>
      <td>${escapeHtml(r.sla_target_date)}</td>
      <td>${escapeHtml(gap)}</td>
      <td>${renderSlaBadge(r.sla_flag)}</td>
      <td>${escapeHtml(r.tech_owner)}</td>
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
  const screen = type === "incidents" ? "incidents" : "requests";
  const record = (screen === "incidents" ? state.incidents : state.requests).find((r) => r.id === id);
  switchScreen(screen);
  if (record) openViewPanel(record);
}

function wireFollowupEvents() {
  document.getElementById("followupBody").addEventListener("click", (e) => {
    const row = e.target.closest("tr[data-id]");
    if (row) openFollowupRecord(row.dataset.type, Number(row.dataset.id));
  });
  document.getElementById("followupSlaBody").addEventListener("click", (e) => {
    const row = e.target.closest("tr[data-id]");
    if (row) openFollowupRecord(row.dataset.type, Number(row.dataset.id));
  });
  document.getElementById("followupRefreshBtn").addEventListener("click", loadFollowupData);
  document.getElementById("followupIncludeIncidents").addEventListener("change", loadFollowupData);
}

// ---- My Follow-ups screen: records the current user chose to bookmark. ----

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

function renderMyFollowupsTable() {
  const tbody = document.getElementById("myFollowupsBody");
  const footer = document.getElementById("myFollowupsFooter");
  const rows = computeMyFollowupRows();

  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="9" class="empty">You're not following anything yet. Use the \u2606 star button to follow a request or incident.</td></tr>`;
    footer.textContent = "0 records";
    return;
  }
  footer.textContent = `${rows.length} record${rows.length !== 1 ? "s" : ""}`;

  tbody.innerHTML = rows.map((f) => {
    const r = f.record;
    return `<tr class="clickable-row" data-type="${f.type}" data-id="${r.id}">
      <td>${f.type === "incidents" ? "Incident" : "BR"}</td>
      <td>${escapeHtml(f.refNo)}</td>
      <td class="td-wrap">${escapeHtml(r.title)}</td>
      <td>${escapeHtml(r.business_unit)}</td>
      <td>${escapeHtml(r.stage)}</td>
      <td>${escapeHtml(r.status)}</td>
      <td>${escapeHtml(r.priority)}</td>
      <td>${escapeHtml(r.tech_owner)}</td>
      <td><button type="button" class="btn btn-ghost myfollowups-unfollow" data-type="${f.type}" data-id="${r.id}">Unfollow</button></td>
    </tr>`;
  }).join("");
}

async function loadMyFollowupsData() {
  await Promise.all([loadRequests(), loadIncidents(), loadFollowedIds()]);
  renderMyFollowupsTable();
}

function wireMyFollowupsEvents() {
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
    const createdKey = monthKeyFromDate(parseDateLoose(r.created_at));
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
  const slaAtRisk = [...requests, ...incidents].filter((r) => r.sla_flag === SLA_FLAG_AT_RISK);
  const slaRebaseline = [...requests, ...incidents].filter((r) => r.sla_flag === SLA_FLAG_PASSED);
  const staleRequests = openRequests.filter((r) => r.is_stale);
  const staleIncidents = openIncidents.filter((r) => r.is_stale);

  document.getElementById("dashboardTiles").innerHTML = [
    dashboardTile(requests.length, "Business Requests"),
    dashboardTile(openRequests.length, "Open Business Requests"),
    dashboardTile(incidents.length, "Incidents"),
    dashboardTile(openIncidents.length, "Open Incidents"),
    dashboardTile(overdue.length, "Overdue", overdue.length ? "kpi-danger" : ""),
    dashboardTile(dueSoon.length, "Due within 5 Days", dueSoon.length ? "kpi-warning" : ""),
    dashboardTile(slaAtRisk.length, "SLA At Risk", slaAtRisk.length ? "kpi-danger" : ""),
    dashboardTile(slaRebaseline.length, "Needs Re-baseline", slaRebaseline.length ? "kpi-warning" : ""),
    dashboardTile(regulatoryOpen.length, "Open Regulatory BRs"),
    dashboardTile(staleRequests.length, `Stale BRs (${STALE_THRESHOLD_DAYS}+ days)`, staleRequests.length ? "kpi-warning" : ""),
    dashboardTile(staleIncidents.length, `Stale Incidents (${STALE_THRESHOLD_DAYS}+ days)`, staleIncidents.length ? "kpi-warning" : ""),
  ].join("");

  renderBreakdown("dashboardBrStage", countBy(requests, "stage"));
  renderBreakdown("dashboardBrStatus", countBy(requests, "status"));
  renderBreakdown("dashboardBrUnit", countBy(requests, "business_unit"));
  renderBreakdown("dashboardIncStatus", countBy(incidents, "status"));
  renderBreakdown("dashboardBrSla", countBy(openRequests, "sla_flag"));
  renderBreakdown("dashboardIncSla", countBy(openIncidents, "sla_flag"));

  const daysByStage = new Map();
  for (const r of [...openRequests, ...openIncidents]) {
    if (r.sla_state === "Done") continue;
    for (const s of r.sla_breakdown || []) daysByStage.set(s.stage, (daysByStage.get(s.stage) || 0) + s.days);
  }
  renderBreakdown("dashboardSlaStage", [...daysByStage.entries()].sort((a, b) => b[1] - a[1]));

  renderBreakdown("dashboardAvgCloseUnit", computeAvgCloseDays([...requests, ...incidents], "business_unit"), "d");
  renderBreakdown("dashboardAvgCloseCategory", computeAvgCloseDays(requests, "business_category"), "d");
  renderMonthlyTrend("dashboardTrend", computeMonthlyTrend([...requests, ...incidents]));
}


async function loadDashboardData() {
  await Promise.all([loadRequests(), loadIncidents()]);
  renderDashboard();
}

function wireDashboardEvents() {
  document.getElementById("dashboardRefreshBtn").addEventListener("click", loadDashboardData);
}
