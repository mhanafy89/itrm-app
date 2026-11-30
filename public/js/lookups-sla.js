// ---- Lookups management screen ----

const LOOKUP_LABELS = {
  "business-units": "Business Units",
  "business-categories": "Business Categories",
  priorities: "Priorities",
  stages: "Stages",
  statuses: "Statuses",
  "tech-owners": "Tech Owners",
  "ba-owners": "BA Owners",
  regulators: "Regulators",
  requesters: "Requesters",
  rms: "RMs",
  systems: "Systems",
};

let currentLookupType = "business-units";

function openLookupsScreen() {
  currentLookupType = "business-units";
  renderLookupTabs();
  selectLookupTab(currentLookupType);
  document.getElementById("lookupsOverlay").classList.remove("hidden");
  document.getElementById("lookupsModal").classList.remove("hidden");
  lockBodyScroll();
}

function closeLookupsScreen() {
  document.getElementById("lookupsOverlay").classList.add("hidden");
  document.getElementById("lookupsModal").classList.add("hidden");
  unlockBodyScroll();
}

function renderLookupTabs() {
  document.getElementById("lookupTabs").innerHTML = Object.entries(LOOKUP_LABELS)
    .map(([type, label]) => `<button class="lookup-tab${type === currentLookupType ? " active" : ""}" data-type="${type}">${escapeHtml(label)}</button>`)
    .join("");
}

function selectLookupTab(type) {
  currentLookupType = type;
  document.querySelectorAll(".lookup-tab").forEach((btn) => btn.classList.toggle("active", btn.dataset.type === type));
  document.getElementById("lookupNewName").value = "";
  renderLookupList(type);
}

function renderLookupList(type) {
  const items = state.lookups ? (state.lookups[type] || []) : [];
  const list = document.getElementById("lookupList");
  if (!items.length) {
    list.innerHTML = `<li class="lookup-empty">No items yet.</li>`;
    return;
  }
  list.innerHTML = items
    .map(
      (item) => `
    <li class="lookup-item" data-id="${item.id}">
      <span class="lookup-item-name">${escapeHtml(item.name)}</span>
      <div class="lookup-item-actions">
        <button class="btn btn-ghost lookup-edit-btn" data-id="${item.id}">Edit</button>
        <button class="btn btn-ghost lookup-delete-btn" data-id="${item.id}">Delete</button>
      </div>
    </li>`
    )
    .join("");
}

async function handleLookupAdd() {
  const input = document.getElementById("lookupNewName");
  const name = input.value.trim();
  if (!name) return;
  try {
    await api(`/api/lookups/${currentLookupType}`, { method: "POST", body: JSON.stringify({ name }) });
    input.value = "";
    await loadLookups();
    renderLookupList(currentLookupType);
  } catch (err) {
    alert(err.message);
  }
}

function handleLookupEdit(type, id, currentName) {
  const li = document.querySelector(`#lookupList .lookup-item[data-id="${id}"]`);
  if (!li) return;
  li.innerHTML = `
    <input type="text" class="lookup-inline-input" value="${escapeHtml(currentName)}" maxlength="100" />
    <div class="lookup-item-actions">
      <button class="btn btn-primary lookup-save-btn" data-id="${id}">Save</button>
      <button class="btn btn-ghost lookup-cancel-btn">Cancel</button>
    </div>`;
  const input = li.querySelector(".lookup-inline-input");
  input.focus();
  input.select();
  li.querySelector(".lookup-save-btn").addEventListener("click", async () => {
    const newName = input.value.trim();
    if (!newName) return;
    try {
      await api(`/api/lookups/${type}/${id}`, { method: "PUT", body: JSON.stringify({ name: newName }) });
      await loadLookups();
      renderLookupList(type);
    } catch (err) {
      alert(err.message);
      renderLookupList(type);
    }
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") li.querySelector(".lookup-save-btn").click();
    else if (e.key === "Escape") renderLookupList(type);
  });
  li.querySelector(".lookup-cancel-btn").addEventListener("click", () => renderLookupList(type));
}

async function handleLookupDelete(type, id, name) {
  if (!confirm(`Delete "${name}"?\n\nThis will fail if it is referenced by existing records.`)) return;
  try {
    await api(`/api/lookups/${type}/${id}`, { method: "DELETE" });
    await loadLookups();
    renderLookupList(type);
  } catch (err) {
    alert(err.message);
  }
}

// ---- SLA settings (assumptions editor) ----

