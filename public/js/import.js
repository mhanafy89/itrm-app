const IMPORT_STEP_LABELS = [
  "Upload", "Auto-detect", "Map columns", "Preview",
  "Compare", "Differences", "Decide", "Merge", "Summary",
];

const IMPORT = {
  step: 1,
  target: "business_requests",
  fileName: "",
  fileType: "",
  headers: [],
  rows: [],
  fieldMeta: null,     // /api/import/fields response
  mapping: {},
  records: [],
  summary: null,
  decisions: {},       // rowIndex -> 'insert' | 'update' | 'skip'
  result: null,
  historyView: false,
  error: "",
};

function targetFields() {
  return (IMPORT.fieldMeta && IMPORT.fieldMeta[IMPORT.target] && IMPORT.fieldMeta[IMPORT.target].fields) || [];
}
function targetKeyFields() {
  return (IMPORT.fieldMeta && IMPORT.fieldMeta[IMPORT.target] && IMPORT.fieldMeta[IMPORT.target].idKeys) || [];
}
function mappedFieldDefs() {
  return targetFields().filter((f) => IMPORT.mapping[f.field]);
}

function el(id) { return document.getElementById(id); }

async function openImportWizard() {
  if (!IMPORT.fieldMeta) {
    try { IMPORT.fieldMeta = await api("/api/import/fields"); }
    catch (err) { alert("Could not load import configuration: " + err.message); return; }
  }
  resetImportState();
  el("importOverlay").classList.remove("hidden");
  el("importModal").classList.remove("hidden");
  lockBodyScroll();
  renderImport();
}

function resetImportState() {
  IMPORT.step = 1;
  IMPORT.fileName = "";
  IMPORT.fileType = "";
  IMPORT.headers = [];
  IMPORT.rows = [];
  IMPORT.mapping = {};
  IMPORT.records = [];
  IMPORT.summary = null;
  IMPORT.decisions = {};
  IMPORT.result = null;
  IMPORT.historyView = false;
  IMPORT.error = "";
}

function closeImportWizard() {
  el("importOverlay").classList.add("hidden");
  el("importModal").classList.add("hidden");
  unlockBodyScroll();
}

function gotoImportStep(n) {
  IMPORT.step = n;
  IMPORT.error = "";
  renderImport();
}

function renderImport() {
  if (IMPORT.historyView) { renderImportHistory(); return; }
  el("importSteps").classList.remove("hidden");
  document.querySelector(".import-footer").classList.remove("hidden");
  renderImportSteps();
  renderImportBody();
  updateImportFooter();
}

function renderImportSteps() {
  el("importSteps").innerHTML = IMPORT_STEP_LABELS.map((label, i) => {
    const n = i + 1;
    const cls = n === IMPORT.step ? "active" : n < IMPORT.step ? "done" : "";
    const badge = n < IMPORT.step ? "\u2713" : n;
    return `<li class="import-step ${cls}"><span class="import-step-num">${badge}</span>${escapeHtml(label)}</li>`;
  }).join("");
}

function updateImportFooter() {
  const back = el("importBackBtn");
  const next = el("importNextBtn");
  const info = el("importFooterInfo");
  const s = IMPORT.step;

  back.classList.toggle("hidden", s === 1);
  back.textContent = s === 9 ? "Start Another" : "Back";

  next.classList.remove("hidden");
  next.textContent = s === 9 ? "Close" : s === 3 ? "Analyze \u2192" : s === 8 ? "Perform Merge" : "Next \u2192";
  next.disabled = s === 1 && IMPORT.rows.length === 0;

  info.textContent = importFooterInfo();
}

function importFooterInfo() {
  if (IMPORT.step === 1) return IMPORT.fileName ? `${IMPORT.fileName} \u2014 ${IMPORT.rows.length} row(s)` : "Choose an .xlsx or .csv file to continue";
  if (IMPORT.step === 5 && IMPORT.summary) {
    const s = IMPORT.summary;
    return `${s.new} new \u00b7 ${s.update} to update \u00b7 ${s.duplicate} duplicate \u00b7 ${s.invalid} invalid`;
  }
  return "";
}

// ---- Step rendering ----

