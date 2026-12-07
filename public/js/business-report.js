const BUSINESS_REPORT_COLUMNS = {
  requests: [
    ["br_no", "BR No"], ["cr", "CR"], ["submission_date", "Submission Date"],
    ["title", "Title"], ["description", "Description"], ["business_unit", "Business Unit"],
    ["priority_rank", "Priority Rank"], ["priority", "Priority"], ["stage", "Stage"], ["status", "Status"],
    ["ba_owner", "BA Owner"], ["tech_owner", "Tech Owner"],
    ["analysis_planned_end_date", "BA Planned End"], ["dev_planned_end_date", "Development Planned End"],
    ["qa_planned_end_date", "QA Planned End"], ["uat_planned_date", "UAT Planned End"],
    ["cab_date", "CAB Date"], ["deployment_planned_end_date", "Deployment Planned End"],
    ["closed_date", "Closed Date"], ["updated_at", "Last Updated"], ["all_comments", "Comments"],
  ],
  incidents: [
    ["incident_id", "Incident ID"], ["cr", "CR"], ["title", "Title"], ["description", "Description"],
    ["business_unit", "Business Unit"], ["priority", "Priority"], ["stage", "Stage"], ["status", "Status"], ["ba_owner", "BA Owner"],
    ["tech_owner", "Tech Owner"], ["dev_planned_end_date", "Development Planned End"],
    ["qa_planned_end_date", "QA Planned End"], ["uat_planned_date", "UAT Planned End"],
    ["cab_date", "CAB Date"], ["deployment_planned_end_date", "Deployment Planned End"],
    ["closed_date", "Closed Date"], ["updated_at", "Last Updated"], ["all_comments", "Comments"],
  ],
};

