const FIELD_DEPENDENCIES = {
  estimated:   ["dev_planned_start_date", "dev_planned_end_date", "qa_planned_start_date", "qa_planned_end_date", "uat_planned_start_date", "uat_planned_date", "cab_date", "deployment_planned_end_date"],
  ba_required: ["analysis_planned_start_date", "analysis_planned_end_date"],
  brd_signed:  ["brd_signed_date"],
  regulatory:  ["regulator_id", "regulatory_deadline"],
};

function syncFormFieldStates(clearOnDisable) {
  const isIncidents = entityType() === "incidents";
  const deps = isIncidents
    ? { estimated: FIELD_DEPENDENCIES.estimated }
    : FIELD_DEPENDENCIES;
  for (const [flag, fieldIds] of Object.entries(deps)) {
    const enabled = document.getElementById(flag).checked;
    for (const id of fieldIds) {
      const el = document.getElementById(id);
      if (!el) continue;
      el.disabled = !enabled;
      el.closest("label").classList.toggle("field-disabled", !enabled);
      if (!enabled && clearOnDisable) el.value = "";
    }
  }
  if (!isIncidents) {
    const regulatorBtn = document.querySelector('[data-lookup="regulators"]');
    if (regulatorBtn) regulatorBtn.disabled = !document.getElementById("regulatory").checked;
  }
}

function syncAutomaticBaFlags() {
  if (entityType() === "incidents") return;
  const stageId = document.getElementById("stage_id").value;
  const stage = (state.lookups?.stages || []).find((item) => String(item.id) === String(stageId));
  if (String(stage?.name || "").trim().toLowerCase() === "ba") {
    document.getElementById("ba_required").checked = true;
  }
  if (document.getElementById("ba_owner_id").value) {
    document.getElementById("brd_assigned").checked = true;
  }
}

function openForm(request) {
  const isIncidents = entityType() === "incidents";
  document.getElementById("requestForm").reset();
  document.getElementById("dateErrors").innerHTML = "";
  document.getElementById("formErrors").classList.add("hidden");
  state.editingId = request ? request.id : null;

  // Show/hide BR-only fields
  document.querySelectorAll("[data-br-only]").forEach((el) => el.classList.toggle("hidden", isIncidents));
  document.getElementById("refNoLabel").textContent = isIncidents ? "Incident ID" : "BR No";

  const refLabel = isIncidents ? "Incident" : "Request";
  const refNo = request ? (isIncidents ? request.incident_id : request.br_no) : null;
  document.getElementById("formTitle").textContent = request
    ? `Edit ${refLabel}${refNo ? " - " + refNo : ""}`
    : `New ${refLabel}`;
  document.getElementById("deleteBtn").classList.toggle("hidden", !request);
  const formFollowBtn = document.getElementById("formFollowBtn");
  formFollowBtn.classList.toggle("hidden", !request);
  if (request) updateFormFollowButton(isIncidents ? "incidents" : "requests", request.id);

  const fields = [
    "id", "br_no", "cr", "submission_date", "business_unit_id", "business_category_id", "requester_id", "title", "description", "ba_owner_id",
    "priority_id", "priority_rank", "stage_id", "status_id", "regulator_id",
    "regulatory_deadline", "brd_signed_date", "rm_id", "closed_date",
    ...PIPELINE_FIELDS.map((f) => f.key),
  ];
  for (const key of fields) {
    const el = document.getElementById(key);
    if (el) el.value = request ? (request[key] ?? "") : "";
  }
  // For incidents, map incident_id into the br_no input
  if (isIncidents && request) {
    document.getElementById("br_no").value = request.incident_id ?? "";
  }
  for (const { id } of FORM_COMBOS) {
    setFormComboValue(id, request ? (request[id] ?? "") : "");
  }
  setFormMultiSelectValues("tech_owner_ids", request && request.tech_owner_ids ? String(request.tech_owner_ids).split(",") : []);
  setFormMultiSelectValues("system_ids", request && request.system_ids ? String(request.system_ids).split(",") : []);
  const boolFields = isIncidents
    ? ["newgen_related", "estimated"]
    : ["newgen_related", "estimated", "ba_required", "brd_assigned", "brd_signed", "regulatory"];
  for (const key of boolFields) {
    document.getElementById(key).checked = request ? !!request[key] : false;
  }
  syncAutomaticBaFlags();

  const commentSection = document.getElementById("formCommentSection");
  if (request) {
    commentSection.classList.remove("hidden");
    document.getElementById("newCommentText").value = "";
    document.getElementById("formCommentList").innerHTML = `<div class="comment-loading">Loading…</div>`;
    loadAndRenderComments(request.id, "formCommentList");
  } else {
    commentSection.classList.add("hidden");
  }

  syncFormFieldStates(false);
  document.getElementById("overlay").classList.remove("hidden");
  document.getElementById("formPanel").classList.remove("hidden");
  lockBodyScroll();
}

