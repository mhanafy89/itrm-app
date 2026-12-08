const REQUEST_DATE_FILTER_FIELDS = [
  ["submission_date", "Submission Date"], ["brd_signed_date", "BRD Signed Date"],
  ["analysis_planned_start_date", "BA Planned Start"], ["analysis_planned_end_date", "BA Planned End"],
  ["dev_planned_start_date", "Development Planned Start"], ["dev_planned_end_date", "Development Planned End"],
  ["qa_planned_start_date", "QA Planned Start"], ["qa_planned_end_date", "QA Planned End"],
  ["uat_planned_start_date", "UAT Planned Start"], ["uat_planned_date", "UAT Planned End"],
  ["cab_date", "CAB Date"], ["deployment_planned_end_date", "Deployment Planned End"], ["closed_date", "Closed Date"],
  ["created_at", "Created Date"], ["updated_at", "Last Updated"],
];

const INCIDENT_DATE_FILTER_FIELDS = [
  ["dev_planned_start_date", "Development Planned Start"], ["dev_planned_end_date", "Development Planned End"],
  ["qa_planned_start_date", "QA Planned Start"], ["qa_planned_end_date", "QA Planned End"],
  ["uat_planned_start_date", "UAT Planned Start"], ["uat_planned_date", "UAT Planned End"],
  ["cab_date", "CAB Date"], ["deployment_planned_end_date", "Deployment Planned End"], ["closed_date", "Closed Date"],
  ["created_at", "Created Date"], ["updated_at", "Last Updated"],
];

function configureDateFilterOptions() {
  const select = document.getElementById("dateFieldFilter");
  if (!select) return;
  const oldValue = select.value;
  const fields = state.screen === "incidents" ? INCIDENT_DATE_FILTER_FIELDS : REQUEST_DATE_FILTER_FIELDS;
  select.innerHTML = `<option value="">Choose a date field</option>${fields.map(([key, label]) => `<option value="${key}">${escapeHtml(label)}</option>`).join("")}`;
  select.value = fields.some(([key]) => key === oldValue) ? oldValue : "";
  updateDateFilterControls();
}

function updateDateFilterControls() {
  const field = document.getElementById("dateFieldFilter");
  if (!field) return;
  const from = document.getElementById("dateFromFilter");
  const to = document.getElementById("dateToFilter");
  const enabled = !!field.value;
  from.disabled = !enabled;
  to.disabled = !enabled;
  from.max = to.value || "";
  to.min = from.value || "";
  const invalidRange = from.value && to.value && from.value > to.value;
  const hint = document.getElementById("dateFilterHint");
  hint.textContent = invalidRange
    ? "The start date must be on or before the end date."
    : "Dates are inclusive. Choose one date field to filter by.";
  hint.classList.toggle("filter-error", !!invalidRange);
}

