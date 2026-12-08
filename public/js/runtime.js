const state = {
  lookups: null,
  requests: [],
  incidents: [],
  editingId: null,
  viewingId: null,
  visibleCols: null,
  incidentVisibleCols: null,
  sort: { key: null, dir: "asc" },
  baSort: { key: null, dir: "asc" },
  baStats: null,
  screen: "requests",
  contextType: null, // "requests" | "incidents": overrides the screen's entity while a panel is opened from a mixed screen (calendar)
  selectedIds: new Set(),
  viewMode: "open", // "open" | "closed" -- toggles completed requests by stage and status
  currentUser: null, // { id, username, name, role } once logged in
  followedRequestIds: new Set(),
  followedIncidentIds: new Set(),
};

// Reference-counted so nested/overlapping panels (e.g. bulk edit opened while
// a filter dropdown is open) don't unlock the page prematurely.
let scrollLockCount = 0;
function lockBodyScroll() {
  scrollLockCount++;
  document.body.classList.add("scroll-locked");
}
function unlockBodyScroll() {
  scrollLockCount = Math.max(0, scrollLockCount - 1);
  if (scrollLockCount === 0) document.body.classList.remove("scroll-locked");
}

const PIPELINE_FIELDS = [
  { key: "analysis_planned_start_date", label: "Analysis Planned Start Date" },
  { key: "analysis_planned_end_date", label: "Analysis Planned End Date" },
  { key: "dev_planned_start_date", label: "Dev Planned Start Date" },
  { key: "dev_planned_end_date", label: "Dev Planned End Date" },
  { key: "qa_planned_start_date", label: "QA Planned Start Date" },
  { key: "qa_planned_end_date", label: "QA Planned End Date" },
  { key: "uat_planned_start_date", label: "UAT Planned Start Date" },
  { key: "uat_planned_date", label: "UAT Planned End Date" },
  { key: "cab_date", label: "CAB Date" },
  { key: "deployment_planned_end_date", label: "Deployment Planned End Date" },
];

const INCIDENT_PIPELINE_FIELDS = PIPELINE_FIELDS.filter(
  (f) => f.key !== "analysis_planned_start_date" && f.key !== "analysis_planned_end_date"
);

const TABLE_COLUMNS = [
  { key: "br_no",                       label: "BR No",                   defaultVisible: true },
  { key: "cr",                          label: "CR",                      defaultVisible: true, wrap: true },
  { key: "submission_date",             label: "Submission Date",         defaultVisible: true },
  { key: "title",                       label: "Title",                   defaultVisible: true,  required: true, wrap: true },
  { key: "description",                 label: "Description",             defaultVisible: false, wrap: true, maxLen: 120 },
  { key: "business_unit",               label: "Business Unit",           defaultVisible: true },
  { key: "business_category",           label: "Business Category",       defaultVisible: false },
  { key: "requester",                   label: "Requester",               defaultVisible: false },
  { key: "priority_rank",               label: "Priority Rank",           defaultVisible: true, num: true },
  { key: "priority",                    label: "Priority",                defaultVisible: true },
  { key: "stage",                       label: "Stage",                   defaultVisible: true },
  { key: "status",                      label: "Status",                  defaultVisible: true },
  { key: "tech_owner",                  label: "Tech Owner",              defaultVisible: true },
  { key: "rm",                          label: "RM",                      defaultVisible: true },
  { key: "newgen_related",              label: "Newgen Related",          defaultVisible: false, bool: true },
  { key: "estimated",                   label: "Estimated",               defaultVisible: false, bool: true },
  { key: "ba_required",                 label: "BA Required",             defaultVisible: false, bool: true },
  { key: "brd_assigned",                label: "BA Assigned",            defaultVisible: false, bool: true },
  { key: "brd_signed",                  label: "BRD Signed",              defaultVisible: false, bool: true },
  { key: "brd_signed_date",             label: "BRD Signed Date",         defaultVisible: false },
  { key: "regulatory",                  label: "Regulatory",              defaultVisible: false, bool: true },
  { key: "regulator",                   label: "Regulator",               defaultVisible: false },
  { key: "regulatory_deadline",         label: "Regulatory Deadline",     defaultVisible: false },
  { key: "analysis_planned_start_date", label: "Analysis Planned Start",  defaultVisible: false },
  { key: "analysis_planned_end_date",   label: "Analysis Planned",        defaultVisible: false },
  { key: "dev_planned_start_date",      label: "Dev Planned Start",       defaultVisible: false },
  { key: "dev_planned_end_date",        label: "Dev Planned End",             defaultVisible: false },
  { key: "qa_planned_start_date",       label: "QA Planned Start",        defaultVisible: false },
  { key: "qa_planned_end_date",         label: "QA Planned End",              defaultVisible: false },
  { key: "uat_planned_start_date",      label: "UAT Planned Start",       defaultVisible: false },
  { key: "uat_planned_date",            label: "UAT Planned End",             defaultVisible: false },
  { key: "cab_date",                    label: "CAB Date",                defaultVisible: false },
  { key: "deployment_planned_end_date", label: "Deployment Planned End",      defaultVisible: true },
  { key: "closed_date",                 label: "Closed Date",             defaultVisible: false },
  { key: "last_comment",                label: "Last Comment",            defaultVisible: true,  wrap: true, maxLen: 80 },
  { key: "created_at",                  label: "Created Date",            defaultVisible: false, datetime: true },
  { key: "updated_at",                  label: "Last Updated",            defaultVisible: false, datetime: true },
  { key: "age_days",                    label: "Days Since Update",       defaultVisible: false, num: true },
];

