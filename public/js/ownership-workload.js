const WORKLOAD_ROLE_ORDER = ["RM", "BA Owner", "Tech Owner"];

function workloadSelectedRows() {
  const type = document.getElementById("workloadType").value;
  const unit = document.getElementById("workloadBusinessUnit").value;
  const stageStatus = document.getElementById("workloadStageStatus").value;
  const match = stageStatus ? JSON.parse(decodeURIComponent(stageStatus)) : null;
  const sources = [];
  if (type !== "incidents") sources.push({ type: "requests", rows: state.requests });
  if (type !== "requests") sources.push({ type: "incidents", rows: state.incidents });
  return sources.flatMap(({ type: recordType, rows }) => rows
    .filter((record) => !isClosedRecord(record) && !["cancelled", "canceled"].includes(String(record.status || "").trim().toLowerCase()) &&
      (!unit || String(record.business_unit_id || "") === unit) &&
      (!match || (String(record.stage || "Unspecified") === match.stage && String(record.status || "Unspecified") === match.status)))
    .map((record) => ({ type: recordType, record })));
}

function workloadOwners(item) {
  const { type, record } = item;
  const owners = [
    { role: "RM", name: record.rm || "Unassigned" },
  ];
  if (type === "requests") owners.push({ role: "BA Owner", name: record.ba_owner || "Unassigned" });

  let techNames = [];
  if (record.tech_owner_ids) {
    const ownerLookup = new Map((state.lookups?.["tech-owners"] || []).map((owner) => [String(owner.id), owner.name]));
    techNames = String(record.tech_owner_ids).split(",").map((id) => ownerLookup.get(id.trim())).filter(Boolean);
  }
  if (!techNames.length && record.tech_owner) techNames = String(record.tech_owner).split(",").map((name) => name.trim()).filter(Boolean);
  if (!techNames.length) techNames = ["Unassigned"];
  for (const name of [...new Set(techNames)]) owners.push({ role: "Tech Owner", name });
  return owners;
}

function workloadAssignmentDetails(item, healthByRequest, slaAvailable) {
  const { type, record } = item;
  const mapping = STAGE_DUE_DATE_FIELDS[String(record.stage || "").trim().toLowerCase()];
  const dueDate = mapping ? record[mapping.field] || "" : "";
  const remaining = dueDate ? daysRemaining(dueDate) : null;
  const statusDone = FOLLOWUP_DONE_STATUSES.has(String(record.status || "").trim().toLowerCase());
  const health = type === "requests" ? healthByRequest.get(String(record.id)) || "" : "";
  return {
    ...item,
    dueDate,
    overdue: !statusDone && remaining !== null && remaining < 0,
    health,
    slaAvailable,
  };
}

function makeWorkloadGroups(items, healthByRequest, slaAvailable) {
  const groups = new Map();
  for (const item of items) {
    const assignment = workloadAssignmentDetails(item, healthByRequest, slaAvailable);
    for (const { role, name } of workloadOwners(item)) {
      const key = `${role}\u0000${name}`;
      if (!groups.has(key)) groups.set(key, { key, role, name, assignments: [] });
      groups.get(key).assignments.push(assignment);
    }
  }
  return [...groups.values()].sort((a, b) =>
    WORKLOAD_ROLE_ORDER.indexOf(a.role) - WORKLOAD_ROLE_ORDER.indexOf(b.role) || a.name.localeCompare(b.name));
}

function workloadCountButton(group, type, label, count) {
  const value = count ?? "—";
  return count === 0 || count === null
    ? `<span>${value}</span>`
    : `<button type="button" class="workload-count-link" data-group="${encodeURIComponent(group.key)}" data-count-type="${type}">${label === "" ? value : value}</button>`;
}

function renderOwnershipWorkload() {
  const items = workloadSelectedRows();
  const healthByRequest = new Map((state.workloadSla?.requests || []).map((row) => [String(row.requestId), row.slaHealth]));
  const slaAvailable = !!state.workloadSla;
  const groups = makeWorkloadGroups(items, healthByRequest, slaAvailable);
  const body = document.getElementById("workloadBody");
  if (!groups.length) {
    body.innerHTML = `<tr><td colspan="8" class="empty">No assigned work matches these filters.</td></tr>`;
    document.getElementById("workloadFooter").textContent = "0 owners";
    return;
  }
  const groupCells = (group, type) => {
    const records = group.assignments.filter((item) => item.type === type);
    return workloadCountButton(group, type, "", records.length);
  };
  body.innerHTML = groups.map((group) => {
    const requests = group.assignments.filter((item) => item.type === "requests").length;
    const incidents = group.assignments.filter((item) => item.type === "incidents").length;
    const total = group.assignments.length;
    const overdue = group.assignments.filter((item) => item.overdue).length;
    const atRisk = group.assignments.filter((item) => item.type === "requests" && item.health === "At Risk").length;
    const breached = group.assignments.filter((item) => item.type === "requests" && item.health === "Breached").length;
    return `<tr><td>${escapeHtml(group.role)}</td><td>${escapeHtml(group.name)}</td>
      <td>${groupCells(group, "requests")}</td><td>${groupCells(group, "incidents")}</td>
      <td>${workloadCountButton(group, "all", "", total)}</td><td>${workloadCountButton(group, "overdue", "", overdue)}</td>
      <td>${workloadCountButton(group, "at-risk", "", slaAvailable ? atRisk : null)}</td>
      <td>${workloadCountButton(group, "breached", "", slaAvailable ? breached : null)}</td></tr>`;
  }).join("");
  document.getElementById("workloadFooter").textContent = `${groups.length} owner and role combination${groups.length === 1 ? "" : "s"}`;
}