function closeForm() {
  document.getElementById("overlay").classList.add("hidden");
  document.getElementById("formPanel").classList.add("hidden");
  state.editingId = null;
  state.contextType = null;
  unlockBodyScroll();
}

// ---- client-side mirror of the server's two-sided pipeline date validation ----
function validatePipelineDatesClientSide() {
  const pf = entityType() === "incidents" ? INCIDENT_PIPELINE_FIELDS : PIPELINE_FIELDS;
  const values = {};
  for (const { key } of pf) {
    values[key] = document.getElementById(key).value || null;
  }

  const errors = [];
  for (let i = 0; i < pf.length; i++) {
    const { key, label } = pf[i];
    const value = values[key];
    if (!value) continue;

    if (i > 0) {
      const prev = pf[i - 1];
      if (values[prev.key] && value < values[prev.key]) {
        errors.push(`${label} must be on or after ${prev.label}.`);
      }
    }
    if (i < pf.length - 1) {
      const next = pf[i + 1];
      if (values[next.key] && value > values[next.key]) {
        errors.push(`${label} must be on or before ${next.label}.`);
      }
    }
  }

  document.getElementById("dateErrors").innerHTML = errors.map((e) => `<div class="field-error">${escapeHtml(e)}</div>`).join("");
  return errors;
}

async function handleAddLookup(type) {
  const name = prompt(`New value for ${type.replace("-", " ")}:`);
  if (!name || !name.trim()) return;
  try {
    await api(`/api/lookups/${type}`, { method: "POST", body: JSON.stringify({ name: name.trim() }) });
    await loadLookups();
  } catch (err) {
    alert(err.message);
  }
}

function collectFormData() {
  const data = {};
  if (entityType() === "incidents") {
    const fields = [
      "cr", "business_unit_id", "requester_id", "title", "description",
      "priority_id", "stage_id", "status_id", "rm_id", "closed_date",
      ...INCIDENT_PIPELINE_FIELDS.map((f) => f.key),
    ];
    for (const key of fields) data[key] = document.getElementById(key).value || null;
    data.incident_id = document.getElementById("br_no").value || null;
    for (const key of ["newgen_related", "estimated"]) {
      data[key] = document.getElementById(key).checked;
    }
  } else {
    const fields = [
      "br_no", "cr", "submission_date", "business_unit_id", "business_category_id", "requester_id", "title", "description",
      "priority_id", "priority_rank", "stage_id", "status_id", "ba_owner_id", "regulator_id",
      "regulatory_deadline", "brd_signed_date", "rm_id", "closed_date",
      ...PIPELINE_FIELDS.map((f) => f.key),
    ];
    for (const key of fields) data[key] = document.getElementById(key).value || null;
    for (const key of ["newgen_related", "estimated", "ba_required", "brd_assigned", "brd_signed", "regulatory"]) {
      data[key] = document.getElementById(key).checked;
    }
  }
  data.tech_owner_ids = getMultiSelectValues("tech_owner_ids");
  data.system_ids = getMultiSelectValues("system_ids");
  return data;
}

async function handleSubmit(e) {
  e.preventDefault();
  if (validatePipelineDatesClientSide().length) return;

  const data = collectFormData();
  const formErrorsEl = document.getElementById("formErrors");
  formErrorsEl.classList.add("hidden");

  try {
    if (state.editingId) {
      await api(`${activeApiBase()}/${state.editingId}`, { method: "PUT", body: JSON.stringify(data) });
    } else {
      await api(activeApiBase(), { method: "POST", body: JSON.stringify(data) });
    }
    closeForm();
    await loadData();
  } catch (err) {
    formErrorsEl.textContent = err.errors ? err.errors.join(" ") : err.message;
    formErrorsEl.classList.remove("hidden");
  }
}

async function handleDelete() {
  if (!state.editingId) return;
  const label = entityType() === "incidents" ? "incident" : "business request";
  if (!confirm(`Delete this ${label}? This cannot be undone.`)) return;
  await api(`${activeApiBase()}/${state.editingId}`, { method: "DELETE" });
  closeForm();
  await loadData();
}