const INCIDENT_TABLE_COLUMNS = [
  { key: "incident_id",                 label: "Incident ID",             defaultVisible: true },
  { key: "cr",                          label: "CR",                      defaultVisible: true },
  { key: "title",                       label: "Title",                   defaultVisible: true,  required: true, wrap: true },
  { key: "description",                 label: "Description",             defaultVisible: false, wrap: true, maxLen: 120 },
  { key: "business_unit",               label: "Business Unit",           defaultVisible: true },
  { key: "requester",                   label: "Requester",               defaultVisible: false },
  { key: "priority",                    label: "Priority",                defaultVisible: true },
  { key: "stage",                       label: "Stage",                   defaultVisible: true },
  { key: "status",                      label: "Status",                  defaultVisible: true },
  { key: "tech_owner",                  label: "Tech Owner",              defaultVisible: true },
  { key: "rm",                          label: "RM",                      defaultVisible: true },
  { key: "newgen_related",              label: "Newgen Related",          defaultVisible: false, bool: true },
  { key: "estimated",                   label: "Estimated",               defaultVisible: false, bool: true },
  { key: "dev_planned_start_date",      label: "Dev Planned Start",       defaultVisible: false },
  { key: "dev_planned_end_date",        label: "Dev Planned End",             defaultVisible: false },
  { key: "qa_planned_start_date",       label: "QA Planned Start",        defaultVisible: false },
  { key: "qa_planned_end_date",         label: "QA Planned End",              defaultVisible: false },
  { key: "uat_planned_start_date",      label: "UAT Planned Start",       defaultVisible: false },
  { key: "uat_planned_date",            label: "UAT Planned End",             defaultVisible: false },
  { key: "cab_date",                    label: "CAB Date",                defaultVisible: false },
  { key: "deployment_planned_end_date", label: "Deployment Planned End",      defaultVisible: true },
  { key: "closed_date",                 label: "Closed Date",             defaultVisible: false },
  { key: "last_comment",                label: "Last Comment",            defaultVisible: true,  wrap: true, maxLen: 80 },
  { key: "created_at",                  label: "Created Date",            defaultVisible: false, datetime: true },
  { key: "updated_at",                  label: "Last Updated",            defaultVisible: false, datetime: true },
  { key: "age_days",                    label: "Days Since Update",       defaultVisible: false, num: true },
];

const EXPORT_COLUMNS = [
  { key: "br_no",                        label: "BR No" },
  { key: "cr",                           label: "CR" },
  { key: "submission_date",              label: "Submission Date" },
  { key: "title",                        label: "Title" },
  { key: "business_unit",                label: "Business Unit" },
  { key: "business_category",            label: "Business Category" },
  { key: "requester",                    label: "Requester" },
  { key: "priority_rank",                label: "Priority Rank" },
  { key: "priority",                     label: "Priority" },
  { key: "stage",                        label: "Stage" },
  { key: "status",                       label: "Status" },
  { key: "tech_owner",                   label: "Tech Owner" },
  { key: "rm",                           label: "RM" },
  { key: "newgen_related",               label: "Newgen Related",          bool: true },
  { key: "estimated",                    label: "Estimated",               bool: true },
  { key: "ba_required",                  label: "BA Required",             bool: true },
  { key: "brd_assigned",                 label: "BA Assigned",            bool: true },
  { key: "brd_signed",                   label: "BRD Signed",              bool: true },
  { key: "brd_signed_date",              label: "BRD Signed Date" },
  { key: "regulatory",                   label: "Regulatory",              bool: true },
  { key: "regulator",                    label: "Regulator" },
  { key: "regulatory_deadline",          label: "Regulatory Deadline" },
  { key: "analysis_planned_start_date",  label: "Analysis Planned Start" },
  { key: "analysis_planned_end_date",    label: "Analysis Planned End" },
  { key: "dev_planned_start_date",       label: "Dev Planned Start" },
  { key: "dev_planned_end_date",         label: "Dev Planned End" },
  { key: "qa_planned_start_date",        label: "QA Planned Start" },
  { key: "qa_planned_end_date",          label: "QA Planned End" },
  { key: "uat_planned_start_date",       label: "UAT Planned Start" },
  { key: "uat_planned_date",             label: "UAT Planned End" },
  { key: "cab_date",                     label: "CAB Date" },
  { key: "deployment_planned_end_date",  label: "Deployment Planned End" },
  { key: "closed_date",                  label: "Closed Date" },
  { key: "all_comments",                 label: "Comments" },
  { key: "created_at",                   label: "Created Date" },
  { key: "updated_at",                   label: "Last Updated" },
  { key: "age_days",                     label: "Days Since Update" },
];