function applyFilters(rows) {
  if (state.viewMode !== "all") {
    rows = rows.filter((r) => isClosedRecord(r) === (state.viewMode === "closed"));
  }
  const search = document.getElementById("searchInput").value.trim().toLowerCase();
  const stageFilter = getMultiSelectValues("filterStage");
  const statusFilter = getMultiSelectValues("filterStatus");
  const priorityFilter = getMultiSelectValues("filterPriority");
  const buFilter = getMultiSelectValues("filterBusinessUnit");
  const bcFilter = getMultiSelectValues("filterBusinessCategory");
  const requesterFilter = getMultiSelectValues("filterRequester");
  const techOwnerFilter = getMultiSelectValues("filterTechOwner");
  const systemFilter = getMultiSelectValues("filterSystem");
  const rmFilter = getMultiSelectValues("filterRm");
  const baOwnerFilter = getMultiSelectValues("filterBaOwner");
  const dateField = document.getElementById("dateFieldFilter")?.value || "";
  const dateFrom = document.getElementById("dateFromFilter")?.value || "";
  const dateTo = document.getElementById("dateToFilter")?.value || "";
  const idField = state.screen === "incidents" ? "incident_id" : "br_no";
  if (search) rows = rows.filter((r) => [r[idField], r.title, r.description, r.cr].some((f) => (f || "").toLowerCase().includes(search)));
  if (stageFilter.length) rows = rows.filter((r) => stageFilter.includes(String(r.stage_id)));
  if (statusFilter.length) rows = rows.filter((r) => statusFilter.includes(String(r.status_id)));
  if (priorityFilter.length) rows = rows.filter((r) => priorityFilter.includes(String(r.priority_id)));
  if (buFilter.length) rows = rows.filter((r) => buFilter.includes(String(r.business_unit_id)));
  if (bcFilter.length) rows = rows.filter((r) => bcFilter.includes(String(r.business_category_id)));
  if (requesterFilter.length) rows = rows.filter((r) => requesterFilter.includes(String(r.requester_id)));
  if (techOwnerFilter.length) rows = rows.filter((r) => String(r.tech_owner_ids || "").split(",").some((id) => techOwnerFilter.includes(id)));
  if (rmFilter.length) rows = rows.filter((r) => rmFilter.includes(String(r.rm_id)));
  if (baOwnerFilter.length) rows = rows.filter((r) => baOwnerFilter.includes(String(r.ba_owner_id)));
  if (systemFilter.length) rows = rows.filter((r) => String(r.system_ids || "").split(",").some((id) => systemFilter.includes(id)));
  if (dateField && (dateFrom || dateTo)) rows = rows.filter((r) => {
    const date = String(r[dateField] || "").slice(0, 10);
    return !!date && (!dateFrom || date >= dateFrom) && (!dateTo || date <= dateTo);
  });
  if (document.getElementById("staleFilterBtn")?.classList.contains("active")) {
    rows = rows.filter((r) => r.is_stale == 1);
  }
  document.querySelectorAll("#flagFiltersSection .filter-flag-btn.active").forEach((btn) => {
    rows = rows.filter((r) => r[btn.dataset.flag] == 1);
  });
  return rows;
}

function hasActiveFilters() {
  if (document.getElementById("searchInput").value.trim()) return true;
  if (document.getElementById("dateFromFilter")?.value || document.getElementById("dateToFilter")?.value) return true;
  if (FILTER_MULTISELECTS.some(({ id }) => getMultiSelectValues(id).length > 0)) return true;
  if (document.getElementById("staleFilterBtn")?.classList.contains("active")) return true;
  return document.querySelectorAll("#flagFiltersSection .filter-flag-btn.active").length > 0;
}

function updateClearFiltersBtn() {
  document.getElementById("clearFiltersBtn").classList.toggle("hidden", !hasActiveFilters());
}

function clearFilters() {
  document.getElementById("searchInput").value = "";
  document.getElementById("dateFieldFilter").value = "";
  document.getElementById("dateFromFilter").value = "";
  document.getElementById("dateToFilter").value = "";
  updateDateFilterControls();
  FILTER_MULTISELECTS.forEach(({ id }) => {
    document.querySelectorAll(`#${id} .multi-select-dropdown input[type=checkbox]`).forEach((cb) => { cb.checked = false; });
    resetDropdownSearch(id);
    updateMultiSelectTrigger(id);
  });
  document.querySelectorAll(".filter-flag-btn").forEach((btn) => btn.classList.remove("active"));
  updateClearFiltersBtn();
  renderTable();
}

// ---- Saved filters ----

const SAVED_FILTERS_KEY = "itrm_saved_filters";

function loadSavedFilters() {
  try {
    const v = JSON.parse(localStorage.getItem(SAVED_FILTERS_KEY));
    return Array.isArray(v) ? v : [];
  } catch { return []; }
}

function persistSavedFilters(list) {
  localStorage.setItem(SAVED_FILTERS_KEY, JSON.stringify(list));
}

