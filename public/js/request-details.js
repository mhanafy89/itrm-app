// ---- View panel (read-only) ----

function formatCommentDate(dtStr) {
  if (!dtStr) return "";
  const d = new Date(dtStr.includes("T") ? dtStr : dtStr.replace(" ", "T") + "Z");
  return isNaN(d.getTime()) ? dtStr : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function renderCommentThread(comments, listEl) {
  if (!comments.length) {
    listEl.innerHTML = `<div class="comment-empty">No comments yet.</div>`;
    return;
  }
  listEl.innerHTML = comments
    .map(
      (c) => `<div class="comment-item" data-comment-id="${c.id}">
        <div class="comment-meta">
          <span class="comment-date">${escapeHtml(formatCommentDate(c.created_at))}</span>
          ${c.created_by ? `<span class="comment-author">&bull; ${escapeHtml(c.created_by)}</span>` : ""}
          <button hidden type="button" class="btn btn-ghost comment-delete-btn write-only" data-comment-id="${c.id}" title="Delete comment">&times;</button>
        </div>
        <p class="comment-body">${escapeHtml(c.body)}</p>
      </div>`
    )
    .join("");
  listEl.scrollTop = listEl.scrollHeight;
}

async function loadAndRenderComments(recordId, listElId) {
  const base = activeApiBase();
  try {
    const comments = await api(`${base}/${recordId}/comments`);
    const el = document.getElementById(listElId);
    if (el) {
      renderCommentThread(comments, el);
      el.onclick = async (e) => {
        const btn = e.target.closest(".comment-delete-btn");
        if (!btn) return;
        if (!confirm("Delete this comment?")) return;
        await api(`${base}/${recordId}/comments/${btn.dataset.commentId}`, { method: "DELETE" });
        await loadAndRenderComments(recordId, listElId);
        loadData();
      };
    }
  } catch {
    const el = document.getElementById(listElId);
    if (el) el.innerHTML = `<div class="comment-error">Could not load comments.</div>`;
  }
}

async function handleAddComment(recordId, panel) {
  const textareaId = panel === "view" ? "viewNewCommentText" : "newCommentText";
  const listId = panel === "view" ? "viewCommentList" : "formCommentList";
  const textarea = document.getElementById(textareaId);
  const body = textarea.value.trim();
  if (!body) return;
  try {
    await api(`${activeApiBase()}/${recordId}/comments`, {
      method: "POST",
      body: JSON.stringify({ body }),
    });
    textarea.value = "";
    await loadAndRenderComments(recordId, listId);
    loadData();
  } catch (err) {
    alert(err.message);
  }
}

// Fills the drawer for `request`; also used to re-render it in place after a stage SLA change.
function populateViewPanel(request) {
  const isIncidents = state.screen === "incidents";
  const refNo = isIncidents ? request.incident_id : request.br_no;
  const label = isIncidents ? "Incident" : "Request";
  document.getElementById("viewPanelTitle").textContent = `${label}${refNo ? " \u2013 " + refNo : ""}`;
  document.getElementById("viewPanelBody").innerHTML = renderViewBody(request);
  wireViewCopyButtons();
  updateViewFollowButton(entityType(), request.id);
  loadAndRenderComments(request.id, "viewCommentList");
  loadAndRenderHistory(request.id, "viewHistoryList");
  if (!isIncidents) loadStageSla(request.id);
  document.getElementById("viewAddCommentBtn").onclick = () => handleAddComment(request.id, "view");
  document.getElementById("viewNewCommentText").onkeydown = (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) handleAddComment(request.id, "view");
  };
}

function openViewPanel(request) {
  state.viewingId = request.id;
  populateViewPanel(request);
  document.getElementById("viewOverlay").classList.remove("hidden");
  document.getElementById("viewPanel").classList.remove("hidden");
  lockBodyScroll();
}

function closeViewPanel() {
  document.getElementById("viewOverlay").classList.add("hidden");
  document.getElementById("viewPanel").classList.add("hidden");
  state.viewingId = null;
  unlockBodyScroll();
  document.querySelectorAll("#requestsBody tr.row-highlighted").forEach((tr) => tr.classList.remove("row-highlighted"));
}

const HISTORY_CHANGE_LABELS = { create: "Created", update: "Updated", "bulk-update": "Bulk Updated", delete: "Deleted" };

// Fields that change on every save regardless of user intent -- not useful in a diff.
const HISTORY_DIFF_EXCLUDE = new Set(["created_at", "updated_at", "last_comment"]);

function formatHistoryValue(col, value) {
  if (value === null || value === undefined || value === "") return "\u2014";
  if (col.bool) return value ? "Yes" : "No";
  if (col.datetime) return formatCommentDate(value);
  const raw = String(value);
  return col.maxLen && raw.length > col.maxLen ? raw.slice(0, col.maxLen) + "\u2026" : raw;
}