const INCIDENT_EXPORT_COLUMNS = [
  { key: "incident_id",                  label: "Incident ID" },
  { key: "cr",                           label: "CR" },
  { key: "title",                        label: "Title" },
  { key: "business_unit",                label: "Business Unit" },
  { key: "requester",                    label: "Requester" },
  { key: "priority",                     label: "Priority" },
  { key: "stage",                        label: "Stage" },
  { key: "status",                       label: "Status" },
  { key: "tech_owner",                   label: "Tech Owner" },
  { key: "rm",                           label: "RM" },
  { key: "newgen_related",               label: "Newgen Related",  bool: true },
  { key: "estimated",                    label: "Estimated",       bool: true },
  { key: "dev_planned_start_date",       label: "Dev Planned Start" },
  { key: "dev_planned_end_date",         label: "Dev Planned End" },
  { key: "qa_planned_start_date",        label: "QA Planned Start" },
  { key: "qa_planned_end_date",          label: "QA Planned End" },
  { key: "uat_planned_start_date",       label: "UAT Planned Start" },
  { key: "uat_planned_date",             label: "UAT Planned End" },
  { key: "cab_date",                     label: "CAB Date" },
  { key: "deployment_planned_end_date",  label: "Deployment Planned End" },
  { key: "closed_date",                  label: "Closed Date" },
  { key: "all_comments",                 label: "Comments" },
  { key: "created_at",                   label: "Created Date" },
  { key: "updated_at",                   label: "Last Updated" },
  { key: "age_days",                     label: "Days Since Update" },
];

for (const cols of [TABLE_COLUMNS, INCIDENT_TABLE_COLUMNS]) {
  cols.splice(cols.findIndex((c) => c.key === "status") + 1, 0, { key: "system", label: "System", defaultVisible: true });
}
for (const cols of [EXPORT_COLUMNS, INCIDENT_EXPORT_COLUMNS]) {
  cols.splice(cols.findIndex((c) => c.key === "status") + 1, 0, { key: "system", label: "System" });
}

const COLS_STORAGE_KEY = "itrm_visible_cols";
const INCIDENT_COLS_STORAGE_KEY = "itrm_incident_cols";

function activeColumns() {
  return entityType() === "incidents" ? INCIDENT_TABLE_COLUMNS : TABLE_COLUMNS;
}
function activeData() {
  return entityType() === "incidents" ? state.incidents : state.requests;
}
function activeApiBase() {
  return entityType() === "incidents" ? "/api/incidents" : "/api/business-requests";
}
function entityType() {
  return state.contextType || (state.screen === "incidents" ? "incidents" : "requests");
}

// ---- Personal "My Follow-ups" bookmarks ----

function apiBaseForType(type) {
  return type === "incidents" ? "/api/incidents" : "/api/business-requests";
}
function followedSetForType(type) {
  return type === "incidents" ? state.followedIncidentIds : state.followedRequestIds;
}
function isFollowed(type, id) {
  return followedSetForType(type).has(id);
}

async function loadFollowedIds() {
  const [reqIds, incIds] = await Promise.all([
    api("/api/business-requests/followed"),
    api("/api/incidents/followed"),
  ]);
  state.followedRequestIds = new Set(reqIds);
  state.followedIncidentIds = new Set(incIds);
}