function renderImportBody() {
  const body = el("importBody");
  const errHtml = IMPORT.error ? `<div class="import-error-box">${escapeHtml(IMPORT.error)}</div>` : "";
  const renderers = {
    1: renderImportStep1, 2: renderImportStep2, 3: renderImportStep3,
    4: renderImportStep4, 5: renderImportStep5, 6: renderImportStep6,
    7: renderImportStep7, 8: renderImportStep8, 9: renderImportStep9,
  };
  body.innerHTML = errHtml + (renderers[IMPORT.step] ? renderers[IMPORT.step]() : "");
  wireImportStep();
}

function stepHeader(title, desc) {
  return `<div class="import-step-title">${escapeHtml(title)}</div><p class="import-step-desc">${escapeHtml(desc)}</p>`;
}

function renderImportStep1() {
  const targets = IMPORT.fieldMeta;
  const choices = Object.entries(targets).map(([key, def]) =>
    `<label class="${IMPORT.target === key ? "selected" : ""}">
      <input type="radio" name="importTarget" value="${key}" ${IMPORT.target === key ? "checked" : ""} />
      <span>${escapeHtml(def.label)}</span>
    </label>`).join("");

  const chip = IMPORT.fileName
    ? `<div class="import-file-chip">\uD83D\uDCC4 <strong>${escapeHtml(IMPORT.fileName)}</strong> \u2014 ${IMPORT.rows.length} row(s), ${IMPORT.headers.length} column(s)</div>`
    : "";

  return stepHeader("Upload a file", "Choose what you're importing, then select an Excel (.xlsx) or CSV file.") +
    `<div class="import-target-choice">${choices}</div>
     <div id="importDropzone" class="import-dropzone">
       <div class="import-dropzone-icon">\u2601</div>
       <div class="import-dropzone-main">Drop your file here or click to browse</div>
       <div class="import-dropzone-sub">Supported formats: .xlsx and .csv</div>
       <input type="file" id="importFileInput" accept=".xlsx,.csv,.txt" hidden />
     </div>
     ${chip}`;
}

function renderMappingTable(editable) {
  const sample = IMPORT.rows[0] || {};
  const keyFields = new Set(targetKeyFields().map((k) => k.field));
  const options = (selected) =>
    `<option value="">\u2014 not mapped \u2014</option>` +
    IMPORT.headers.map((h) => `<option value="${escapeHtml(h)}" ${h === selected ? "selected" : ""}>${escapeHtml(h)}</option>`).join("");

  const rows = targetFields().map((f) => {
    const mappedHeader = IMPORT.mapping[f.field] || "";
    const sampleVal = mappedHeader ? String(sample[mappedHeader] ?? "") : "";
    const keyBadge = keyFields.has(f.field) ? `<span class="import-map-key-badge">KEY</span>` : "";
    const reqMark = f.required ? ` <span class="req">*</span>` : "";
    const colCell = editable
      ? `<select data-map-field="${f.field}">${options(mappedHeader)}</select>`
      : (mappedHeader
          ? `<span class="import-map-status matched">\u2713 ${escapeHtml(mappedHeader)}</span>`
          : `<span class="import-map-status unmatched">\u2014 not detected</span>`);
    return `<tr>
      <td class="import-map-field">${escapeHtml(f.label)}${reqMark}${keyBadge}</td>
      <td>${colCell}</td>
      <td class="import-map-sample" title="${escapeHtml(sampleVal)}">${escapeHtml(sampleVal)}</td>
    </tr>`;
  }).join("");

  return `<div class="import-preview-wrap"><table class="import-map-table">
    <thead><tr><th>Target field</th><th>${editable ? "Mapped column" : "Detected column"}</th><th>Sample</th></tr></thead>
    <tbody>${rows}</tbody></table></div>`;
}

function renderImportStep2() {
  const matched = targetFields().filter((f) => IMPORT.mapping[f.field]).length;
  return stepHeader("Auto-detected columns",
    `We matched ${matched} of ${targetFields().length} fields from your file headers. Review below, then adjust on the next step if needed.`) +
    renderMappingTable(false);
}

function renderImportStep3() {
  return stepHeader("Map columns", "Adjust how uploaded columns map to fields. Key fields are used to match existing records; Title is required to insert new records.") +
    renderMappingTable(true);
}