function diffSnapshots(prev, curr, columns) {
  const changes = [];
  for (const col of columns) {
    if (HISTORY_DIFF_EXCLUDE.has(col.key)) continue;
    const before = prev ? prev[col.key] : undefined;
    const after = curr[col.key];
    const beforeNorm = before === undefined || before === null ? "" : String(before);
    const afterNorm = after === undefined || after === null ? "" : String(after);
    if (beforeNorm === afterNorm) continue;
    changes.push({ label: col.label, before: formatHistoryValue(col, before), after: formatHistoryValue(col, after) });
  }
  return changes;
}

function renderHistoryList(entries, listEl) {
  if (!entries.length) {
    listEl.innerHTML = `<div class="comment-empty">No history yet.</div>`;
    return;
  }
  const columns = activeColumns();
  listEl.innerHTML = entries
    .map((h, i) => {
      let snapshot = null;
      try { snapshot = JSON.parse(h.snapshot_json); } catch {}
      const older = entries[i + 1];
      let prevSnapshot = null;
      if (older) {
        try { prevSnapshot = JSON.parse(older.snapshot_json); } catch {}
      }
      // No older entry (first recorded state) or a delete -- nothing meaningful to diff.
      const changes = snapshot && older && h.change_type !== "delete" ? diffSnapshots(prevSnapshot, snapshot, columns) : [];
      const changesHtml = changes.length
        ? `<ul class="history-changes">${changes
            .map((c) => `<li><strong>${escapeHtml(c.label)}:</strong> ${escapeHtml(c.before)} &rarr; ${escapeHtml(c.after)}</li>`)
            .join("")}</ul>`
        : (h.change_type === "update" || h.change_type === "bulk-update")
          ? `<div class="history-nochange">No tracked field changes.</div>`
          : "";
      return `<div class="history-item">
      <div class="history-item-header">
        <span class="history-badge history-badge-${h.change_type}">${HISTORY_CHANGE_LABELS[h.change_type] || h.change_type}</span>
        <span class="comment-date">${escapeHtml(formatCommentDate(h.changed_at))}</span>
        ${h.changed_by ? `<span class="comment-author">&bull; ${escapeHtml(h.changed_by)}</span>` : `<span class="comment-author">&bull; unknown user</span>`}
      </div>
      ${changesHtml}
    </div>`;
    })
    .join("");
}

async function loadAndRenderHistory(recordId, listElId) {
  const el = document.getElementById(listElId);
  try {
    const entries = await api(`${activeApiBase()}/${recordId}/history`);
    if (el) renderHistoryList(entries, el);
  } catch {
    if (el) el.innerHTML = `<div class="comment-error">Could not load history.</div>`;
  }
}

function copyFieldButton(value) {
  if (!value) return "";
  return `<button type="button" class="copy-field-btn" data-copy-value="${escapeHtml(value)}" title="Copy" aria-label="Copy">\u2398</button>`;
}

function renderSlaSection(r) {
  if (!r.sla_flag) return "";
  const val = (v) => escapeHtml(v ?? "\u2014");
  const done = r.sla_state === "Done";
  const gap = r.sla_gap_days == null ? "\u2014" : r.sla_gap_days > 0 ? `${r.sla_gap_days} days after planned` : `${Math.abs(r.sla_gap_days)} days before planned`;
  const steps = (r.sla_breakdown || []).map((s) => `${escapeHtml(s.stage)} ${s.days}d`).join(" + ");
  return `
    <section class="view-section">
      <h3>SLA</h3>
      <dl class="view-grid">
        <div><dt>SLA Status</dt><dd>${renderSlaBadge(r.sla_flag)}</dd></div>
        <div><dt>SLA State</dt><dd>${val(r.sla_state)}</dd></div>
        <div><dt>Remaining (working days)</dt><dd>${done ? "\u2014" : val(r.sla_remaining_days)}</dd></div>
        <div><dt>Remaining Effort (man-days)</dt><dd>${done ? "\u2014" : val(r.sla_effort_days)}</dd></div>
        <div><dt>SLA Target Date</dt><dd>${val(r.sla_target_date)}</dd></div>
        <div><dt>Target vs Planned Go-Live</dt><dd>${escapeHtml(done ? "\u2014" : gap)}</dd></div>
        ${steps ? `<div class="full"><dt>Time by Stage (working days)</dt><dd>${steps}</dd></div>` : ""}
      </dl>
    </section>`;
}