async function toggleFollow(type, id, shouldFollow) {
  try {
    await api(`${apiBaseForType(type)}/${id}/follow`, { method: shouldFollow ? "POST" : "DELETE" });
    const set = followedSetForType(type);
    if (shouldFollow) set.add(id);
    else set.delete(id);

    if (entityType() === type) renderTable();
    if (state.viewingId === id && entityType() === type) updateViewFollowButton(type, id);
    if (state.editingId === id && entityType() === type) updateFormFollowButton(type, id);
    if (state.screen === "myfollowups") {
      populateMyFollowupFilters(computeMyFollowupRows());
      updateMyFollowupsClearButton();
      renderMyFollowupsTable();
    }
  } catch (err) {
    alert(err.message);
  }
}

function updateViewFollowButton(type, id) {
  const btn = document.getElementById("viewFollowBtn");
  const followed = isFollowed(type, id);
  btn.classList.toggle("following", followed);
  btn.innerHTML = followed ? "\u2605 Following" : "\u2606 Follow";
}

function updateFormFollowButton(type, id) {
  const btn = document.getElementById("formFollowBtn");
  const followed = isFollowed(type, id);
  btn.classList.toggle("following", followed);
  btn.innerHTML = followed ? "\u2605 Following" : "\u2606 Follow";
}

function loadColumnPrefs() {
  const key = state.screen === "incidents" ? INCIDENT_COLS_STORAGE_KEY : COLS_STORAGE_KEY;
  const cols = activeColumns();
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(saved)) return new Set(saved);
  } catch {}
  return new Set(cols.filter((c) => c.defaultVisible).map((c) => c.key));
}

function saveColumnPrefs() {
  const key = state.screen === "incidents" ? INCIDENT_COLS_STORAGE_KEY : COLS_STORAGE_KEY;
  localStorage.setItem(key, JSON.stringify([...state.visibleCols]));
}

// ---- Row density (Comfortable / Compact) ----
const DENSITY_STORAGE_KEY = "itrm_density";

function loadDensityPref() {
  const v = localStorage.getItem(DENSITY_STORAGE_KEY);
  return v === "compact" ? "compact" : "comfortable";
}

function applyDensity(mode) {
  document.getElementById("requestsTable").classList.toggle("density-compact", mode === "compact");
  document.querySelectorAll('#densityDropdown input[name="density"]').forEach((r) => { r.checked = r.value === mode; });
  localStorage.setItem(DENSITY_STORAGE_KEY, mode);
}

function renderTableHeader() {
  const tr = document.querySelector("#requestsTable thead tr");
  const cols = activeColumns().filter((c) => state.visibleCols.has(c.key));
  const selectAllTh = `<th class="select-col"><input type="checkbox" id="selectAllCheckbox" title="Select all" /></th>`;
  tr.innerHTML = selectAllTh + cols.map((c) => {
    const isActive = state.sort.key === c.key;
    const classes = ["th-sortable", c.wrap ? "td-wrap" : ""].filter(Boolean).join(" ");
    const arrow = isActive ? `<span class="th-sort-arrow">${state.sort.dir === "asc" ? "\u25b2" : "\u25bc"}</span>` : "";
    return `<th class="${classes}" data-sort-key="${c.key}">${escapeHtml(c.label)}${arrow}</th>`;
  }).join("") + "<th></th>";
}

function renderColConfigDropdown() {
  document.getElementById("colConfigDropdown").innerHTML = activeColumns().map(
    (c) => `<label class="multi-select-option${c.required ? " col-required-row" : ""}">
      <input type="checkbox" value="${c.key}" ${state.visibleCols.has(c.key) ? "checked" : ""} ${c.required ? "disabled" : ""} />
      ${escapeHtml(c.label)}${c.required ? `<span class="col-required-badge">always</span>` : ""}
    </label>`
  ).join("");
}

const LOOKUP_SELECTS = [
  { url: "priorities", select: "priority_id" },
  { url: "stages", select: "stage_id" },
  { url: "statuses", select: "status_id" },
  { url: "regulators", select: "regulator_id" },
  { url: "business-categories", select: "business_category_id" },
];

const FORM_COMBOS = [
  { url: "business-units", id: "business_unit_id" },
  { url: "requesters",     id: "requester_id" },
  { url: "rms",            id: "rm_id" },
  { url: "ba-owners",      id: "ba_owner_id" },
];

// Form fields that let the user pick several lookup values at once (checkbox dropdown).
const FORM_MULTI_SELECTS = [
  { url: "tech-owners", id: "tech_owner_ids" },
  { url: "systems", id: "system_ids" },
];

const FILTER_MULTISELECTS = [
  { url: "stages", id: "filterStage" },
  { url: "statuses", id: "filterStatus" },
  { url: "priorities", id: "filterPriority" },
  { url: "business-units", id: "filterBusinessUnit", searchable: true },
  { url: "business-categories", id: "filterBusinessCategory", searchable: true },
  { url: "requesters", id: "filterRequester", searchable: true },
  { url: "tech-owners", id: "filterTechOwner", searchable: true },
  { url: "systems", id: "filterSystem", searchable: true },
  { url: "rms", id: "filterRm", searchable: true },
  { url: "ba-owners", id: "filterBaOwner", searchable: true },
];