function renderImportStep4() {
  const defs = mappedFieldDefs();
  if (!defs.length) return stepHeader("Preview records", "No columns are mapped yet.") + `<div class="import-empty">Go back and map at least one column.</div>`;
  const shown = IMPORT.rows.slice(0, 100);
  const head = defs.map((f) => `<th>${escapeHtml(f.label)}</th>`).join("");
  const bodyRows = shown.map((row) => {
    const cells = defs.map((f) => {
      const v = String(row[IMPORT.mapping[f.field]] ?? "");
      return `<td title="${escapeHtml(v)}">${escapeHtml(v)}</td>`;
    }).join("");
    return `<tr>${cells}</tr>`;
  }).join("");
  const more = IMPORT.rows.length > shown.length ? `<p class="import-step-desc">Showing first ${shown.length} of ${IMPORT.rows.length} rows.</p>` : "";
  return stepHeader("Preview records", `Review the ${IMPORT.rows.length} record(s) as they will be read from the file.`) +
    `<div class="import-preview-wrap"><table class="import-preview-table"><thead><tr>${head}</tr></thead><tbody>${bodyRows}</tbody></table></div>${more}`;
}

function summaryCards(cards) {
  return `<div class="import-summary-cards">` + cards.map((c) =>
    `<div class="import-summary-card ${c.cls}"><div class="num">${c.num}</div><div class="lbl">${escapeHtml(c.lbl)}</div></div>`).join("") + `</div>`;
}

function renderImportStep5() {
  const s = IMPORT.summary || { new: 0, update: 0, duplicate: 0, invalid: 0 };
  const cards = summaryCards([
    { cls: "new", num: s.new, lbl: "New records" },
    { cls: "update", num: s.update, lbl: "To update" },
    { cls: "dup", num: s.duplicate, lbl: "Duplicates" },
    { cls: "invalid", num: s.invalid, lbl: "Invalid" },
  ]);
  const rows = IMPORT.records.map((r) => `
    <tr>
      <td>${escapeHtml(r.key || "\u2014")}</td>
      <td class="import-map-sample" title="${escapeHtml(r.title || "")}">${escapeHtml(r.title || "")}</td>
      <td><span class="outcome-badge outcome-${r.outcome}">${outcomeLabel(r.outcome)}</span></td>
      <td>${r.matchedBy ? "matched by " + escapeHtml(r.matchedBy) : (r.errors && r.errors.length ? escapeHtml(r.errors.join(" ")) : "")}</td>
    </tr>`).join("");
  return stepHeader("Compare against existing data", "Each row is matched against existing records using the key fields.") +
    cards +
    `<div class="import-review-wrap"><table class="import-review-table">
      <thead><tr><th>Key</th><th>Title</th><th>Result</th><th>Detail</th></tr></thead>
      <tbody>${rows}</tbody></table></div>`;
}

function renderImportStep6() {
  const updates = IMPORT.records.filter((r) => r.outcome === "update");
  if (!updates.length) {
    return stepHeader("Differences", "No changes to existing records were detected.") +
      `<div class="import-empty">Nothing to compare \u2014 all matched rows are identical, or all rows are new.</div>`;
  }
  const cards = updates.map((r) => {
    const diffRows = r.diffs.map((d) => `
      <div class="import-diff-row">
        <span class="import-diff-label">${escapeHtml(d.label)}</span>
        <span class="import-diff-current">${d.current ? escapeHtml(d.current) : "<span class=\"import-diff-empty\">(empty)</span>"}</span>
        <span class="import-diff-arrow">\u2192</span>
        <span class="import-diff-uploaded">${d.uploaded ? escapeHtml(d.uploaded) : "<span class=\"import-diff-empty\">(empty)</span>"}</span>
      </div>`).join("");
    const newLk = r.newLookups && r.newLookups.length
      ? `<div class="import-newlookup-note">New lookup value(s) will be created: ${escapeHtml(r.newLookups.map((n) => n.name).join(", "))}</div>` : "";
    return `<div class="import-diff-card">
      <div class="import-diff-card-head">
        <span class="import-diff-card-key">${escapeHtml(r.key || "\u2014")}</span>
        <span class="import-diff-card-title">${escapeHtml(r.title || "")}</span>
        <span class="outcome-badge outcome-update">Update</span>
      </div>
      <div class="import-diff-rows">${diffRows}</div>${newLk}
    </div>`;
  }).join("");
  return stepHeader("Differences", `${updates.length} record(s) will change. Current value \u2192 uploaded value.`) + cards;
}

