// ---- Calendar screen: places each request / incident on the planned end date ----
// ---- of its current stage (or of every stage), with month and week views.   ----
// Relies on globals from runtime.js / follow-up.js: state, api, escapeHtml, enrichAging,
// isClosedRecord, openViewPanel, lockBodyScroll / unlockBodyScroll.

const CAL_STAGES = [
  { key: "ba", label: "BA", short: "BA", aliases: ["ba", "analysis", "business analysis"], fields: ["analysis_planned_end_date"] },
  { key: "dev", label: "Development", short: "DEV", aliases: ["development", "dev"], fields: ["dev_planned_end_date"] },
  { key: "qa", label: "QA", short: "QA", aliases: ["qa", "testing"], fields: ["qa_planned_end_date"] },
  { key: "uat", label: "UAT", short: "UAT", aliases: ["uat"], fields: ["uat_planned_date"] },
  { key: "cab", label: "CAB", short: "CAB", aliases: ["cab"], fields: ["cab_date"] },
  // Deployment uses its planned end date, falling back to the closed date.
  { key: "deployment", label: "Deployment", short: "DEP", aliases: ["deployment", "deploy", "closed"], fields: ["deployment_planned_end_date", "closed_date"] },
];

const CAL_FIELD_LABELS = {
  analysis_planned_end_date: "Analysis end date",
  dev_planned_end_date: "Development end date",
  qa_planned_end_date: "QA end date",
  uat_planned_date: "UAT end date",
  cab_date: "CAB date",
  deployment_planned_end_date: "Deployment end date",
  closed_date: "Closed date",
};

const CAL_MONTH_MAX_CHIPS = 3;
const CAL_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const calState = {
  view: "month", // "month" | "week"
  anchor: calToday(), // any ISO date inside the visible period
  activeStages: new Set(CAL_STAGES.map((s) => s.key)),
  eventsByDate: new Map(),
  loadError: null,
};

// ---- Date helpers (UTC arithmetic on ISO strings, so DST never shifts a day) ----

function calPad(n) {
  return String(n).padStart(2, "0");
}
function calToday() {
  const n = new Date();
  return `${n.getFullYear()}-${calPad(n.getMonth() + 1)}-${calPad(n.getDate())}`;
}
function calToUtc(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}
function calToIso(date) {
  return date.toISOString().slice(0, 10);
}
function calAddDays(iso, n) {
  const d = calToUtc(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return calToIso(d);
}
function calAddMonths(iso, n) {
  const d = calToUtc(iso);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  const daysInTarget = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, daysInTarget));
  return calToIso(d);
}
function calWeekStart(iso) {
  return calAddDays(iso, -calToUtc(iso).getUTCDay()); // weeks start on Sunday
}
function calFormat(iso, options) {
  return new Intl.DateTimeFormat(undefined, { ...options, timeZone: "UTC" }).format(calToUtc(iso));
}

// Visible range: whole weeks covering the month, or the single week.
function calRange() {
  if (calState.view === "week") {
    const start = calWeekStart(calState.anchor);
    return { start, days: 7 };
  }
  const first = `${calState.anchor.slice(0, 7)}-01`;
  const start = calWeekStart(first);
  const daysInMonth = new Date(Date.UTC(+first.slice(0, 4), +first.slice(5, 7), 0)).getUTCDate();
  const weeks = Math.ceil((calToUtc(first).getUTCDay() + daysInMonth) / 7);
  return { start, days: weeks * 7 };
}

// ---- Data ----

async function loadCalendarData() {
  try {
    const [requests, incidents] = await Promise.all([api("/api/business-requests"), api("/api/incidents")]);
    state.requests = enrichAging(requests);
    state.incidents = enrichAging(incidents);
    calState.loadError = null;
  } catch (err) {
    calState.loadError = err.message;
  }
  populateCalendarBusinessUnits();
  renderCalendar();
}

function populateCalendarBusinessUnits() {
  const select = document.getElementById("calBusinessUnit");
  const current = select.value;
  const units = (state.lookups && state.lookups["business-units"]) || [];
  select.innerHTML = `<option value="">All Business Units</option>` +
    units.map((u) => `<option value="${u.id}">${escapeHtml(u.name)}</option>`).join("");
  select.value = units.some((u) => String(u.id) === current) ? current : "";
}