const BA_FILTER_MULTISELECTS = [
  { url: "statuses", id: "baFilterStatus", searchable: true },
  { url: "ba-owners", id: "baFilterOwner", searchable: true },
];

const FLAG_FILTERS = [
  { key: "newgen_related", label: "Newgen Related" },
  { key: "estimated",      label: "Estimated" },
  { key: "ba_required",    label: "BA Required" },
  { key: "brd_assigned",   label: "BA Assigned" },
  { key: "brd_signed",     label: "BRD Signed" },
  { key: "regulatory",     label: "Regulatory" },
];

// Lookup-backed fields eligible for the "bulk edit" panel (updates many
// selected records' lookup fields at once). `brOnly` fields are hidden
// on the Incidents screen since that table has no regulator column.
const BULK_EDIT_FIELDS = [
  { key: "business_unit_id", label: "Business Unit", url: "business-units" },
  { key: "business_category_id", label: "Business Category", url: "business-categories", brOnly: true },
  { key: "requester_id",     label: "Requester",     url: "requesters" },
  { key: "priority_id",      label: "Priority",      url: "priorities" },
  { key: "stage_id",         label: "Stage",         url: "stages" },
  { key: "status_id",        label: "Status",        url: "statuses" },
  { key: "tech_owner_id",    label: "Tech Owner",    url: "tech-owners" },
  { key: "regulator_id",     label: "Regulator",     url: "regulators", brOnly: true },
  { key: "rm_id",            label: "RM",            url: "rms" },
];

async function api(path, opts) {
  const res = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...opts,
  });
  if (res.status === 401 && path !== "/api/auth/login") showLoginScreen();
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const err = new Error(body.error || (body.errors && body.errors.join(" ")) || `Request failed (${res.status})`);
    err.errors = body.errors;
    err.status = res.status;
    throw err;
  }
  if (res.status === 204) return null;
  return res.json();
}

function optionHtml(items, placeholder) {
  return (
    `<option value="">${placeholder}</option>` +
    items.map((i) => `<option value="${i.id}">${escapeHtml(i.name)}</option>`).join("")
  );
}

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function resetDropdownSearch(id) {
  const s = document.querySelector(`#${id} .multi-select-search`);
  if (!s) return;
  s.value = "";
  document.querySelectorAll(`#${id} .multi-select-option`).forEach((o) => (o.style.display = ""));
}

function setFormComboValue(id, value) {
  const hidden = document.getElementById(id);
  if (!hidden) return;
  const wrap = hidden.closest(".form-combo");
  if (!wrap) return;
  hidden.value = value ?? "";
  const strVal = String(value ?? "");
  const match = strVal ? [...wrap.querySelectorAll(".form-combo-option")].find((o) => o.dataset.value === strVal) : null;
  wrap.querySelector(".form-combo-input").value = match ? match.textContent : "";
}

function populateFormCombos() {
  for (const { url, id } of FORM_COMBOS) {
    const hidden = document.getElementById(id);
    if (!hidden) continue;
    const wrap = hidden.closest(".form-combo");
    if (!wrap) continue;
    const items = state.lookups[url] || [];
    wrap.querySelector(".form-combo-dropdown").innerHTML =
      `<div class="form-combo-option" data-value="">-- select --</div>` +
      items.map((i) => `<div class="form-combo-option" data-value="${i.id}">${escapeHtml(i.name)}</div>`).join("");
  }
}

// Re-fills the checkbox list for each form multi-select, preserving whatever is currently checked
// (e.g. after adding a new lookup value via the "+" button, which reloads all lookups).
function populateFormMultiSelects() {
  for (const { url, id } of FORM_MULTI_SELECTS) {
    const el = document.getElementById(id);
    if (!el) continue;
    const checked = new Set(getMultiSelectValues(id));
    const items = state.lookups[url] || [];
    el.querySelector(".multi-select-dropdown").innerHTML =
      `<div class="multi-select-search-wrap"><input type="search" class="multi-select-search" placeholder="Search\u2026" autocomplete="off" /></div>` +
      items.map((i) =>
        `<label class="multi-select-option"><input type="checkbox" value="${i.id}" ${checked.has(String(i.id)) ? "checked" : ""} />` +
        `<span class="multi-select-option-label">${escapeHtml(i.name)}</span></label>`
      ).join("");
    updateMultiSelectTrigger(id);
  }
}

