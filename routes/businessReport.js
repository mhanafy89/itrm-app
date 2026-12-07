const { query } = require("../db/database");
const { sendJson } = require("../lib/http-helpers");

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

async function changes(req, res) {
  const url = new URL(req.url, "http://localhost");
  const from = url.searchParams.get("from") || "";
  const to = url.searchParams.get("to") || "";
  if ((from && !DATE_RE.test(from)) || (to && !DATE_RE.test(to)) || (from && to && from > to)) {
    return sendJson(res, 400, { error: "Invalid change report date range." });
  }

  const conditions = [];
  const params = {};
  if (from) {
    conditions.push("changed_at >= CAST(@from AS date)");
    params.from = from;
  }
  if (to) {
    conditions.push("changed_at < DATEADD(day, 1, CAST(@to AS date))");
    params.to = to;
  }
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  const { rows } = await query(
    `WITH request_changes AS (
       SELECT business_request_id AS entity_id, changed_at, changed_by, change_type, snapshot_json,
              LAG(snapshot_json) OVER (PARTITION BY business_request_id ORDER BY changed_at, id) AS previous_snapshot_json
         FROM business_request_history
     ), incident_changes AS (
       SELECT incident_id AS entity_id, changed_at, changed_by, change_type, snapshot_json,
              LAG(snapshot_json) OVER (PARTITION BY incident_id ORDER BY changed_at, id) AS previous_snapshot_json
         FROM incident_history
     ), combined AS (
       SELECT N'request' AS entity_type, entity_id, changed_at, changed_by, change_type, snapshot_json, previous_snapshot_json FROM request_changes
       UNION ALL
       SELECT N'incident' AS entity_type, entity_id, changed_at, changed_by, change_type, snapshot_json, previous_snapshot_json FROM incident_changes
     )
     SELECT entity_type, entity_id, changed_at, changed_by, change_type, snapshot_json, previous_snapshot_json
       FROM combined
       ${where}
      ORDER BY changed_at DESC, entity_type, entity_id`,
    params
  );
  sendJson(res, 200, rows);
}

function register(router) {
  router.get("/api/business-report/changes", changes);
}

module.exports = { register };