function calStageFor(record) {
  const name = String(record.stage || "").trim().toLowerCase();
  return CAL_STAGES.find((s) => s.aliases.includes(name)) || null;
}

function calDateFor(stage, record) {
  for (const field of stage.fields) {
    const value = String(record[field] || "");
    if (CAL_DATE_RE.test(value)) return { date: value, field };
  }
  return null;
}

// Builds the date -> events map for the current filters. `missingDate` counts records whose
// current stage is mapped but has no end date yet (they cannot be placed on the calendar).
function buildCalendarEvents() {
  const search = document.getElementById("calSearch").value.trim().toLowerCase();
  const businessUnit = document.getElementById("calBusinessUnit").value;
  const showAll = document.getElementById("calShowAllStages").checked;
  const showClosed = document.getElementById("calShowClosed").checked;
  const sources = [];
  if (document.getElementById("calShowRequests").checked) {
    sources.push({ type: "requests", rows: state.requests, idField: "br_no", tag: "BR" });
  }
  if (document.getElementById("calShowIncidents").checked) {
    sources.push({ type: "incidents", rows: state.incidents, idField: "incident_id", tag: "INC" });
  }

  const byDate = new Map();
  let missingDate = 0;
  for (const { type, rows, idField, tag } of sources) {
    for (const record of rows) {
      if (businessUnit && String(record.business_unit_id) !== businessUnit) continue;
      const done = isClosedRecord(record);
      if (done && !showClosed) continue;
      if (search && ![record[idField], record.cr, record.title].some((v) => String(v || "").toLowerCase().includes(search))) continue;

      const current = calStageFor(record);
      const stages = showAll ? CAL_STAGES : current ? [current] : [];
      for (const stage of stages) {
        if (!calState.activeStages.has(stage.key)) continue;
        const hit = calDateFor(stage, record);
        if (!hit) {
          if (!showAll) missingDate++;
          continue;
        }
        if (!byDate.has(hit.date)) byDate.set(hit.date, []);
        byDate.get(hit.date).push({
          type, tag, record, stage, done,
          date: hit.date,
          dateLabel: CAL_FIELD_LABELS[hit.field],
          ref: record[idField] || `#${record.id}`,
          cr: record.cr || "",
          isCurrent: stage === current,
          secondary: showAll && stage !== current,
        });
      }
    }
  }
  const stageOrder = new Map(CAL_STAGES.map((s, i) => [s.key, i]));
  for (const list of byDate.values()) {
    list.sort((a, b) => stageOrder.get(a.stage.key) - stageOrder.get(b.stage.key)
      || String(a.ref).localeCompare(String(b.ref), undefined, { numeric: true }));
  }
  return { byDate, missingDate };
}

// ---- Rendering ----

function calEventTitle(ev) {
  const parts = [`${ev.tag} ${ev.ref}`];
  if (ev.cr) parts.push(`CR ${ev.cr}`);
  if (ev.record.title) parts.push(ev.record.title);
  parts.push(`${ev.stage.label}: ${ev.dateLabel} ${ev.date}`);
  if (ev.record.status) parts.push(`Status: ${ev.record.status}`);
  return parts.join("\n");
}

function renderCalendarChip(ev) {
  const classes = ["cal-event", `cal-stage-${ev.stage.key}`];
  if (ev.done) classes.push("cal-event-done");
  if (ev.secondary) classes.push("cal-event-secondary");
  if (ev.type === "incidents") classes.push("cal-event-incident");
  return `<button type="button" class="${classes.join(" ")}" data-cal-type="${ev.type}" data-cal-id="${ev.record.id}" title="${escapeHtml(calEventTitle(ev))}">
    <span class="cal-event-stage">${ev.stage.short}</span>${ev.type === "incidents" ? `<span class="cal-event-type">INC</span>` : ""}<span class="cal-event-ref">${escapeHtml(ev.ref)}</span>${ev.cr ? `<span class="cal-event-cr">${escapeHtml(ev.cr)}</span>` : ""}
  </button>`;
}

function renderCalendarLegend() {
  document.getElementById("calLegend").innerHTML = CAL_STAGES.map((s) => {
    const on = calState.activeStages.has(s.key);
    return `<button type="button" class="cal-legend-item cal-stage-${s.key}${on ? " active" : ""}" data-cal-stage="${s.key}" aria-pressed="${on}">${escapeHtml(s.label)}</button>`;
  }).join("");
}