function setFormMultiSelectValues(id, values) {
  const set = new Set((values || []).map(String));
  document.querySelectorAll(`#${id} .multi-select-dropdown input[type=checkbox]`).forEach((cb) => {
    cb.checked = set.has(cb.value);
  });
  resetDropdownSearch(id);
  updateMultiSelectTrigger(id);
}

function getMultiSelectValues(id) {
  return Array.from(document.querySelectorAll(`#${id} .multi-select-dropdown input[type=checkbox]:checked`)).map((cb) => cb.value);
}

function updateMultiSelectTrigger(id) {
  const el = document.getElementById(id);
  const trigger = el.querySelector(".multi-select-trigger");
  const checked = getMultiSelectValues(id);
  if (checked.length === 0) {
    trigger.textContent = el.dataset.allLabel;
  } else if (checked.length === 1) {
    trigger.textContent = el.querySelector(".multi-select-dropdown input:checked").closest("label").querySelector(".multi-select-option-label").textContent.trim();
  } else {
    trigger.textContent = `${checked.length} ${el.dataset.countSuffix}`;
  }
  trigger.classList.toggle("active", checked.length > 0);
}

// Selects only the given value's checkbox (clears the rest).
function setMultiSelectOnly(id, value) {
  document.querySelectorAll(`#${id} .multi-select-dropdown input[type=checkbox]`).forEach((cb) => {
    cb.checked = cb.value === value;
  });
}

// Selects every value except the given one -- the inverse of "Only".
function setMultiSelectExclude(id, value) {
  document.querySelectorAll(`#${id} .multi-select-dropdown input[type=checkbox]`).forEach((cb) => {
    cb.checked = cb.value !== value;
  });
}

function populateFilterMultiSelects() {
  for (const { url, id, searchable } of [...FILTER_MULTISELECTS, ...BA_FILTER_MULTISELECTS]) {
    const items = state.lookups[url] || [];
    const dropdown = document.querySelector(`#${id} .multi-select-dropdown`);
    const searchHtml = searchable
      ? `<div class="multi-select-search-wrap"><input type="search" class="multi-select-search" placeholder="Search\u2026" autocomplete="off" /></div>`
      : "";
    dropdown.innerHTML = searchHtml + items
      .map(
        (i) =>
          `<label class="multi-select-option"><input type="checkbox" value="${i.id}" />` +
          `<span class="multi-select-option-label">${escapeHtml(i.name)}</span>` +
          `<span class="multi-select-option-actions">` +
          `<button type="button" class="ms-action" data-action="only">Only</button>` +
          `<button type="button" class="ms-action" data-action="exclude">Exclude</button>` +
          `</span></label>`
      )
      .join("");
    updateMultiSelectTrigger(id);
  }
}

async function loadLookups() {
  state.lookups = await api("/api/lookups");
  for (const { url, select } of LOOKUP_SELECTS) {
    const items = state.lookups[url] || [];
    document.getElementById(select).innerHTML = optionHtml(items, "-- select --");
  }
  populateFormCombos();
  populateFormMultiSelects();
  populateFilterMultiSelects();
}

async function loadRequests() {
  state.requests = enrichAging(await api("/api/business-requests"));
  renderTable();
}

