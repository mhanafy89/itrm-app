// ---- Export to Excel (SpreadsheetML, no external dependencies) ----

function xmlEscape(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "&#10;");
}

function getExportCols(mode) {
  const isIncidents = state.screen === "incidents";
  const allCols = isIncidents ? INCIDENT_EXPORT_COLUMNS : EXPORT_COLUMNS;
  if (mode === "all") return allCols;
  const tableCols = activeColumns();
  return tableCols
    .filter((c) => state.visibleCols.has(c.key))
    .map((c) => c.key === "last_comment" ? { key: "all_comments", label: "Comments" } : { key: c.key, label: c.label, bool: c.bool });
}

function toSpreadsheetML(rows, columns) {
  const headerRow = `    <Row>\n${columns.map((c) =>
    `      <Cell ss:StyleID="h"><Data ss:Type="String">${xmlEscape(c.label)}</Data></Cell>`).join("\n")}\n    </Row>`;

  const dataRows = rows.map((r) => `    <Row>\n${columns.map((c) => {
    const raw = c.bool ? (r[c.key] ? "Yes" : "No") : (r[c.key] ?? "");
    const style = c.key === "all_comments" ? ` ss:StyleID="wrap"` : "";
    return `      <Cell${style}><Data ss:Type="String">${xmlEscape(raw)}</Data></Cell>`;
  }).join("\n")}\n    </Row>`).join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>\n<?mso-application progid="Excel.Sheet"?>\n<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">\n  <Styles>\n    <Style ss:ID="h"><Font ss:Bold="1"/><Interior ss:Color="#E8EAED" ss:Pattern="Solid"/></Style>\n    <Style ss:ID="wrap"><Alignment ss:WrapText="1" ss:Vertical="Top"/></Style>\n  </Styles>\n  <Worksheet ss:Name="${state.screen === "incidents" ? "Incidents" : "Business Requests"}">\n    <Table>\n${headerRow}\n${dataRows}\n    </Table>\n  </Worksheet>\n</Workbook>`;
}

function getTableCopyCellValue(row, col) {
  if (col.bool) return row[col.key] ? "Yes" : "No";
  if (col.datetime) return formatCommentDate(row[col.key]);
  const key = col.key === "all_comments" ? "last_comment" : col.key;
  const raw = row[key] != null ? String(row[key]) : "";
  return col.maxLen && raw.length > col.maxLen ? raw.substring(0, col.maxLen) + "…" : raw;
}

function toClipboardSafeText(value) {
  return String(value ?? "").replace(/[\t\r\n]+/g, " ").trim();
}

function buildTableCopyText(mode) {
  const cols = mode === "all"
    ? (state.screen === "incidents" ? INCIDENT_EXPORT_COLUMNS : EXPORT_COLUMNS)
    : activeColumns().filter((c) => state.visibleCols.has(c.key));
  const rows = applySorting(applyFilters(activeData()));
  const header = cols.map((c) => toClipboardSafeText(c.label)).join("\t");
  const dataRows = rows.map((row) =>
    cols.map((col) => toClipboardSafeText(getTableCopyCellValue(row, col))).join("\t")
  );
  return { text: [header, ...dataRows].join("\n"), count: rows.length };
}

function fallbackCopyText(text) {
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  const ok = document.execCommand("copy");
  document.body.removeChild(ta);
  if (!ok) throw new Error("Clipboard copy is blocked.");
}

async function copyToClipboard(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    await navigator.clipboard.writeText(text);
  } else {
    fallbackCopyText(text);
  }
}

function wireViewCopyButtons() {
  document.querySelectorAll("#viewPanelBody .copy-field-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      try {
        await copyToClipboard(btn.dataset.copyValue);
        const oldText = btn.textContent;
        btn.textContent = "\u2713";
        btn.classList.add("copied");
        setTimeout(() => { btn.textContent = oldText; btn.classList.remove("copied"); }, 1200);
      } catch (err) {
        alert("Copy failed: " + err.message);
      }
    });
  });
}

async function handleCopyDisplayedTable(mode = "displayed") {
  const { text, count } = buildTableCopyText(mode);
  if (!count) {
    alert("No rows to copy.");
    return;
  }

  try {
    await copyToClipboard(text);

    const btn = document.getElementById("copyTableBtn");
    const oldText = btn.textContent;
    btn.textContent = "Copied";
    setTimeout(() => {
      btn.textContent = oldText;
    }, 1200);
  } catch (err) {
    alert("Copy failed: " + err.message);
  }
}

async function handleExport(mode) {
  document.getElementById("exportDropdown").classList.add("hidden");
  try {
    const exportUrl = state.screen === "incidents" ? "/api/incidents/export" : "/api/export";
    const allData = await api(exportUrl);
    const filtered = applyFilters(allData);
    const cols = getExportCols(mode);
    const xml = toSpreadsheetML(filtered, cols);
    const date = new Date().toISOString().slice(0, 10);
    const prefix = state.screen === "incidents" ? "ITRM-Incidents" : "ITRM-Requests";
    const blob = new Blob([xml], { type: "application/vnd.ms-excel" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${prefix}-${date}.xls`;
    a.click();
    URL.revokeObjectURL(url);
  } catch (err) {
    alert("Export failed: " + err.message);
  }
}