function renderCalendarTitle(start, days) {
  const title = document.getElementById("calTitle");
  if (calState.view === "month") {
    title.textContent = calFormat(calState.anchor, { month: "long", year: "numeric" });
  } else {
    const end = calAddDays(start, days - 1);
    title.textContent = `${calFormat(start, { month: "short", day: "numeric" })} \u2013 ${calFormat(end, { month: "short", day: "numeric", year: "numeric" })}`;
  }
  document.getElementById("calJump").value = calState.anchor.slice(0, 7);
  document.querySelectorAll("#calViewToggle [data-cal-view]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.calView === calState.view);
  });
}

function renderCalendar() {
  const grid = document.getElementById("calGrid");
  if (!grid) return;
  renderCalendarLegend();

  const { start, days } = calRange();
  renderCalendarTitle(start, days);
  const { byDate, missingDate } = buildCalendarEvents();
  calState.eventsByDate = byDate;

  const today = calToday();
  const month = calState.anchor.slice(0, 7);
  const isMonth = calState.view === "month";
  const maxChips = isMonth ? CAL_MONTH_MAX_CHIPS : Infinity;
  const weekdays = Array.from({ length: 7 }, (_, i) => calFormat(calAddDays(calWeekStart("2024-01-07"), i), { weekday: "short" }));

  let html = weekdays.map((w) => `<div class="cal-weekday">${escapeHtml(w)}</div>`).join("");
  let visibleCount = 0;
  for (let i = 0; i < days; i++) {
    const iso = calAddDays(start, i);
    const events = byDate.get(iso) || [];
    const shown = events.slice(0, maxChips);
    const hidden = events.length - shown.length;
    const inRange = !isMonth || iso.slice(0, 7) === month;
    if (inRange) visibleCount += events.length;
    const classes = ["cal-day"];
    if (iso === today) classes.push("cal-today");
    if (!inRange) classes.push("cal-outside");
    const label = calFormat(iso, { weekday: "long", year: "numeric", month: "long", day: "numeric" });
    const number = iso === today || !isMonth || iso.endsWith("-01")
      ? calFormat(iso, { day: "numeric", month: "short" })
      : String(Number(iso.slice(8)));
    html += `<div class="${classes.join(" ")}" aria-label="${escapeHtml(label)}${events.length ? `, ${events.length} item${events.length === 1 ? "" : "s"}` : ""}">
      <button type="button" class="cal-day-number" data-cal-day="${iso}"${events.length ? "" : " tabindex=\"-1\""}>${escapeHtml(number)}</button>
      <div class="cal-day-events">${shown.map(renderCalendarChip).join("")}${hidden > 0 ? `<button type="button" class="cal-more" data-cal-day="${iso}">+${hidden} more</button>` : ""}</div>
    </div>`;
  }
  grid.className = `calendar-grid calendar-grid-${calState.view}`;
  grid.innerHTML = html;

  const footer = document.getElementById("calFooter");
  if (calState.loadError) {
    footer.textContent = `Could not load calendar data: ${calState.loadError}`;
    return;
  }
  const period = calState.view === "month" ? "this month" : "this week";
  const parts = [`${visibleCount} item${visibleCount === 1 ? "" : "s"} ${period}`];
  if (missingDate) parts.push(`${missingDate} record${missingDate === 1 ? " has" : "s have"} no end date for ${missingDate === 1 ? "its" : "their"} stage and ${missingDate === 1 ? "is" : "are"} not shown`);
  footer.textContent = parts.join(" \u2022 ");
}

// ---- Day detail dialog (used by "+N more" and the day number) ----