function xlsxEscape(value) {
  return String(value ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function xlsxColumnName(number) {
  let name = "";
  for (let n = number; n; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + (n - 1) % 26) + name;
  return name;
}

function xlsxCell(value, row, column, style = 0) {
  const ref = `${xlsxColumnName(column)}${row}`;
  if (typeof value === "number") return `<c r="${ref}" s="${style}"><v>${value}</v></c>`;
  return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xlsxEscape(value)}</t></is></c>`;
}

function xlsxWorksheet(rows, { widths = [], freezeRows = 1, filter = false, summary = false } = {}) {
  const maxColumns = Math.max(1, ...rows.map((row) => row.length));
  const lastColumn = xlsxColumnName(maxColumns);
  const lastRow = Math.max(1, rows.length);
  const sheetRows = rows.map((row, ri) => {
    const rowNumber = ri + 1;
    const isSectionTitle = summary && (String(row[0] || "").endsWith("Breakdown") || row[0] === "Changes during selected period" || row[0] === "Business Requests — Stage and Status" || row[0] === "Incidents — Stage and Status");
    const isHeader = ri === 0 || (summary && (ri === 2 || row[0] === "Work Type" || row[0] === "Business Unit"));
    const rowStyle = summary && (ri === 0 || isSectionTitle) ? 2 : (isHeader || (summary && (row[0] === "All Business Units" || row[0] === "Overall Totals")) ? 1 : 0);
    return `<row r="${rowNumber}">${row.map((value, ci) => xlsxCell(value, rowNumber, ci + 1, rowStyle)).join("")}</row>`;
  }).join("");
  const cols = widths.length ? `<cols>${widths.map((width, i) => `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`).join("")}</cols>` : "";
  const pane = freezeRows ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${freezeRows}" topLeftCell="A${freezeRows + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${freezeRows + 1}" sqref="A${freezeRows + 1}"/></sheetView></sheetViews>` : "";
  const autoFilter = filter ? `<autoFilter ref="A1:${lastColumn}${lastRow}"/>` : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:${lastColumn}${lastRow}"/>${pane}<sheetFormatPr defaultRowHeight="18"/>${cols}<sheetData>${sheetRows}</sheetData>${autoFilter}<pageMargins left="0.25" right="0.25" top="0.5" bottom="0.5" header="0.2" footer="0.2"/></worksheet>`;
}

const BUSINESS_REPORT_CHANGE_FIELDS = [
  ["priority_rank", "Priority Rank"], ["priority", "Priority"], ["stage", "Stage"], ["status", "Status"],
  ["ba_owner", "BA Owner"], ["tech_owner", "Tech Owner"],
  ["analysis_planned_start_date", "BA Planned Start"], ["analysis_planned_end_date", "BA Planned End"],
  ["dev_planned_start_date", "Development Planned Start"], ["dev_planned_end_date", "Development Planned End"],
  ["qa_planned_start_date", "QA Planned Start"], ["qa_planned_end_date", "QA Planned End"],
  ["uat_planned_start_date", "UAT Planned Start"], ["uat_planned_date", "UAT Planned End"],
  ["cab_date", "CAB Date"], ["deployment_planned_end_date", "Deployment Planned End"], ["closed_date", "Closed Date"],
];

function businessReportChangesToRows(historyRows, selectedUnits) {
  const output = [];
  for (const entry of historyRows) {
    let current;
    let previous;
    try {
      current = JSON.parse(entry.snapshot_json || "{}");
      previous = entry.previous_snapshot_json ? JSON.parse(entry.previous_snapshot_json) : null;
    } catch {
      continue;
    }
    if (selectedUnits.size && !selectedUnits.has(String(current.business_unit_id ?? ""))) continue;
    const base = [
      entry.entity_type === "request" ? "Business Request" : "Incident",
      current.br_no || current.incident_id || "",
      current.cr || "", current.title || "", current.business_unit || "",
      String(entry.changed_at || "").replace("T", " ").slice(0, 16), entry.changed_by || "",
    ];
    if (entry.change_type === "create") {
      output.push([...base, "Record", "", "Created"]);
      continue;
    }
    if (entry.change_type === "delete") {
      output.push([...base, "Record", "Active", "Deleted"]);
      continue;
    }
    if (!previous) continue;
    for (const [key, label] of BUSINESS_REPORT_CHANGE_FIELDS) {
      const before = previous[key] == null ? "" : String(previous[key]);
      const after = current[key] == null ? "" : String(current[key]);
      if (before !== after) output.push([...base, label, before, after]);
    }
  }
  return output;
}

function businessReportSummaryRows(requests, incidents, changes) {
  const stageStatusPairs = (records) => {
    const pairs = new Map();
    for (const row of records) {
      const stage = String(row.stage || "Unspecified");
      const status = String(row.status || "Unspecified");
      const key = `${stage}\u0000${status}`;
      if (!pairs.has(key)) pairs.set(key, { stage, status, label: `${stage} — ${status}` });
    }
    return [...pairs.values()].sort((a, b) => a.stage.localeCompare(b.stage) || a.status.localeCompare(b.status));
  };
  const rows = [["ITRM Weekly Business Status Summary"], ["Counts reflect the records included in this report."],
    ["Overall Totals", "Business Requests", requests.length, "Incidents", incidents.length, "All Items", requests.length + incidents.length]];
  const addStageStatusTable = (title, records, totalLabel) => {
    const pairs = stageStatusPairs(records);
    const recordUnits = [...new Set(records.map((row) => String(row.business_unit || "Unassigned")))].sort((a, b) => a.localeCompare(b));
    rows.push([], [title], ["Business Unit", ...pairs.map((pair) => pair.label), `Total ${totalLabel}`]);
    for (const unit of recordUnits) {
      rows.push([unit, ...pairs.map((pair) => records.filter((row) =>
        String(row.business_unit || "Unassigned") === unit &&
        String(row.stage || "Unspecified") === pair.stage &&
        String(row.status || "Unspecified") === pair.status
      ).length), records.filter((row) => String(row.business_unit || "Unassigned") === unit).length]);
    }
    rows.push(["All Business Units", ...pairs.map((pair) => records.filter((row) =>
      String(row.stage || "Unspecified") === pair.stage && String(row.status || "Unspecified") === pair.status
    ).length), records.length]);
  };
  addStageStatusTable("Business Requests — Stage and Status", requests, "Requests");
  addStageStatusTable("Incidents — Stage and Status", incidents, "Incidents");

  const addBreakdown = (label, key) => {
    const values = [...new Set([...requests, ...incidents].map((row) => String(row[key] || "Unspecified")))].sort((a, b) => a.localeCompare(b));
    rows.push([], [label], ["Work Type", ...values, "Total"]);
    for (const [type, records] of [["Business Requests", requests], ["Incidents", incidents]]) {
      rows.push([type, ...values.map((value) => records.filter((row) => String(row[key] || "Unspecified") === value).length), records.length]);
    }
    rows.push(["All Items", ...values.map((value) => [...requests, ...incidents].filter((row) => String(row[key] || "Unspecified") === value).length), requests.length + incidents.length]);
  };
  addBreakdown("Priority Breakdown", "priority");
  rows.push([], ["Changes during selected period"], [
    "Work Type", "Reference", "CR", "Title", "Business Unit", "Changed At", "Changed By", "Field", "Previous Value", "Current Value",
  ]);
  if (changes.length) rows.push(...changes);
  else rows.push(["No matching changes"]);
  return rows;
}

function businessReportRows(rows, columns) {
  return [[...columns.map(([, label]) => label)], ...rows.map((record) => columns.map(([key]) => record[key] ?? ""))];
}

function xlsxCrc32(bytes) {
  let crc = -1;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xEDB88320 : 0);
  }
  return (crc ^ -1) >>> 0;
}

