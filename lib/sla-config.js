// Configuration shared by the effort-driven Stage SLA engine and its settings editor.
const { query } = require("../db/database");
const { parseEngineSettings } = require("./sla-engine");

const norm = (s) => String(s ?? "").trim().toLowerCase();
const DEFAULT_WEEKEND = [5, 6];
const DEFAULT_STAGE = {
  analysis: { stage_order: 1, is_pipeline: 1, effort_days: 2 },
  ba: { stage_order: 2, is_pipeline: 1, effort_days: 5 },
  development: { stage_order: 3, is_pipeline: 1, effort_days: 8 },
  qa: { stage_order: 4, is_pipeline: 1, effort_days: 4 },
  uat: { stage_order: 5, is_pipeline: 1, effort_days: 2 },
  cab: { stage_order: 6, is_pipeline: 1, effort_days: 0.5 },
  deployment: { stage_order: 7, is_pipeline: 1, effort_days: 1 },
  closed: { stage_order: 8, is_pipeline: 0, effort_days: 0 },
};
const DEFAULT_PRIORITY_FACTORS = { critical: 0.4, critcal: 0.4, high: 0.7, medium: 1, low: 1.5, "very low": 2 };
const DONE_STATUSES = new Set(["completed", "compeleted", "closed", "cancelled", "canceled"]);
const stateFor = (name) => DONE_STATUSES.has(norm(name)) ? "Done" : norm(name) === "on hold" ? "Paused" : "Active";

async function lookupNames(table, orderBy = "name") {
  return (await query(`SELECT name FROM ${table} ORDER BY ${orderBy}`)).rows.map((r) => r.name);
}

async function loadConfig() {
  const [stageNames, priorityNames, statusNames, stageRows, priorityRows, statusRows, settingRows] = await Promise.all([
    lookupNames("stages", "sort_order, name"),
    lookupNames("priorities", "sort_order, name"),
    lookupNames("statuses", "sort_order, name"),
    query("SELECT name, stage_order, is_pipeline, effort_days FROM sla_stages"),
    query("SELECT name, factor FROM sla_priorities"),
    query("SELECT name, state FROM sla_statuses"),
    query("SELECT setting_key, setting_value FROM sla_settings"),
  ]);
  const byName = (rows) => new Map(rows.map((r) => [norm(r.name), r]));
  const storedStages = byName(stageRows.rows);
  const storedPriorities = byName(priorityRows.rows);
  const storedStatuses = byName(statusRows.rows);
  const stages = stageNames.map((name, i) => {
    const row = storedStages.get(norm(name)) || DEFAULT_STAGE[norm(name)] || { stage_order: (i + 1) * 10, is_pipeline: 0, effort_days: 0 };
    return { name, stage_order: Number(row.stage_order), is_pipeline: row.is_pipeline ? 1 : 0, effort_days: Number(row.effort_days) };
  });
  const priorities = priorityNames.map((name) => {
    const row = storedPriorities.get(norm(name));
    return { name, factor: Number(row ? row.factor : (DEFAULT_PRIORITY_FACTORS[norm(name)] ?? 1)) };
  });
  const statuses = statusNames.map((name) => ({ name, state: storedStatuses.get(norm(name))?.state || stateFor(name) }));
  const rawSettings = Object.fromEntries(settingRows.rows.map((r) => [r.setting_key, r.setting_value]));
  const weekend_days = rawSettings.weekend_days
    ? rawSettings.weekend_days.split(",").filter(Boolean).map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6)
    : DEFAULT_WEEKEND;
  return { stages, priorities, statuses, settings: { weekend_days, ...parseEngineSettings(rawSettings) } };
}

let cache = null;
const CACHE_MS = 15000;
async function getConfig() {
  if (!cache || Date.now() - cache.at > CACHE_MS) cache = { at: Date.now(), config: await loadConfig() };
  return cache.config;
}
function invalidateConfig() { cache = null; }

module.exports = { loadConfig, getConfig, invalidateConfig, DEFAULT_WEEKEND };