function renderBaTable() {
  const baStage = (state.lookups?.stages || []).find((s) => s.name.trim().toLowerCase() === "ba");
  const statusFilter = getMultiSelectValues("baFilterStatus");
  const ownerFilter = getMultiSelectValues("baFilterOwner");
  const regulatoryOnly = document.getElementById("baRegulatoryFilterBtn")?.classList.contains("active");
  const signedOnly = document.getElementById("baBrdSignedFilterBtn")?.classList.contains("active");
  const noOwnerOnly = document.getElementById("baNoOwnerFilterBtn")?.classList.contains("active");
  const rows = state.requests.filter((r) => {
    if (!(baStage && Number(r.stage_id) === Number(baStage.id))) return false;
    if (statusFilter.length && !statusFilter.includes(String(r.status_id))) return false;
    if (ownerFilter.length && !ownerFilter.includes(String(r.ba_owner_id))) return false;
    if (noOwnerOnly && r.ba_owner_id) return false;
    if (regulatoryOnly && !r.regulatory) return false;
    if (signedOnly && !r.brd_signed) return false;
    return true;
  });
  const columns = [
    ["br_no", "BR No"], ["cr", "CR"], ["title", "Title"], ["description", "Description"],
    ["priority_rank", "Priority Rank"], ["priority", "Priority"], ["stage", "Stage"], ["status", "Status"],
    ["analysis_planned_start_date", "Analysis Start Date"], ["analysis_planned_end_date", "Analysis End Date"],
    ["ba_owner", "BA Owner"], 
    ["brd_signed", "BRD Signed"], ["brd_signed_date", "BRD Signed Date"], ["last_comment", "Last Comment"],
  ];
  document.querySelector("#baTable thead tr").innerHTML = columns.map(([key, label]) => {
    const active = state.baSort.key === key;
    const arrow = active ? `<span class="th-sort-arrow">${state.baSort.dir === "asc" ? "\u25b2" : "\u25bc"}</span>` : "";
    return `<th class="th-sortable" data-ba-sort="${key}" aria-sort="${active ? (state.baSort.dir === "asc" ? "ascending" : "descending") : "none"}">${escapeHtml(label)}${arrow}</th>`;
  }).join("");
  const sortedRows = [...rows].sort((a, b) => {
    const key = state.baSort.key;
    if (!key) return 0;
    const av = String(a[key] ?? "").trim();
    const bv = String(b[key] ?? "").trim();
    if (!av && bv) return 1;
    if (!bv && av) return -1;
    const cmp = av.toLocaleLowerCase().localeCompare(bv.toLocaleLowerCase(), undefined, { numeric: true });
    return state.baSort.dir === "asc" ? cmp : -cmp;
  });
  document.getElementById("baBody").innerHTML = sortedRows.length ? sortedRows.map((r) => `<tr class="clickable-row" data-ba-id="${r.id}">
    <td>${escapeHtml(r.br_no)}</td><td>${escapeHtml(r.cr)}</td><td class="td-wrap">${escapeHtml(r.title)}</td><td class="td-wrap">${escapeHtml(r.description)}</td>
    <td>${escapeHtml(r.priority_rank)}</td><td>${renderWorkflowBadge(r.priority, "priority")}</td><td>${renderWorkflowBadge(r.stage, "stage")}</td><td>${renderWorkflowBadge(r.status, "status")}</td>
    <td>${escapeHtml(r.analysis_planned_start_date || "")}</td><td>${escapeHtml(r.analysis_planned_end_date || "")}</td><td>${escapeHtml(r.ba_owner || "")}</td><td>${r.brd_signed ? "Yes" : "No"}</td><td>${escapeHtml(r.brd_signed_date || "")}</td><td class="td-wrap">${escapeHtml(r.last_comment || "")}</td></tr>`).join("") : '<tr><td colspan="13" class="empty">No BA requests found.</td></tr>';
  document.getElementById("baFooter").textContent = `${sortedRows.length} request${sortedRows.length === 1 ? "" : "s"}`;
}