const SLA_TABS = {
  stages: {
    label: "Stage times",
    hint: "Pipeline stages (checked) form the effort-driven stage SLA: their order and \"Default planned effort\" are copied into every request, where it can be changed per request. Request/Incident days belong to the older time-based SLA: a pipeline stage counts when the case is at or before it; a non-pipeline stage (e.g. Newgen, DMO) adds its own days; order 0 restarts at the first stage. Changing the pipeline affects requests the next time they are opened or changed.",
  },
  priorities: {
    label: "Priority factors",
    hint: "Used by both SLAs. Time-based SLA: stage days are multiplied by the factor and rounded up (minimum 1 day). Stage SLA: the planned effort is multiplied or divided by the factor (General > Priority factor) to give the target; consumed effort is never adjusted. The preview shows the stage SLA target for 10 man-days. Response and update cadence are reference targets.",
  },
  categories: {
    label: "Category factors",
    hint: "Time-based SLA only: extra multiplier for business requests by business category (incidents ignore it). The stage SLA does not use it.",
  },
  statuses: {
    label: "Status handling",
    hint: "Done statuses have no remaining time. Paused statuses stop the SLA clock (the target is shown as if resumed today). These also decide the starting state when a request is first tracked and how edits made in the request form (Completed, On Hold, Cancelled, In Progress) update the stage SLA.",
  },
  general: { label: "General", hint: "Weekend days, plus the stage SLA thresholds and rules. The stage SLA uses the \"Effort (man-days)\" column of Stage times as each stage's default planned effort." },
};
const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

let slaCfg = null;
let slaTab = "stages";

const slaInput = (type, i, field, value, attrs = "") =>
  `<input type="${type}" data-row="${i}" data-field="${field}" value="${escapeHtml(value)}" ${attrs} />`;

// Stage SLA target (working days) for 10 planned man-days under the current priority factor mode.
function slaTargetPreview(factor) {
  const f = Number(factor);
  if (!(f > 0)) return "\u2014";
  const days = slaCfg.settings.priority_factor_mode === "divisor" ? 10 / f : 10 * f;
  return `${Math.round(days * 100) / 100} days`;
}