function decisionButtons(r) {
  const canInsert = r.outcome === "new";
  const canUpdate = !!r.entityId;
  const isInvalid = r.outcome === "invalid";
  const cur = IMPORT.decisions[r.rowIndex];
  const btn = (act, label, enabled) =>
    `<button data-decide="${act}" data-row="${r.rowIndex}" class="${cur === act ? "active" : ""}" ${enabled ? "" : "disabled"}>${label}</button>`;
  return `<div class="import-decision-actions">
    ${btn("insert", "Insert New", canInsert && !isInvalid)}
    ${btn("update", "Update", canUpdate && !isInvalid)}
    ${btn("skip", "Skip", true)}
  </div>`;
}

function renderImportStep7() {
  const rows = IMPORT.records.map((r) => `
    <tr class="import-decision-row">
      <td>${escapeHtml(r.key || "\u2014")}</td>
      <td class="import-map-sample" title="${escapeHtml(r.title || "")}">${escapeHtml(r.title || "")}</td>
      <td><span class="outcome-badge outcome-${r.outcome}">${outcomeLabel(r.outcome)}</span></td>
      <td>${decisionButtons(r)}</td>
    </tr>`).join("");
  return stepHeader("Decide what to do", "Choose an action per record. Defaults follow the comparison; adjust as needed.") +
    `<div class="import-bulk-bar">
      <span class="import-step-desc" style="margin:0">Bulk:</span>
      <button type="button" class="btn" data-bulk="suggested">Use suggested</button>
      <button type="button" class="btn" data-bulk="insert">Insert all new</button>
      <button type="button" class="btn" data-bulk="update">Update all matched</button>
      <button type="button" class="btn" data-bulk="skip">Skip all</button>
    </div>
    <div class="import-review-wrap"><table class="import-review-table">
      <thead><tr><th>Key</th><th>Title</th><th>Result</th><th>Action</th></tr></thead>
      <tbody>${rows}</tbody></table></div>`;
}

function decisionCounts() {
  const c = { insert: 0, update: 0, skip: 0 };
  for (const r of IMPORT.records) {
    const a = IMPORT.decisions[r.rowIndex] || "skip";
    c[a] = (c[a] || 0) + 1;
  }
  return c;
}

function renderImportStep8() {
  const c = decisionCounts();
  const cards = summaryCards([
    { cls: "new", num: c.insert, lbl: "Will insert" },
    { cls: "update", num: c.update, lbl: "Will update" },
    { cls: "dup", num: c.skip, lbl: "Will skip" },
  ]);
  return stepHeader("Perform merge", "Review the plan below, then click \u201CPerform Merge\u201D to apply changes. Missing lookup values will be created automatically.") +
    cards +
    `<p class="import-step-desc">Importing into <strong>${escapeHtml(IMPORT.fieldMeta[IMPORT.target].label)}</strong> from <strong>${escapeHtml(IMPORT.fileName)}</strong>. This will be recorded in the import history.</p>`;
}

function renderImportStep9() {
  const r = IMPORT.result;
  if (!r) return `<div class="import-empty">No result.</div>`;
  const s = r.summary;
  const cards = summaryCards([
    { cls: "new", num: s.new, lbl: "New records" },
    { cls: "update", num: s.updated, lbl: "Updated" },
    { cls: "dup", num: s.duplicate, lbl: "Duplicates" },
    { cls: "dup", num: s.skipped, lbl: "Skipped" },
    { cls: "invalid", num: s.invalid, lbl: "Invalid" },
    { cls: "error", num: s.error, lbl: "Errors" },
  ]);
  let errorsHtml = "";
  if (r.errors && r.errors.length) {
    errorsHtml = `<div class="import-error-box"><strong>${r.errors.length} error(s):</strong><ul style="margin:6px 0 0;padding-left:18px">` +
      r.errors.map((e) => `<li>Row ${e.rowIndex + 1}${e.key ? " (" + escapeHtml(e.key) + ")" : ""}: ${escapeHtml(e.message)}</li>`).join("") +
      `</ul></div>`;
  }
  return stepHeader("Import complete", "Here's what happened. A full record has been saved to the import history.") +
    cards + errorsHtml +
    `<p class="import-step-desc">Batch #${r.batchId} \u00b7 ${s.total} row(s) processed.</p>`;
}