function getCurrentFilterState() {
  return {
    search: document.getElementById("searchInput").value.trim(),
    dateField: document.getElementById("dateFieldFilter").value,
    dateFrom: document.getElementById("dateFromFilter").value,
    dateTo: document.getElementById("dateToFilter").value,
    filters: Object.fromEntries(FILTER_MULTISELECTS.map(({ id }) => [id, getMultiSelectValues(id)])),
    flags: [...document.querySelectorAll("#flagFiltersSection .filter-flag-btn.active")].map((b) => b.dataset.flag),
  };
}

function applyFilterState(saved) {
  document.getElementById("searchInput").value = saved.search || "";
  const dateField = document.getElementById("dateFieldFilter");
  const validDateField = [...dateField.options].some((option) => option.value && option.value === saved.dateField);
  dateField.value = validDateField ? saved.dateField : "";
  document.getElementById("dateFromFilter").value = validDateField ? (saved.dateFrom || "") : "";
  document.getElementById("dateToFilter").value = validDateField ? (saved.dateTo || "") : "";
  updateDateFilterControls();
  for (const { id } of FILTER_MULTISELECTS) {
    const active = new Set(saved.filters?.[id] || []);
    document.querySelectorAll(`#${id} .multi-select-dropdown input[type=checkbox]`).forEach((cb) => {
      cb.checked = active.has(cb.value);
    });
    resetDropdownSearch(id);
    updateMultiSelectTrigger(id);
  }
  const activeFlags = new Set(saved.flags || []);
  document.querySelectorAll(".filter-flag-btn").forEach((btn) => {
    btn.classList.toggle("active", activeFlags.has(btn.dataset.flag));
  });
  updateClearFiltersBtn();
  renderTable();
}

function saveCurrentFilter(name) {
  const trimmed = name.trim();
  if (!trimmed) return;
  const list = loadSavedFilters();
  list.push({ name: trimmed, state: getCurrentFilterState() });
  persistSavedFilters(list);
  document.getElementById("savedFilterName").value = "";
  renderSavedFiltersList();
}

function deleteSavedFilter(index) {
  const list = loadSavedFilters();
  list.splice(index, 1);
  persistSavedFilters(list);
  renderSavedFiltersList();
}

function renderSavedFiltersList() {
  const list = loadSavedFilters();
  const el = document.getElementById("savedFiltersList");
  if (!list.length) {
    el.innerHTML = `<div class="saved-filters-empty">No saved filters yet.</div>`;
    return;
  }
  el.innerHTML = list.map((f, i) => `
    <div class="saved-filter-item">
      <span class="saved-filter-name" title="${escapeHtml(f.name)}">${escapeHtml(f.name)}</span>
      <div class="saved-filter-actions">
        <button type="button" class="btn btn-ghost saved-filter-apply" data-index="${i}">Apply</button>
        <button type="button" class="btn btn-ghost saved-filter-delete" data-index="${i}" title="Delete">&times;</button>
      </div>
    </div>`).join("");
}

function applySorting(rows) {
  const { key, dir } = state.sort;
  if (!key) return rows;
  const col = activeColumns().find((c) => c.key === key);
  return [...rows].sort((a, b) => {
    let av = a[key] ?? "";
    let bv = b[key] ?? "";
    if (av === "" && bv !== "") return 1;
    if (bv === "" && av !== "") return -1;
    let cmp;
    if (col?.bool) {
      cmp = (av ? 1 : 0) - (bv ? 1 : 0);
    } else if (col?.num) {
      cmp = Number(av) - Number(bv);
    } else {
      av = String(av).toLowerCase();
      bv = String(bv).toLowerCase();
      cmp = av < bv ? -1 : av > bv ? 1 : 0;
    }
    return dir === "asc" ? cmp : -cmp;
  });
}

function renderWorkflowBadge(value, type) {
  const text = String(value ?? "");
  if (!text) return "";
  const normalized = text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `<span class="workflow-badge workflow-badge-${type} workflow-badge-${type}-${normalized}">${escapeHtml(text)}</span>`;
}

