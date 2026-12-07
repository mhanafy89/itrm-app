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

function businessReportEscape(value) {
  return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "&#10;");
}

function businessReportWorksheet(name, rows, columns) {
  const header = `<Row>${columns.map(([, label]) => `<Cell ss:StyleID="header"><Data ss:Type="String">${businessReportEscape(label)}</Data></Cell>`).join("")}</Row>`;
  const data = rows.map((row) => `<Row>${columns.map(([key]) => `<Cell><Data ss:Type="String">${businessReportEscape(row[key])}</Data></Cell>`).join("")}</Row>`).join("");
  return `<Worksheet ss:Name="${name}"><Table>${header}${data}</Table></Worksheet>`;
}

function businessReportSummaryWorksheet(requests, incidents) {
  const statuses = (rows) => [...new Set(rows.map((row) => String(row.status || "Unspecified")))].sort((a, b) => a.localeCompare(b));
  const requestStatuses = statuses(requests);
  const incidentStatuses = statuses(incidents);
  const units = [...new Set([...requests, ...incidents].map((row) => String(row.business_unit || "Unassigned")))].sort((a, b) => a.localeCompare(b));
  const columns = [
    ["Business Unit", "text"],
    ...requestStatuses.map((status) => [`Requests: ${status}`, "request", status]),
    ["Total Requests", "request-total"],
    ...incidentStatuses.map((status) => [`Incidents: ${status}`, "incident", status]),
    ["Total Incidents", "incident-total"],
    ["Total Items", "total"],
  ];
  const countFor = (records, unit, status) => records.filter((row) => String(row.business_unit || "Unassigned") === unit && String(row.status || "Unspecified") === status).length;
  const totalFor = (records, unit) => records.filter((row) => String(row.business_unit || "Unassigned") === unit).length;
  const makeRow = (unit) => columns.map(([label, kind, status], index) => {
    if (index === 0) return { value: unit, type: "String" };
    if (kind === "request") return { value: countFor(requests, unit, status), type: "Number" };
    if (kind === "incident") return { value: countFor(incidents, unit, status), type: "Number" };
    if (kind === "request-total") return { value: totalFor(requests, unit), type: "Number" };
    if (kind === "incident-total") return { value: totalFor(incidents, unit), type: "Number" };
    return { value: totalFor(requests, unit) + totalFor(incidents, unit), type: "Number" };
  });
  const header = `<Row>${columns.map(([label]) => `<Cell ss:StyleID="header"><Data ss:Type="String">${businessReportEscape(label)}</Data></Cell>`).join("")}</Row>`;
  const rows = [...units.map((unit) => ({ unit, total: false })), { unit: "All Business Units", total: true }].map(({ unit, total }) => {
    const values = total
      ? columns.map(([, kind, status], index) => {
          if (index === 0) return { value: unit, type: "String" };
          if (kind === "request") return { value: requests.filter((row) => String(row.status || "Unspecified") === status).length, type: "Number" };
          if (kind === "incident") return { value: incidents.filter((row) => String(row.status || "Unspecified") === status).length, type: "Number" };
          if (kind === "request-total") return { value: requests.length, type: "Number" };
          if (kind === "incident-total") return { value: incidents.length, type: "Number" };
          return { value: requests.length + incidents.length, type: "Number" };
        })
      : makeRow(unit);
    return `<Row>${values.map((cell) => `<Cell><Data ss:Type="${cell.type}">${businessReportEscape(cell.value)}</Data></Cell>`).join("")}</Row>`;
  }).join("");
  return `<Worksheet ss:Name="Summary"><Table>${header}${rows}</Table></Worksheet>`;
}

function businessReportXml(requests, incidents) {
  return `<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Styles><Style ss:ID="header"><Font ss:Bold="1"/><Interior ss:Color="#E8EAED" ss:Pattern="Solid"/></Style></Styles>${businessReportSummaryWorksheet(requests, incidents)}${businessReportWorksheet("Business Requests", requests, BUSINESS_REPORT_COLUMNS.requests)}${businessReportWorksheet("Incidents", incidents, BUSINESS_REPORT_COLUMNS.incidents)}</Workbook>`;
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
    const xml = businessReportXml(filteredRequests, filteredIncidents);
    const url = URL.createObjectURL(new Blob([xml], { type: "application/vnd.ms-excel;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `ITRM-Business-Status-${new Date().toISOString().slice(0, 10)}.xls`;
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