function outcomeLabel(o) {
  return { new: "New", update: "Update", duplicate: "Duplicate", invalid: "Invalid", error: "Error", skipped: "Skipped", updated: "Updated" }[o] || o;
}

// ---- Per-step wiring ----

function wireImportStep() {
  if (IMPORT.step === 1) wireImportStep1();
  else if (IMPORT.step === 3) wireImportStep3();
  else if (IMPORT.step === 7) wireImportStep7();
}

function wireImportStep1() {
  document.querySelectorAll('input[name="importTarget"]').forEach((radio) => {
    radio.addEventListener("change", async () => {
      IMPORT.target = radio.value;
      // Re-suggest mapping if a file is already loaded.
      if (IMPORT.headers.length) await reparseMapping();
      renderImportBody();
      updateImportFooter();
    });
  });
  const dz = el("importDropzone");
  const input = el("importFileInput");
  dz.addEventListener("click", () => input.click());
  dz.addEventListener("dragover", (e) => { e.preventDefault(); dz.classList.add("dragover"); });
  dz.addEventListener("dragleave", () => dz.classList.remove("dragover"));
  dz.addEventListener("drop", (e) => {
    e.preventDefault();
    dz.classList.remove("dragover");
    if (e.dataTransfer.files && e.dataTransfer.files[0]) handleImportFile(e.dataTransfer.files[0]);
  });
  input.addEventListener("change", () => { if (input.files[0]) handleImportFile(input.files[0]); });
}

function wireImportStep3() {
  document.querySelectorAll("[data-map-field]").forEach((sel) => {
    sel.addEventListener("change", () => {
      IMPORT.mapping[sel.dataset.mapField] = sel.value || null;
    });
  });
}

function wireImportStep7() {
  el("importBody").querySelectorAll("[data-decide]").forEach((btn) => {
    btn.addEventListener("click", () => {
      IMPORT.decisions[Number(btn.dataset.row)] = btn.dataset.decide;
      renderImportBody();
    });
  });
  el("importBody").querySelectorAll("[data-bulk]").forEach((btn) => {
    btn.addEventListener("click", () => {
      applyBulkDecision(btn.dataset.bulk);
      renderImportBody();
    });
  });
}

function applyBulkDecision(kind) {
  for (const r of IMPORT.records) {
    if (kind === "suggested") IMPORT.decisions[r.rowIndex] = r.suggestedAction;
    else if (kind === "skip") IMPORT.decisions[r.rowIndex] = "skip";
    else if (kind === "insert") IMPORT.decisions[r.rowIndex] = r.outcome === "new" ? "insert" : "skip";
    else if (kind === "update") IMPORT.decisions[r.rowIndex] = r.entityId ? "update" : (r.suggestedAction);
  }
}

// ---- Async operations ----

async function handleImportFile(file) {
  IMPORT.fileName = file.name;
  IMPORT.error = "";
  setImportBusy("Reading file\u2026");
  try {
    const b64 = await readFileAsBase64(file);
    IMPORT.fileB64 = b64;
    const resp = await api("/api/import/parse", {
      method: "POST",
      body: JSON.stringify({ filename: file.name, contentBase64: b64, target: IMPORT.target }),
    });
    IMPORT.fileType = resp.fileType;
    IMPORT.headers = resp.headers;
    IMPORT.rows = resp.rows;
    IMPORT.mapping = resp.suggestedMapping || {};
    if (!IMPORT.rows.length) IMPORT.error = "No data rows were found in the file.";
  } catch (err) {
    IMPORT.headers = []; IMPORT.rows = [];
    IMPORT.error = err.message;
  }
  renderImportBody();
  updateImportFooter();
}

async function reparseMapping() {
  // Re-derive the suggested mapping for the newly chosen target.
  if (!IMPORT.fileB64) return;
  try {
    const resp = await api("/api/import/parse", {
      method: "POST",
      body: JSON.stringify({ filename: IMPORT.fileName, contentBase64: IMPORT.fileB64, target: IMPORT.target }),
    });
    IMPORT.mapping = resp.suggestedMapping || {};
  } catch { /* keep existing mapping on failure */ }
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => { const s = String(fr.result); resolve(s.slice(s.indexOf(",") + 1)); };
    fr.onerror = () => reject(new Error("Could not read the file."));
    fr.readAsDataURL(file);
  });
}