function renderViewBody(r) {
  const isIncidents = state.screen === "incidents";
  const bool = (v) => v
    ? `<span class="view-badge view-badge-yes">Yes</span>`
    : `<span class="view-badge view-badge-no">No</span>`;
  const val = (v) => escapeHtml(v || "\u2014");
  const refLabel = isIncidents ? "Incident ID" : "BR No";
  const refVal = isIncidents ? r.incident_id : r.br_no;
  return `
    <section class="view-section">
      <h3>Basic Info</h3>
      <dl class="view-grid">
        <div><dt>${refLabel}</dt><dd class="view-copyable">${val(refVal)}${copyFieldButton(refVal)}</dd></div>
        <div><dt>CR</dt><dd class="view-copyable">${val(r.cr)}${copyFieldButton(r.cr)}</dd></div>
        ${!isIncidents ? `<div><dt>Submission Date</dt><dd>${val(r.submission_date)}</dd></div>` : ""}
        <div class="full"><dt>Title</dt><dd>${val(r.title)}</dd></div>
        <div><dt>Business Unit</dt><dd>${val(r.business_unit)}</dd></div>
        ${!isIncidents ? `<div><dt>Business Category</dt><dd>${val(r.business_category)}</dd></div>` : ""}
        <div><dt>Requester</dt><dd>${val(r.requester)}</dd></div>
        ${r.description ? `<div class="full"><dt>Description</dt><dd>${val(r.description)}</dd></div>` : ""}
      </dl>
    </section>
    <section class="view-section">
      <h3>Classification</h3>
      <dl class="view-grid">
        <div><dt>Priority</dt><dd>${val(r.priority)}</dd></div>
        <div><dt>Stage</dt><dd>${val(r.stage)}</dd></div>
        <div><dt>Status</dt><dd>${val(r.status)}</dd></div>
        <div class="full"><dt>System</dt><dd>${val(r.system)}</dd></div>
      </dl>
    </section>
    <section class="view-section">
      <h3>Flags &amp; Ownership</h3>
      <dl class="view-grid">
        <div><dt>Newgen Related</dt><dd>${bool(r.newgen_related)}</dd></div>
        <div><dt>Estimated</dt><dd>${bool(r.estimated)}</dd></div>
        ${!isIncidents ? `
        <div><dt>BA Required</dt><dd>${bool(r.ba_required)}</dd></div>
        <div><dt>BRD Assigned</dt><dd>${bool(r.brd_assigned)}</dd></div>
        ` : ""}
        <div><dt>Tech Owner</dt><dd>${val(r.tech_owner)}</dd></div>
        ${!isIncidents ? `<div><dt>BA Owner</dt><dd>${val(r.ba_owner)}</dd></div>` : ""}
        <div><dt>RM</dt><dd>${val(r.rm)}</dd></div>
        ${!isIncidents ? `
        <div><dt>Regulatory</dt><dd>${bool(r.regulatory)}</dd></div>
        ${r.regulatory ? `<div><dt>Regulator</dt><dd>${val(r.regulator)}</dd></div><div><dt>Regulatory Deadline</dt><dd>${val(r.regulatory_deadline)}</dd></div>` : ""}
        ` : ""}
      </dl>
    </section>
    <section class="view-section">
      <h3>Pipeline Dates</h3>
      <dl class="view-grid">
        ${!isIncidents ? `<div><dt>Analysis Planned Start</dt><dd>${val(r.analysis_planned_start_date)}</dd></div><div><dt>Analysis Planned End</dt><dd>${val(r.analysis_planned_end_date)}</dd></div>` : ""}
        <div><dt>Dev Planned Start</dt><dd>${val(r.dev_planned_start_date)}</dd></div>
        <div><dt>Dev Planned End</dt><dd>${val(r.dev_planned_end_date)}</dd></div>
        <div><dt>QA Planned Start</dt><dd>${val(r.qa_planned_start_date)}</dd></div>
        <div><dt>QA Planned End</dt><dd>${val(r.qa_planned_end_date)}</dd></div>
        <div><dt>UAT Planned Start</dt><dd>${val(r.uat_planned_start_date)}</dd></div>
        <div><dt>UAT Planned End</dt><dd>${val(r.uat_planned_date)}</dd></div>
        <div><dt>CAB Date</dt><dd>${val(r.cab_date)}</dd></div>
        <div><dt>Deployment Planned End</dt><dd>${val(r.deployment_planned_end_date)}</dd></div>
        <div><dt>Closed Date</dt><dd>${val(r.closed_date)}</dd></div>
      </dl>
    </section>
    ${!isIncidents ? stageSlaSectionHtml() : ""}
    ${renderSlaSection(r)}
    <section class="view-section">
      <h3>Record Info</h3>
      <dl class="view-grid">
        <div><dt>Created Date</dt><dd>${escapeHtml(formatCommentDate(r.created_at))}</dd></div>
        <div><dt>Created By</dt><dd>${val(r.created_by)}</dd></div>
        <div><dt>Last Updated</dt><dd>${escapeHtml(formatCommentDate(r.updated_at))}</dd></div>
        <div><dt>Updated By</dt><dd>${val(r.updated_by)}</dd></div>
      </dl>
    </section>
    <section class="view-section">
      <h3>Audit Trail</h3>
      <div class="history-list" id="viewHistoryList"><div class="comment-loading">Loading…</div></div>
    </section>
    <section class="view-section view-section-comments">
      <h3>Comments</h3>
      <div class="comment-list" id="viewCommentList"><div class="comment-loading">Loading…</div></div>
      <div class="comment-add">
        <textarea id="viewNewCommentText" placeholder="Write a comment… (Ctrl+Enter to post)" rows="2" maxlength="2000"></textarea>
        <button type="button" id="viewAddCommentBtn" class="btn btn-primary">Post</button>
      </div>
    </section>`;
}