function renderWorkloadDetails(groupKey, countType) {
  const group = makeWorkloadGroups(workloadSelectedRows(),
    new Map((state.workloadSla?.requests || []).map((row) => [String(row.requestId), row.slaHealth])), !!state.workloadSla)
    .find((item) => item.key === groupKey);
  if (!group) return;
  let matches = group.assignments;
  if (countType === "requests" || countType === "incidents") matches = matches.filter((item) => item.type === countType);
  else if (countType === "overdue") matches = matches.filter((item) => item.overdue);
  else if (countType === "at-risk") matches = matches.filter((item) => item.type === "requests" && item.health === "At Risk");
  else if (countType === "breached") matches = matches.filter((item) => item.type === "requests" && item.health === "Breached");

  const typeLabel = countType === "at-risk" ? "At-Risk SLA" : countType === "breached" ? "Breached SLA" : countType === "all" ? "All Work" : countType[0].toUpperCase() + countType.slice(1);
  document.getElementById("workloadDetailTitle").textContent = `${group.role}: ${group.name} — ${typeLabel}`;
  document.getElementById("workloadDetailBody").innerHTML = matches.length ? matches.map(({ type, record, dueDate, health }) => {
    const refNo = type === "requests" ? record.br_no : record.incident_id;
    return `<tr class="clickable-row" data-type="${type}" data-id="${record.id}">
      <td>${type === "requests" ? "Business Request" : "Incident"}</td><td>${escapeHtml(refNo || "—")}</td>
      <td class="td-wrap">${escapeHtml(record.title)}</td><td>${escapeHtml(record.business_unit || "Unassigned")}</td>
      <td>${escapeHtml(record.stage || "Unspecified")} — ${escapeHtml(record.status || "Unspecified")}</td>
      <td>${escapeHtml(record.priority || "—")}</td><td>${escapeHtml(dueDate || "—")}</td><td>${escapeHtml(health || "—")}</td></tr>`;
  }).join("") : `<tr><td colspan="8" class="empty">No matching records.</td></tr>`;
  const section = document.getElementById("workloadDetailSection");
  section.classList.remove("hidden");
  section.scrollIntoView({ behavior: "smooth", block: "start" });
}

function populateWorkloadFilters() {
  const bu = document.getElementById("workloadBusinessUnit");
  const oldUnit = bu.value;
  bu.innerHTML = `<option value="">All Business Units</option>` + (state.lookups?.["business-units"] || [])
    .map((unit) => `<option value="${escapeHtml(unit.id)}">${escapeHtml(unit.name)}</option>`).join("");
  bu.value = oldUnit;

  const stageFilter = document.getElementById("workloadStageStatus");
  const oldStageStatus = stageFilter.value;
  const pairs = new Map();
  for (const record of [...state.requests, ...state.incidents]) {
    const stage = String(record.stage || "Unspecified");
    const status = String(record.status || "Unspecified");
    pairs.set(JSON.stringify([stage, status]), `${stage} — ${status}`);
  }
  stageFilter.innerHTML = `<option value="">All Stages &amp; Statuses</option>` + [...pairs.entries()]
    .sort((a, b) => a[1].localeCompare(b[1]))
    .map(([value, label]) => `<option value="${encodeURIComponent(value)}">${escapeHtml(label)}</option>`).join("");
  if ([...stageFilter.options].some((option) => option.value === oldStageStatus)) stageFilter.value = oldStageStatus;
}

async function loadOwnershipWorkload() {
  const body = document.getElementById("workloadBody");
  body.innerHTML = `<tr><td colspan="8" class="empty">Loading workload…</td></tr>`;
  const [requestResult, incidentResult, slaResult] = await Promise.allSettled([
    loadRequests(), loadIncidents(), api("/api/sla/dashboard"),
  ]);
  if (requestResult.status === "rejected" || incidentResult.status === "rejected") {
    body.innerHTML = `<tr><td colspan="8" class="empty">Could not load requests or incidents.</td></tr>`;
    document.getElementById("workloadFooter").textContent = "Refresh to try again.";
    return;
  }
  state.workloadSla = slaResult.status === "fulfilled" ? slaResult.value : null;
  document.getElementById("workloadHealthNote").textContent = state.workloadSla
    ? "Overdue uses the current stage's planned end date. SLA risk metrics apply to business requests with SLA tracking."
    : "Overdue uses the current stage's planned end date. SLA health is unavailable; refresh or check Stage SLA settings.";
  populateWorkloadFilters();
  document.getElementById("workloadDetailSection").classList.add("hidden");
  renderOwnershipWorkload();
}

function wireOwnershipWorkload() {
  for (const id of ["workloadBusinessUnit", "workloadType", "workloadStageStatus"]) {
    document.getElementById(id).addEventListener("change", () => {
      document.getElementById("workloadDetailSection").classList.add("hidden");
      renderOwnershipWorkload();
    });
  }
  document.getElementById("workloadRefreshBtn").addEventListener("click", loadOwnershipWorkload);
  document.getElementById("workloadBody").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-count-type]");
    if (button) renderWorkloadDetails(decodeURIComponent(button.dataset.group), button.dataset.countType);
  });
  document.getElementById("workloadDetailBody").addEventListener("click", (event) => {
    const row = event.target.closest("tr[data-id]");
    if (!row) return;
    const record = (row.dataset.type === "incidents" ? state.incidents : state.requests).find((item) => String(item.id) === row.dataset.id);
    if (record) openViewPanel(record, row.dataset.type);
  });
}