function validateMapping() {
  const titleMapped = !!IMPORT.mapping.title;
  const keyMapped = targetKeyFields().some((k) => IMPORT.mapping[k.field]);
  if (!titleMapped && !keyMapped) {
    IMPORT.error = "Map at least the Title field (to insert) or a key field like " +
      targetKeyFields().map((k) => k.label).join(" / ") + " (to match existing records).";
    renderImportBody();
    return false;
  }
  return true;
}

async function runImportAnalyze() {
  setImportBusy("Analyzing records against existing data\u2026");
  const resp = await api("/api/import/analyze", {
    method: "POST",
    body: JSON.stringify({ target: IMPORT.target, mapping: IMPORT.mapping, rows: IMPORT.rows }),
  });
  IMPORT.records = resp.records;
  IMPORT.summary = resp.summary;
  IMPORT.decisions = {};
  for (const r of resp.records) IMPORT.decisions[r.rowIndex] = r.suggestedAction;
}

async function runImportCommit() {
  setImportBusy("Merging records\u2026");
  const resp = await api("/api/import/commit", {
    method: "POST",
    body: JSON.stringify({
      target: IMPORT.target,
      filename: IMPORT.fileName,
      fileType: IMPORT.fileType,
      mapping: IMPORT.mapping,
      rows: IMPORT.rows,
      decisions: IMPORT.decisions,
    }),
  });
  IMPORT.result = resp;
  await loadLookups();
  await loadData();
}

function setImportBusy(msg) {
  el("importBody").innerHTML = `<div class="import-busy">${escapeHtml(msg)}</div>`;
  el("importNextBtn").disabled = true;
  el("importBackBtn").disabled = true;
}

async function importNext() {
  const s = IMPORT.step;
  try {
    if (s === 1) { if (IMPORT.rows.length) gotoImportStep(2); }
    else if (s === 2) gotoImportStep(3);
    else if (s === 3) { if (!validateMapping()) return; await runImportAnalyze(); gotoImportStep(4); }
    else if (s === 4) gotoImportStep(5);
    else if (s === 5) gotoImportStep(6);
    else if (s === 6) gotoImportStep(7);
    else if (s === 7) gotoImportStep(8);
    else if (s === 8) { await runImportCommit(); gotoImportStep(9); }
    else if (s === 9) closeImportWizard();
  } catch (err) {
    IMPORT.error = err.message;
    renderImport();
  } finally {
    el("importNextBtn").disabled = false;
    el("importBackBtn").disabled = false;
  }
}

function importBack() {
  if (IMPORT.step === 9) { resetImportState(); renderImport(); return; }
  if (IMPORT.step > 1) gotoImportStep(IMPORT.step - 1);
}

// ---- Import history ----

async function showImportHistory() {
  IMPORT.historyView = true;
  IMPORT.historyDetail = null;
  el("importSteps").classList.add("hidden");
  document.querySelector(".import-footer").classList.add("hidden");
  el("importBody").innerHTML = `<div class="import-busy">Loading history\u2026</div>`;
  try {
    IMPORT.historyList = await api("/api/import/history");
  } catch (err) {
    el("importBody").innerHTML = `<div class="import-error-box">${escapeHtml(err.message)}</div>`;
    return;
  }
  renderImportHistory();
}