function updateViewToggle() {
  const toggle = document.getElementById("viewToggle");
  if (!toggle) return;
  const data = activeData();
  const closedCount = data.filter(isClosedRecord).length;
  const counts = { open: data.length - closedCount, closed: closedCount, all: data.length };
  const labels = { open: "Open", closed: "Closed", all: "All" };
  toggle.querySelectorAll(".view-toggle-btn").forEach((btn) => {
    const view = btn.dataset.view;
    btn.classList.toggle("active", view === state.viewMode);
    btn.textContent = `${labels[view]} (${counts[view]})`;
  });
}

function updateStaleFilterBtn() {
  const btn = document.getElementById("staleFilterBtn");
  if (!btn) return;
  const count = activeData().filter((r) => r.is_stale).length;
  btn.textContent = `Stale (${STALE_THRESHOLD_DAYS}+ days) (${count})`;
}

function renderTable() {
  const tbody = document.getElementById("requestsBody");
  const allIds = new Set(activeData().map((r) => r.id));
  for (const id of state.selectedIds) {
    if (!allIds.has(id)) state.selectedIds.delete(id);
  }

  updateViewToggle();
  updateStaleFilterBtn();
  const rows = applySorting(applyFilters(activeData()));
  const visibleCols = activeColumns().filter((c) => state.visibleCols.has(c.key));
  const colCount = visibleCols.length + 2; // + select column + actions column
  const total = activeData().length;
  const footer = document.getElementById("tableFooter");
  footer.textContent = rows.length === total
    ? `${total} record${total !== 1 ? "s" : ""}`
    : `${rows.length} of ${total} record${total !== 1 ? "s" : ""}`;

  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="${colCount}" class="empty">No requests found.</td></tr>`;
    updateBulkActionsBar();
    syncSelectAllCheckbox(rows);
    return;
  }

  tbody.innerHTML = rows.map((r) => {
    const cells = visibleCols.map((c) => {
      let v;
      if (c.bool) {
        v = r[c.key] ? "\u2713" : "";
      } else if (c.datetime) {
        v = escapeHtml(formatCommentDate(r[c.key]));
      } else if (["priority", "stage", "status"].includes(c.key)) {
        v = renderWorkflowBadge(r[c.key], c.key);
      } else if (c.key === "age_days") {
        v = r.age_days == null ? "" : `<span class="${r.is_stale ? "age-stale" : ""}">${r.age_days}</span>`;
      } else {
        const raw = r[c.key] != null ? String(r[c.key]) : "";
        v = c.maxLen && raw.length > c.maxLen
          ? escapeHtml(raw.substring(0, c.maxLen)) + "\u2026"
          : escapeHtml(raw);
      }
      return `<td${c.wrap ? ' class="td-wrap"' : ""}>${v}</td>`;
    }).join("");
    const checked = state.selectedIds.has(r.id) ? "checked" : "";
    const selectCell = `<td class="select-col"><input type="checkbox" class="row-select-checkbox" data-id="${r.id}" ${checked} /></td>`;
    const highlighted = r.id === state.viewingId ? " row-highlighted" : "";
    const followed = isFollowed(entityType(), r.id);
    const followBtn = `<button class="btn btn-ghost row-follow${followed ? " following" : ""}" data-id="${r.id}" title="${followed ? "Unfollow" : "Follow"}">${followed ? "\u2605" : "\u2606"}</button>`;
    return `<tr class="clickable-row${highlighted}" data-id="${r.id}">${selectCell}${cells}<td>${followBtn}<button class="btn btn-ghost row-edit write-only" data-id="${r.id}">Edit</button></td></tr>`;
  }).join("");

  updateBulkActionsBar();
  syncSelectAllCheckbox(rows);
}

function syncSelectAllCheckbox(rows) {
  const cb = document.getElementById("selectAllCheckbox");
  if (!cb) return;
  if (!rows.length) {
    cb.checked = false;
    cb.indeterminate = false;
    return;
  }
  const selectedCount = rows.filter((r) => state.selectedIds.has(r.id)).length;
  cb.checked = selectedCount > 0 && selectedCount === rows.length;
  cb.indeterminate = selectedCount > 0 && selectedCount < rows.length;
}

function updateBulkActionsBar() {
  const bar = document.getElementById("bulkActionsBar");
  const count = state.selectedIds.size;
  bar.classList.toggle("hidden", count === 0);
  document.getElementById("bulkSelectedCount").textContent = `${count} selected`;
}

function clearSelection() {
  state.selectedIds.clear();
  renderTable();
}

// ---- Email selected records via Outlook ----

function selectedRowsInTableOrder() {
  return applySorting(applyFilters(activeData())).filter((r) => state.selectedIds.has(r.id));
}

function emailColumns() {
  return activeColumns().filter((c) => state.visibleCols.has(c.key));
}

function buildEmailTableHtml(rows, cols) {
  const th = "border:1px solid #bbb;padding:4px 8px;background:#e8eaed;text-align:left;font-weight:bold;";
  const td = "border:1px solid #bbb;padding:4px 8px;vertical-align:top;";
  const head = cols.map((c) => `<th style="${th}">${escapeHtml(c.label)}</th>`).join("");
  const body = rows.map((r) =>
    `<tr>${cols.map((c) => `<td style="${td}">${escapeHtml(getTableCopyCellValue(r, c))}</td>`).join("")}</tr>`
  ).join("");
  return `<table style="border-collapse:collapse;font-family:Calibri,Arial,sans-serif;font-size:11pt;"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

function buildEmlDraft({ to, cc, subject, messageHtml, tableHtml }) {
  const html = `<html><body style="font-family:Calibri,Arial,sans-serif;font-size:11pt;">${messageHtml}${tableHtml}</body></html>`;
  const encodedSubject = `=?UTF-8?B?${utf8ToBase64(subject)}?=`;
  const headers = [
    "X-Unsent: 1", // makes Outlook open the file as an editable draft
    `To: ${to}`,
    cc ? `Cc: ${cc}` : null,
    `Subject: ${encodedSubject}`,
    "MIME-Version: 1.0",
    "Content-Type: text/html; charset=utf-8",
    "Content-Transfer-Encoding: base64",
  ].filter(Boolean);
  const b64 = utf8ToBase64(html).replace(/.{1,76}/g, "$&\r\n");
  return headers.join("\r\n") + "\r\n\r\n" + b64;
}

function cleanAddressList(value) {
  return value.split(/[;,\s]+/).map((s) => s.trim()).filter(Boolean).join("; ");
}

function openEmailModal() {
  const rows = selectedRowsInTableOrder();
  if (!rows.length) return;
  const label = state.screen === "incidents" ? "incident" : "business request";
  document.getElementById("emailCount").textContent = `(${rows.length} record${rows.length !== 1 ? "s" : ""})`;
  document.getElementById("emailSubject").value = `ITRM Tracker - ${rows.length} ${label}${rows.length !== 1 ? "s" : ""}`;
  document.getElementById("emailMessage").value = "";
  const errorsEl = document.getElementById("emailErrors");
  errorsEl.textContent = "";
  errorsEl.classList.add("hidden");
  document.getElementById("emailOverlay").classList.remove("hidden");
  document.getElementById("emailModal").classList.remove("hidden");
  lockBodyScroll();
}

function closeEmailModal() {
  document.getElementById("emailOverlay").classList.add("hidden");
  document.getElementById("emailModal").classList.add("hidden");
  unlockBodyScroll();
}

function handleEmailOpenInOutlook() {
  const rows = selectedRowsInTableOrder();
  const errorsEl = document.getElementById("emailErrors");
  if (!rows.length) {
    errorsEl.textContent = "No selected records are visible.";
    errorsEl.classList.remove("hidden");
    return;
  }
  const subject = document.getElementById("emailSubject").value.trim() || "ITRM Tracker";
  const message = document.getElementById("emailMessage").value.trim();
  const messageHtml = message
    ? `<p>${escapeHtml(message).replace(/\r?\n/g, "<br>")}</p>`
    : "";
  const eml = buildEmlDraft({
    to: cleanAddressList(document.getElementById("emailTo").value),
    cc: cleanAddressList(document.getElementById("emailCc").value),
    subject,
    messageHtml,
    tableHtml: buildEmailTableHtml(rows, emailColumns()),
  });
  const blob = new Blob([eml], { type: "message/rfc822" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `ITRM-draft-${new Date().toISOString().slice(0, 10)}.eml`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  closeEmailModal();
}

async function handleEmailCopyTable() {
  const rows = selectedRowsInTableOrder();
  const cols = emailColumns();
  const errorsEl = document.getElementById("emailErrors");
  try {
    const html = buildEmailTableHtml(rows, cols);
    const text = [cols.map((c) => toClipboardSafeText(c.label)).join("\t"),
      ...rows.map((r) => cols.map((c) => toClipboardSafeText(getTableCopyCellValue(r, c))).join("\t"))].join("\n");
    if (navigator.clipboard && window.ClipboardItem) {
      await navigator.clipboard.write([new ClipboardItem({
        "text/html": new Blob([html], { type: "text/html" }),
        "text/plain": new Blob([text], { type: "text/plain" }),
      })]);
    } else {
      await copyToClipboard(text);
    }
    errorsEl.classList.add("hidden");
    const btn = document.getElementById("emailCopyBtn");
    const old = btn.textContent;
    btn.textContent = "Copied";
    setTimeout(() => { btn.textContent = old; }, 1200);
  } catch (err) {
    errorsEl.textContent = "Copy failed: " + err.message;
    errorsEl.classList.remove("hidden");
  }
}

function activeBulkEditFields() {
  const isIncidents = state.screen === "incidents";
  return BULK_EDIT_FIELDS.filter((f) => !isIncidents || !f.brOnly);
}

function openBulkEditModal() {
  if (!state.selectedIds.size) return;
  const count = state.selectedIds.size;
  document.getElementById("bulkEditCount").textContent = `(${count} record${count !== 1 ? "s" : ""})`;

  document.getElementById("bulkEditFields").innerHTML = activeBulkEditFields().map(({ key, label, url }) => {
    const items = (state.lookups && state.lookups[url]) || [];
    return `<label>${escapeHtml(label)}
      <select data-bulk-field="${key}">
        <option value="">-- No change --</option>
        ${items.map((i) => `<option value="${i.id}">${escapeHtml(i.name)}</option>`).join("")}
      </select>
    </label>`;
  }).join("");

  const errorsEl = document.getElementById("bulkEditErrors");
  errorsEl.textContent = "";
  errorsEl.classList.add("hidden");
  document.getElementById("bulkEditOverlay").classList.remove("hidden");
  document.getElementById("bulkEditModal").classList.remove("hidden");
  lockBodyScroll();
}

function closeBulkEditModal() {
  document.getElementById("bulkEditOverlay").classList.add("hidden");
  document.getElementById("bulkEditModal").classList.add("hidden");
  unlockBodyScroll();
}

async function handleBulkEditApply() {
  const fields = {};
  document.querySelectorAll("#bulkEditFields [data-bulk-field]").forEach((sel) => {
    if (sel.value !== "") fields[sel.dataset.bulkField] = sel.value;
  });

  const errorsEl = document.getElementById("bulkEditErrors");
  if (!Object.keys(fields).length) {
    errorsEl.textContent = "Choose at least one field to update.";
    errorsEl.classList.remove("hidden");
    return;
  }

  try {
    const result = await api(`${activeApiBase()}/bulk-update`, {
      method: "POST",
      body: JSON.stringify({ ids: [...state.selectedIds], fields }),
    });
    closeBulkEditModal();
    clearSelection();
    await loadData();
    if (result && result.errors && result.errors.length) {
      alert(`Updated ${result.updated} of ${result.total} record(s). Some records failed:\n${result.errors.join("\n")}`);
    }
  } catch (err) {
    errorsEl.textContent = err.errors ? err.errors.join(" ") : err.message;
    errorsEl.classList.remove("hidden");
  }
}