function xlsxZip(files) {
  const encoder = new TextEncoder();
  const entries = files.map(([name, content]) => ({ name: encoder.encode(name), data: encoder.encode(content) }));
  const chunks = [];
  const central = [];
  let offset = 0;
  const u16 = (value) => [value & 255, (value >>> 8) & 255];
  const u32 = (value) => [value & 255, (value >>> 8) & 255, (value >>> 16) & 255, (value >>> 24) & 255];
  const join = (parts) => {
    const size = parts.reduce((sum, part) => sum + part.length, 0);
    const result = new Uint8Array(size);
    let cursor = 0;
    for (const part of parts) { result.set(part, cursor); cursor += part.length; }
    return result;
  };
  for (const entry of entries) {
    const crc = xlsxCrc32(entry.data);
    const local = join([new Uint8Array([...u32(0x04034B50), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0), ...u32(crc), ...u32(entry.data.length), ...u32(entry.data.length), ...u16(entry.name.length), ...u16(0)]), entry.name, entry.data]);
    chunks.push(local);
    const dir = join([new Uint8Array([...u32(0x02014B50), ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0), ...u32(crc), ...u32(entry.data.length), ...u32(entry.data.length), ...u16(entry.name.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(offset)]), entry.name]);
    central.push(dir);
    offset += local.length;
  }
  const centralBytes = join(central);
  const end = new Uint8Array([...u32(0x06054B50), ...u16(0), ...u16(0), ...u16(entries.length), ...u16(entries.length), ...u32(centralBytes.length), ...u32(offset), ...u16(0)]);
  return join([...chunks, centralBytes, end]);
}