function renderBaStatistics() {
  const stats = state.baStats;
  if (!stats) return;
  const fromMonth = String(stats.from).slice(0, 7);
  const toMonth = new Date(`${String(stats.to).slice(0, 10)}T00:00:00Z`);
  toMonth.setUTCMonth(toMonth.getUTCMonth() - 1);
  const months = [];
  const cursor = new Date(`${fromMonth}-01T00:00:00Z`);
  while (cursor <= toMonth) {
    const key = cursor.toISOString().slice(0, 7);
    months.push({ key, label: new Intl.DateTimeFormat(undefined, { month: "short", year: "numeric", timeZone: "UTC" }).format(cursor) });
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  const monthCounts = new Map(months.map((m) => [m.key, 0]));
  const monthSla = new Map(months.map((m) => [m.key, []]));
  const owners = new Map();
  for (const row of stats.signed || []) {
    const month = String(row.brd_signed_date || "").slice(0, 7);
    if (!monthCounts.has(month)) continue;
    monthCounts.set(month, monthCounts.get(month) + 1);
    if (String(row.ba_sla_status || "").toLowerCase() === "completed" && Number.isFinite(Number(row.ba_sla_days))) {
      monthSla.get(month).push(Number(row.ba_sla_days));
    }
    const owner = row.ba_owner || "Unassigned";
    owners.set(owner, (owners.get(owner) || 0) + 1);
  }
  const signedTotal = [...monthCounts.values()].reduce((sum, count) => sum + count, 0);
  const completedSla = [...monthSla.values()].flat();
  const average = (values) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
  const today = new Date().toISOString().slice(0, 10);
  const overdueUnsigned = state.requests.filter((r) => r.ba_required && !r.brd_signed && r.analysis_planned_end_date && r.analysis_planned_end_date < today && !["completed", "cancelled", "canceled", "closed"].includes(String(r.status || "").toLowerCase())).length;
  document.getElementById("baStatsPeriod").textContent = `${months[0]?.label || ""} – ${months.at(-1)?.label || ""}`;
  document.getElementById("baStatsTiles").innerHTML = [
    [signedTotal, "Signed BRDs (12 months)"],
    [(signedTotal / (months.length || 12)).toFixed(1), "Average signed per month"],
    [average(completedSla) == null ? "—" : `${average(completedSla).toFixed(1)} d`, "Average completed BA Stage SLA (working days)"],
    [stats.inProgress, "BA requests in progress"],
    [overdueUnsigned, "Unsigned past planned end", overdueUnsigned ? "kpi-warning" : ""],
  ].map(([num, label, variant = ""]) => `<div class="kpi-tile ${variant}"><div class="kpi-num">${escapeHtml(num)}</div><div class="kpi-lbl">${escapeHtml(label)}</div></div>`).join("");
  document.getElementById("baMonthlyStats").innerHTML = months.map(({ key, label }) => {
    const sla = average(monthSla.get(key));
    return `<tr><td>${escapeHtml(label)}</td><td>${monthCounts.get(key)}</td><td>${sla == null ? "—" : `${sla.toFixed(1)} d`}</td></tr>`;
  }).join("");
  const ownerRows = [...owners.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  document.getElementById("baOwnerStats").innerHTML = ownerRows.length ? ownerRows.map(([owner, count]) => `<tr><td>${escapeHtml(owner)}</td><td>${count}</td><td>${(count / (months.length || 12)).toFixed(1)}</td></tr>`).join("") : '<tr><td colspan="3" class="empty">No signed BRDs in this period.</td></tr>';
}

function renderFilterResults() {
  if (state.screen === "ba") renderBaTable();
  else renderTable();
}

async function loadIncidents() {
  state.incidents = enrichAging(await api("/api/incidents"));
  renderTable();
}

async function loadData() {
  if (state.screen === "workload") await loadOwnershipWorkload();
  else if (state.screen === "calendar") await loadCalendarData();
  else if (state.screen === "followup") await loadFollowupData();
  else if (state.screen === "myfollowups") await loadMyFollowupsData();
  else if (state.screen === "incidents") await loadIncidents();
  else {
    await loadRequests();
    if (state.screen === "ba") {
      renderBaTable();
    }
  }
}

function switchScreen(screen) {
  if (state.screen === screen) return;
  state.screen = screen;
  configureDateFilterOptions();
  state.selectedIds.clear();
  document.querySelectorAll(".screen-tab").forEach((t) => t.classList.toggle("active", t.dataset.screen === screen));

  const isFollowup = screen === "followup";
  const isMyFollowups = screen === "myfollowups";
  const isDashboard = screen === "dashboard";
  const isStageSla = screen === "stagesla";
  const isWorkload = screen === "workload";
  const isBa = screen === "ba";
  const isCalendar = screen === "calendar";
  document.getElementById("listScreen").classList.toggle("hidden", isFollowup || isMyFollowups || isDashboard || isStageSla || isWorkload || isBa || isCalendar);
  document.getElementById("baScreen").classList.toggle("hidden", !isBa);
  document.getElementById("calendarScreen").classList.toggle("hidden", !isCalendar);
  document.getElementById("followupScreen").classList.toggle("hidden", !isFollowup);
  document.getElementById("myFollowupsScreen").classList.toggle("hidden", !isMyFollowups);
  document.getElementById("dashboardScreen").classList.toggle("hidden", !isDashboard);
  document.getElementById("stageSlaScreen").classList.toggle("hidden", !isStageSla);
  document.getElementById("ownershipWorkloadScreen").classList.toggle("hidden", !isWorkload);
  document.getElementById("newRequestBtn").classList.toggle("hidden", isFollowup || isMyFollowups || isDashboard || isStageSla || isWorkload || isBa || isCalendar);

  if (isBa || isCalendar) { loadData(); return; }

  if (isStageSla) {
    loadStageSlaScreen();
    return;
  }

  if (isWorkload) {
    loadOwnershipWorkload();
    return;
  }

  if (isFollowup) {
    loadFollowupData();
    return;
  }

  if (isMyFollowups) {
    loadMyFollowupsData();
    return;
  }

  if (isDashboard) {
    loadDashboardData();
    return;
  }

  state.sort = { key: null, dir: "asc" };
  state.visibleCols = loadColumnPrefs();
  document.getElementById("newRequestBtn").textContent = screen === "incidents" ? "+ New Incident" : "+ New Request";
  document.querySelectorAll("[data-br-only]").forEach((el) => el.classList.toggle("hidden", screen === "incidents"));
  document.getElementById("flagFiltersSection").classList.toggle("hidden", screen === "incidents");
  clearFilters();
  renderTableHeader();
  renderColConfigDropdown();
  loadData();
}