function renderSlaSettingsTable() {
  const wrap = document.getElementById("slaTableWrap");
  const table = (heads, rows) =>
    `<table class="sla-table"><thead><tr>${heads.map((h) => `<th>${escapeHtml(h)}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table>`;
  const nameCell = (r) => `<td class="sla-name">${escapeHtml(r.name)}</td>`;

  if (slaTab === "stages") {
    wrap.innerHTML = table(
      ["Stage", "Order", "Pipeline", "Request days", "Incident days", "Default planned effort (man-days)"],
      slaCfg.stages.map((r, i) => `<tr>${nameCell(r)}
        <td>${slaInput("number", i, "stage_order", r.stage_order, 'min="0" max="99" step="1"')}</td>
        <td><input type="checkbox" data-row="${i}" data-field="is_pipeline" ${r.is_pipeline ? "checked" : ""} /></td>
        <td>${slaInput("number", i, "br_days", r.br_days, 'min="0" max="365" step="1"')}</td>
        <td>${slaInput("number", i, "incident_days", r.incident_days, 'min="0" max="365" step="1"')}</td>
        <td>${slaInput("number", i, "effort_days", r.effort_days, 'min="0" max="999" step="0.5"')}</td></tr>`).join("")
    );
  } else if (slaTab === "priorities") {
    wrap.innerHTML = table(
      ["Priority", "Factor", "Response (business hours)", "Status update every (days)", "Stage SLA target for 10 man-days"],
      slaCfg.priorities.map((r, i) => `<tr>${nameCell(r)}
        <td>${slaInput("number", i, "factor", r.factor, 'min="0.1" max="10" step="0.05"')}</td>
        <td>${slaInput("number", i, "response_hours", r.response_hours, 'min="0" max="999" step="0.5"')}</td>
        <td>${slaInput("number", i, "update_days", r.update_days, 'min="0" max="365" step="1"')}</td>
        <td data-preview>${slaTargetPreview(r.factor)}</td></tr>`).join("")
    );
  } else if (slaTab === "categories") {
    wrap.innerHTML = table(
      ["Business category", "Factor"],
      slaCfg.categories.map((r, i) => `<tr>${nameCell(r)}
        <td>${slaInput("number", i, "factor", r.factor, 'min="0.1" max="10" step="0.05"')}</td></tr>`).join("")
    );
  } else if (slaTab === "statuses") {
    wrap.innerHTML = table(
      ["Status", "SLA state"],
      slaCfg.statuses.map((r, i) => `<tr>${nameCell(r)}<td><select data-row="${i}" data-field="state">${
        ["Active", "Paused", "Done"].map((s) => `<option ${s === r.state ? "selected" : ""}>${s}</option>`).join("")
      }</select></td></tr>`).join("")
    );
  } else {
    const weekend = new Set(slaCfg.settings.weekend_days);
    const s = slaCfg.settings;
    const mode = s.priority_factor_mode || "multiplier";
    wrap.innerHTML = `<div class="sla-weekend"><strong>Weekend days</strong>${WEEKDAY_NAMES.map((n, d) =>
      `<label><input type="checkbox" data-weekday="${d}" ${weekend.has(d) ? "checked" : ""} /> ${n}</label>`).join("")}</div>
      <div class="sla-engine">
        <h4>Stage SLA (effort-driven)</h4>
        <label>At Risk above <input type="number" data-setting="at_risk_threshold_pct" value="${escapeHtml(s.at_risk_threshold_pct)}" min="1" max="1000" step="1" /> % of the stage target</label>
        <label>Breached above <input type="number" data-setting="breach_threshold_pct" value="${escapeHtml(s.breach_threshold_pct)}" min="1" max="1000" step="1" /> % of the stage target</label>
        <label>Priority factor
          <select data-setting="priority_factor_mode">
            <option value="multiplier" ${mode === "multiplier" ? "selected" : ""}>Multiply planned effort by the factor (Critical 0.4)</option>
            <option value="divisor" ${mode === "divisor" ? "selected" : ""}>Divide planned effort by the factor (Critical 1.5)</option>
          </select></label>
        <label class="sla-check"><input type="checkbox" data-setting="enforce_stage_order" ${s.enforce_stage_order ? "checked" : ""} /> A stage can only start once every earlier stage is completed or cancelled</label>
        <label class="sla-check"><input type="checkbox" data-setting="auto_start_next_stage" ${s.auto_start_next_stage ? "checked" : ""} /> Start the next stage automatically when a stage is completed</label>
      </div>`;
  }
}

function renderSlaTabs() {
  document.getElementById("slaTabs").innerHTML = Object.entries(SLA_TABS)
    .map(([key, t]) => `<button class="lookup-tab${key === slaTab ? " active" : ""}" data-tab="${key}">${escapeHtml(t.label)}</button>`)
    .join("");
  document.getElementById("slaTabHint").textContent = SLA_TABS[slaTab].hint;
  renderSlaSettingsTable();
}

function showSlaErrors(messages) {
  const el = document.getElementById("slaErrors");
  el.innerHTML = messages.map((m) => `<div>${escapeHtml(m)}</div>`).join("");
  el.classList.toggle("hidden", !messages.length);
}

async function openSlaSettings() {
  try {
    slaCfg = await api("/api/sla/config");
  } catch (err) {
    alert("Could not load SLA settings: " + err.message);
    return;
  }
  slaTab = "stages";
  showSlaErrors([]);
  renderSlaTabs();
  document.getElementById("slaSettingsOverlay").classList.remove("hidden");
  document.getElementById("slaSettingsModal").classList.remove("hidden");
  lockBodyScroll();
}

function closeSlaSettings() {
  document.getElementById("slaSettingsOverlay").classList.add("hidden");
  document.getElementById("slaSettingsModal").classList.add("hidden");
  unlockBodyScroll();
}

async function applySlaConfigResult(cfg) {
  slaCfg = cfg;
  renderSlaTabs();
  await loadData();
}

async function saveSlaSettings() {
  showSlaErrors([]);
  try {
    await applySlaConfigResult(await api("/api/sla/config", { method: "PUT", body: JSON.stringify(slaCfg) }));
    closeSlaSettings();
  } catch (err) {
    showSlaErrors(err.errors || [err.message]);
  }
}

async function resetSlaSettings() {
  if (!confirm("Reset all SLA assumptions to the built-in defaults?")) return;
  try {
    await applySlaConfigResult(await api("/api/sla/config/reset", { method: "POST", body: "{}" }));
  } catch (err) {
    showSlaErrors([err.message]);
  }
}

function wireSlaSettings() {
  document.getElementById("slaSettingsBtn").addEventListener("click", openSlaSettings);
  document.getElementById("closeSlaSettingsBtn").addEventListener("click", closeSlaSettings);
  document.getElementById("slaSettingsOverlay").addEventListener("click", closeSlaSettings);
  document.getElementById("slaSaveBtn").addEventListener("click", saveSlaSettings);
  document.getElementById("slaResetBtn").addEventListener("click", resetSlaSettings);
  document.getElementById("slaTabs").addEventListener("click", (e) => {
    const btn = e.target.closest(".lookup-tab");
    if (!btn) return;
    slaTab = btn.dataset.tab;
    renderSlaTabs();
  });
  document.getElementById("slaTableWrap").addEventListener("input", (e) => {
    const el = e.target;
    if (el.dataset.weekday !== undefined) {
      const days = new Set(slaCfg.settings.weekend_days);
      if (el.checked) days.add(Number(el.dataset.weekday));
      else days.delete(Number(el.dataset.weekday));
      slaCfg.settings.weekend_days = [...days].sort();
      return;
    }
    if (el.dataset.setting !== undefined) {
      const key = el.dataset.setting;
      if (el.type === "checkbox") slaCfg.settings[key] = el.checked;
      else if (el.type === "number") slaCfg.settings[key] = el.value === "" ? "" : Number(el.value);
      else slaCfg.settings[key] = el.value;
      return;
    }
    if (el.dataset.row === undefined) return;
    const row = slaCfg[slaTab][Number(el.dataset.row)];
    const field = el.dataset.field;
    if (el.type === "checkbox") row[field] = el.checked ? 1 : 0;
    else if (el.type === "number") row[field] = el.value === "" ? "" : Number(el.value);
    else row[field] = el.value;
    if (slaTab === "priorities" && field === "factor") {
      const cell = el.closest("tr").querySelector("[data-preview]");
      if (cell) cell.textContent = slaTargetPreview(row.factor);
    }
  });
}