function buildBusinessReportXlsx(requests, incidents, changes) {
  const summaryRows = businessReportSummaryRows(requests, incidents, changes);
  const summaryWidths = Array(Math.max(...summaryRows.map((row) => row.length))).fill(18).map((width, i) => {
    const widest = Math.max(...summaryRows.map((row) => String(row[i] ?? "").length + 2));
    return Math.min(44, Math.max(i === 0 ? 24 : width, widest));
  });
  const sheets = [
    { name: "Summary", rows: summaryRows, widths: summaryWidths, freezeRows: 3, summary: true },
    { name: "Business Requests", rows: businessReportRows(requests, BUSINESS_REPORT_COLUMNS.requests), widths: BUSINESS_REPORT_COLUMNS.requests.map(([key, label]) => key === "all_comments" || key === "description" ? 42 : Math.min(28, Math.max(14, label.length + 2))), filter: true },
    { name: "Incidents", rows: businessReportRows(incidents, BUSINESS_REPORT_COLUMNS.incidents), widths: BUSINESS_REPORT_COLUMNS.incidents.map(([key, label]) => key === "all_comments" || key === "description" ? 42 : Math.min(28, Math.max(14, label.length + 2))), filter: true },
  ];
  const contentTypes = `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`;
  const workbook = `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((sheet, i) => `<sheet name="${sheet.name}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`;
  const rels = `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
  const styles = `<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF173B4D"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFDCE8ED"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border/><border><bottom style="thin"><color rgb="FFB9C7CE"/></bottom></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0"/></cellXfs></styleSheet>`;
  const files = [
    ["[Content_Types].xml", contentTypes],
    ["_rels/.rels", `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", workbook], ["xl/_rels/workbook.xml.rels", rels], ["xl/styles.xml", styles],
    ...sheets.map((sheet, i) => [`xl/worksheets/sheet${i + 1}.xml`, xlsxWorksheet(sheet.rows, sheet)]),
  ];
  return xlsxZip(files);
}

function businessReportFilterRows(rows, units, from, to) {
  return rows.filter((row) => {
    if (units.size && !units.has(String(row.business_unit_id))) return false;
    const updated = String(row.updated_at || "").slice(0, 10);
    if (from && (!updated || updated < from)) return false;
    if (to && (!updated || updated > to)) return false;
    return true;
  });
}

function closeBusinessReport() {
  document.getElementById("businessReportOverlay").classList.add("hidden");
  document.getElementById("businessReportModal").classList.add("hidden");
  unlockBodyScroll();
}

async function openBusinessReport() {
  const select = document.getElementById("businessReportUnits");
  select.innerHTML = (state.lookups?.["business-units"] || []).map((item) => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)}</option>`).join("");
  document.getElementById("businessReportError").classList.add("hidden");
  document.getElementById("businessReportOverlay").classList.remove("hidden");
  document.getElementById("businessReportModal").classList.remove("hidden");
  lockBodyScroll();
}

async function downloadBusinessReport() {
  const error = document.getElementById("businessReportError");
  const from = document.getElementById("businessReportFrom").value;
  const to = document.getElementById("businessReportTo").value;
  error.classList.add("hidden");
  if (from && to && from > to) {
    error.textContent = "The start date must be on or before the end date.";
    error.classList.remove("hidden");
    return;
  }
  const units = new Set([...document.getElementById("businessReportUnits").selectedOptions].map((option) => option.value));
  const button = document.getElementById("businessReportExport");
  button.disabled = true;
  try {
    const [requests, incidents] = await Promise.all([api("/api/export"), api("/api/incidents/export")]);
    const filteredRequests = businessReportFilterRows(requests, units, from, to);
    const filteredIncidents = businessReportFilterRows(incidents, units, from, to);
    let changesFrom = from;
    let changesTo = to;
    if (!from && !to) {
      changesTo = new Date().toISOString().slice(0, 10);
      const weekStart = new Date(`${changesTo}T00:00:00Z`);
      weekStart.setUTCDate(weekStart.getUTCDate() - 6);
      changesFrom = weekStart.toISOString().slice(0, 10);
    }
    const changeParams = new URLSearchParams();
    if (changesFrom) changeParams.set("from", changesFrom);
    if (changesTo) changeParams.set("to", changesTo);
    const historyRows = await api(`/api/business-report/changes?${changeParams.toString()}`);
    const reportChanges = businessReportChangesToRows(historyRows, units);
    const workbook = buildBusinessReportXlsx(filteredRequests, filteredIncidents, reportChanges);
    const url = URL.createObjectURL(new Blob([workbook], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `ITRM-Business-Status-${new Date().toISOString().slice(0, 10)}.xlsx`;
    link.click();
    URL.revokeObjectURL(url);
    closeBusinessReport();
  } catch (err) {
    error.textContent = `Could not create the report: ${err.message}`;
    error.classList.remove("hidden");
  } finally {
    button.disabled = false;
  }
}

document.getElementById("businessReportBtn").addEventListener("click", openBusinessReport);
document.getElementById("businessReportClose").addEventListener("click", closeBusinessReport);
document.getElementById("businessReportCancel").addEventListener("click", closeBusinessReport);
document.getElementById("businessReportOverlay").addEventListener("click", closeBusinessReport);
document.getElementById("businessReportExport").addEventListener("click", downloadBusinessReport);