function openCalendarDay(iso) {
  const events = calState.eventsByDate.get(iso) || [];
  if (!events.length) return;
  document.getElementById("calDayTitle").textContent = calFormat(iso, { weekday: "long", year: "numeric", month: "long", day: "numeric" });

  const groups = new Map();
  for (const ev of events) {
    if (!groups.has(ev.stage.key)) groups.set(ev.stage.key, []);
    groups.get(ev.stage.key).push(ev);
  }
  document.getElementById("calDayBody").innerHTML = [...groups.values()].map((list) => `
    <section class="calendar-day-group cal-stage-${list[0].stage.key}">
      <h4>${escapeHtml(list[0].stage.label)} <span>${escapeHtml(list[0].dateLabel)}</span></h4>
      ${list.map((ev) => `
        <button type="button" class="calendar-day-item${ev.done ? " cal-event-done" : ""}" data-cal-type="${ev.type}" data-cal-id="${ev.record.id}">
          <span class="calendar-day-ref">${ev.type === "incidents" ? `<span class="cal-event-type">INC</span>` : ""}${escapeHtml(ev.ref)}${ev.cr ? ` <span class="calendar-day-cr">CR ${escapeHtml(ev.cr)}</span>` : ""}</span>
          <span class="calendar-day-title">${escapeHtml(ev.record.title || "")}</span>
          <span class="calendar-day-meta">${escapeHtml([ev.record.status, ev.record.business_unit].filter(Boolean).join(" \u2022 "))}</span>
        </button>`).join("")}
    </section>`).join("");

  document.getElementById("calDayOverlay").classList.remove("hidden");
  document.getElementById("calDayPanel").classList.remove("hidden");
  lockBodyScroll();
  document.getElementById("calDayCloseBtn").focus();
}

function closeCalendarDay() {
  const panel = document.getElementById("calDayPanel");
  if (panel.classList.contains("hidden")) return;
  panel.classList.add("hidden");
  document.getElementById("calDayOverlay").classList.add("hidden");
  unlockBodyScroll();
}

function openCalendarRecord(type, id) {
  const record = (type === "incidents" ? state.incidents : state.requests).find((r) => String(r.id) === String(id));
  if (!record) return;
  closeCalendarDay();
  openViewPanel(record, type);
}

// ---- Navigation ----

function calStep(direction) {
  calState.anchor = calState.view === "month" ? calAddMonths(calState.anchor, direction) : calAddDays(calState.anchor, 7 * direction);
  renderCalendar();
}

function calIsTyping(target) {
  return target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "SELECT", "TEXTAREA"].includes(target.tagName));
}

function wireCalendarEvents() {
  const screen = document.getElementById("calendarScreen");
  document.getElementById("calPrevBtn").addEventListener("click", () => calStep(-1));
  document.getElementById("calNextBtn").addEventListener("click", () => calStep(1));
  document.getElementById("calTodayBtn").addEventListener("click", () => {
    calState.anchor = calToday();
    renderCalendar();
  });
  document.getElementById("calJump").addEventListener("change", (e) => {
    if (!/^\d{4}-\d{2}$/.test(e.target.value)) return;
    calState.anchor = `${e.target.value}-01`;
    renderCalendar();
  });
  document.getElementById("calViewToggle").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-cal-view]");
    if (!btn || btn.dataset.calView === calState.view) return;
    calState.view = btn.dataset.calView;
    renderCalendar();
  });
  document.getElementById("calRefreshBtn").addEventListener("click", loadCalendarData);

  for (const id of ["calBusinessUnit", "calShowRequests", "calShowIncidents", "calShowAllStages", "calShowClosed"]) {
    document.getElementById(id).addEventListener("change", renderCalendar);
  }
  document.getElementById("calSearch").addEventListener("input", renderCalendar);

  document.getElementById("calLegend").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-cal-stage]");
    if (!btn) return;
    const key = btn.dataset.calStage;
    if (calState.activeStages.has(key)) calState.activeStages.delete(key);
    else calState.activeStages.add(key);
    renderCalendar();
  });

  screen.addEventListener("click", (e) => {
    const chip = e.target.closest("[data-cal-type]");
    if (chip) {
      openCalendarRecord(chip.dataset.calType, chip.dataset.calId);
      return;
    }
    const day = e.target.closest("[data-cal-day]");
    if (day) openCalendarDay(day.dataset.calDay);
  });

  document.getElementById("calDayCloseBtn").addEventListener("click", closeCalendarDay);
  document.getElementById("calDayOverlay").addEventListener("click", closeCalendarDay);

  document.addEventListener("keydown", (e) => {
    if (state.screen !== "calendar" || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Escape") {
      closeCalendarDay();
      return;
    }
    // Ignore shortcuts while typing or while a details / edit panel is open.
    if (calIsTyping(e.target) || state.viewingId || state.editingId || !document.getElementById("calDayPanel").classList.contains("hidden")) return;
    if (e.key === "ArrowLeft") { e.preventDefault(); calStep(-1); }
    else if (e.key === "ArrowRight") { e.preventDefault(); calStep(1); }
    else if (e.key === "t" || e.key === "T") {
      calState.anchor = calToday();
      renderCalendar();
    }
  });
}