function renderImportHistory() {
  el("importSteps").classList.add("hidden");
  document.querySelector(".import-footer").classList.add("hidden");
  const body = el("importBody");

  if (IMPORT.historyDetail) { renderImportHistoryDetail(); return; }

  const list = IMPORT.historyList || [];
  const rows = list.map((b) => `
    <tr class="import-history-row" data-batch="${b.id}">
      <td>${escapeHtml(formatCommentDate(b.created_at))}</td>
      <td>${escapeHtml(b.filename || "\u2014")}</td>
      <td>${escapeHtml(b.target === "incidents" ? "Incidents" : "Business Requests")}</td>
      <td><div class="import-history-counts">
        <span class="outcome-badge outcome-new">${b.new_count} new</span>
        <span class="outcome-badge outcome-update">${b.updated_count} upd</span>
        <span class="outcome-badge outcome-duplicate">${b.duplicate_count} dup</span>
        <span class="outcome-badge outcome-invalid">${b.invalid_count} inv</span>
        <span class="outcome-badge outcome-error">${b.error_count} err</span>
      </div></td>
    </tr>`).join("");
  const table = list.length
    ? `<div class="import-review-wrap"><table class="import-history-table">
        <thead><tr><th>When</th><th>File</th><th>Target</th><th>Outcome</th></tr></thead>
        <tbody>${rows}</tbody></table></div>`
    : `<div class="import-empty">No imports yet.</div>`;

  body.innerHTML = stepHeader("Import history", "Every import is recorded here. Click a batch to see per-row details.") +
    `<button type="button" class="btn import-history-back" id="importHistExit">\u2190 Back to wizard</button>` + table;

  el("importHistExit").addEventListener("click", exitImportHistory);
  body.querySelectorAll(".import-history-row").forEach((tr) => {
    tr.addEventListener("click", () => openImportHistoryDetail(Number(tr.dataset.batch)));
  });
}

async function openImportHistoryDetail(id) {
  el("importBody").innerHTML = `<div class="import-busy">Loading batch\u2026</div>`;
  try {
    IMPORT.historyDetail = await api(`/api/import/history/${id}`);
  } catch (err) {
    el("importBody").innerHTML = `<div class="import-error-box">${escapeHtml(err.message)}</div>`;
    return;
  }
  renderImportHistoryDetail();
}

function renderImportHistoryDetail() {
  const d = IMPORT.historyDetail;
  const b = d.batch;
  const cards = summaryCards([
    { cls: "new", num: b.new_count, lbl: "New" },
    { cls: "update", num: b.updated_count, lbl: "Updated" },
    { cls: "dup", num: b.duplicate_count, lbl: "Duplicate" },
    { cls: "dup", num: b.skipped_count, lbl: "Skipped" },
    { cls: "invalid", num: b.invalid_count, lbl: "Invalid" },
    { cls: "error", num: b.error_count, lbl: "Errors" },
  ]);
  const rows = d.rows.map((row) => {
    let detail = "";
    if (row.message) detail = escapeHtml(row.message);
    else if (row.diff_json) {
      try { detail = JSON.parse(row.diff_json).map((x) => `${x.label}: ${x.current || "\u2205"} \u2192 ${x.uploaded || "\u2205"}`).join("; "); }
      catch { detail = ""; }
      detail = escapeHtml(detail);
    }
    return `<tr>
      <td>${row.row_index + 1}</td>
      <td>${escapeHtml(row.key_value || "\u2014")}</td>
      <td class="import-map-sample" title="${escapeHtml(row.title || "")}">${escapeHtml(row.title || "")}</td>
      <td><span class="outcome-badge outcome-${row.outcome}">${outcomeLabel(row.outcome)}</span></td>
      <td class="import-map-sample" title="${detail}">${detail}</td>
    </tr>`;
  }).join("");

  el("importBody").innerHTML =
    stepHeader(`Batch #${b.id}`, `${escapeHtml(b.filename || "")} \u00b7 ${escapeHtml(formatCommentDate(b.created_at))}`) +
    `<button type="button" class="btn import-history-back" id="importHistDetailBack">\u2190 Back to history</button>` +
    cards +
    `<div class="import-review-wrap"><table class="import-review-table">
      <thead><tr><th>#</th><th>Key</th><th>Title</th><th>Outcome</th><th>Detail</th></tr></thead>
      <tbody>${rows}</tbody></table></div>`;

  el("importHistDetailBack").addEventListener("click", () => { IMPORT.historyDetail = null; renderImportHistory(); });
}

function exitImportHistory() {
  IMPORT.historyView = false;
  IMPORT.historyDetail = null;
  renderImport();
}

function wireImportWizard() {
  el("importBtn").addEventListener("click", openImportWizard);
  el("closeImportBtn").addEventListener("click", closeImportWizard);
  el("importOverlay").addEventListener("click", closeImportWizard);
  el("importHistoryBtn").addEventListener("click", () => {
    if (IMPORT.historyView) exitImportHistory();
    else showImportHistory();
  });
  el("importNextBtn").addEventListener("click", importNext);
  el("importBackBtn").addEventListener("click", importBack);
}
