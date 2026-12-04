/* Hermes running log and tracked new-release list for Product Manager 2.0.
 * Write: action "hermesReport", authenticated with Hermes's own key (only its SHA-256 is stored here).
 * Read:  action "hermesLog", authenticated with the Sentinel operator key (same as Product Manager).
 * Storage: a dedicated private workbook created on first report (property CM_HERMES_LOG_SHEET_ID).
 * Hermes sends its full tracked-product list plus one run record per check; the backend keeps the latest
 * product list and the most recent HERMES_MAX_RUNS runs. No source data is written anywhere else. */
var HERMES_REPORT_KEY_SHA256 = "79331aa9af21f96de8e82fd364ff92da1ef7808710c544fbfeacbbe48d8f01e1";
var HERMES_MAX_RUNS = 240;          // about 60 days of 6-hour checks
var HERMES_MAX_PRODUCTS = 3000;
var HERMES_SHEETS = ["Hermes Log A", "Hermes Log B", "Hermes Log Manifest"];

function hermesHex_(text) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(text), Utilities.Charset.UTF_8)
    .map(function(b) { return ("0" + (b & 255).toString(16)).slice(-2); }).join("");
}
function hermesRequireKey_(key) {
  if (!/^[0-9a-f]{64}$/.test(HERMES_REPORT_KEY_SHA256)) throw new Error("Hermes reporting is not configured.");
  if (typeof key !== "string" || key.length < 32 || key.length > 256 || hermesHex_(key) !== HERMES_REPORT_KEY_SHA256) throw new Error("Invalid Hermes key.");
}
function hermesStr_(v, max) {
  if (v === null || v === undefined) return "";
  if (typeof v !== "string" && typeof v !== "number" && typeof v !== "boolean") return "";
  return String(v).replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max || 300);
}
function hermesUrl_(v) { var s = hermesStr_(v, 600); return /^https:\/\/[^\s"<>]+$/.test(s) ? s : ""; }
function hermesInt_(v) { return Number.isSafeInteger(v) && v >= 0 ? v : null; }
function hermesTime_(v) { var s = hermesStr_(v, 40); return s && !isNaN(Date.parse(s)) ? new Date(Date.parse(s)).toISOString() : ""; }
function hermesEnum_(v, allowed, dflt) { var s = hermesStr_(v, 40); return allowed.indexOf(s) >= 0 ? s : dflt; }
var HERMES_STAGES = ["announced", "checklist", "cv_published", "odds", "prl_published", "prv_published", "prv_held", "done"];
var HERMES_STEP = ["missing", "found", "downloaded", "published", "verified", "held", "failed", "not_applicable", "waiting"];
function hermesStepObj_(o) {
  o = o && typeof o === "object" && !Array.isArray(o) ? o : {};
  return {status: hermesEnum_(o.status, HERMES_STEP, "missing"), url: hermesUrl_(o.url), file: hermesStr_(o.file, 200), at: hermesTime_(o.at),
    json_count: hermesInt_(o.json_count), d1_count: hermesInt_(o.d1_count), project_id: hermesStr_(o.project_id, 80), reason: hermesStr_(o.reason, 400)};
}
function hermesNeeds_(list) {
  return (Array.isArray(list) ? list : []).slice(0, 20).map(function(n) {
    n = n && typeof n === "object" ? n : {};
    return {kind: hermesEnum_(n.kind, ["serial_review", "name_conflict", "blocked", "failed", "check"], "check"), text: hermesStr_(n.text, 400)};
  }).filter(function(n) { return n.text; });
}
function hermesProduct_(p) {
  p = p && typeof p === "object" && !Array.isArray(p) ? p : {};
  var code = hermesStr_(p.code, 160), name = hermesStr_(p.name, 200);
  if (!/^[A-Za-z0-9_.-]+$/.test(code) || !name) return null;
  var needs = hermesNeeds_(p.needs);
  return {code: code, name: name, sport: hermesStr_(p.sport, 40), year: hermesStr_(p.year, 12), manufacturer: hermesStr_(p.manufacturer, 40),
    stage: hermesEnum_(p.stage, HERMES_STAGES, "announced"), first_seen: hermesTime_(p.first_seen), updated_at: hermesTime_(p.updated_at),
    release_date: hermesStr_(p.release_date, 40), folder: hermesStr_(p.folder, 240),
    sources: (Array.isArray(p.sources) ? p.sources : []).slice(0, 8).map(function(s) { return {name: hermesStr_(s && s.name, 60), url: hermesUrl_(s && s.url)}; }).filter(function(s) { return s.url; }),
    checklist: hermesStepObj_(p.checklist), cv: hermesStepObj_(p.cv), odds: hermesStepObj_(p.odds), prl: hermesStepObj_(p.prl), prv: hermesStepObj_(p.prv),
    needs: needs};
}
function hermesRun_(r) {
  r = r && typeof r === "object" && !Array.isArray(r) ? r : {};
  return {started_at: hermesTime_(r.started_at), finished_at: hermesTime_(r.finished_at), summary: hermesStr_(r.summary, 400),
    checks: (Array.isArray(r.checks) ? r.checks : []).slice(0, 30).map(function(c) {
      c = c && typeof c === "object" ? c : {};
      return {source: hermesStr_(c.source, 60), status: hermesEnum_(c.status, ["ok", "blocked", "error", "skipped"], "error"), detail: hermesStr_(c.detail, 300), pages: hermesInt_(c.pages)};
    }),
    events: (Array.isArray(r.events) ? r.events : []).slice(0, 400).map(function(e) {
      e = e && typeof e === "object" ? e : {};
      return {code: hermesStr_(e.code, 160), product: hermesStr_(e.product, 200),
        kind: hermesEnum_(e.kind, ["found", "folder", "checklist", "cv", "d1", "odds", "prl", "prv", "held", "blocked", "error", "info"], "info"), text: hermesStr_(e.text, 400)};
    }).filter(function(e) { return e.text; })};
}
function hermesStorage_() {
  var props = PropertiesService.getScriptProperties(), id = props.getProperty("CM_HERMES_LOG_SHEET_ID"), book;
  if (!id) {
    book = SpreadsheetApp.create("Sentinel Hermes log (automatic, do not edit)");
    book.getSheets()[0].setName(HERMES_SHEETS[0]); book.insertSheet(HERMES_SHEETS[1]); book.insertSheet(HERMES_SHEETS[2]);
    book.getSheetByName(HERMES_SHEETS[2]).getRange(1, 1, 1, 2).setValues([[HERMES_SHEETS[0], 0]]);
    props.setProperty("CM_HERMES_LOG_SHEET_ID", book.getId());
  } else book = SpreadsheetApp.openById(id);
  var pointer = book.getSheetByName(HERMES_SHEETS[2]), a = book.getSheetByName(HERMES_SHEETS[0]), b = book.getSheetByName(HERMES_SHEETS[1]);
  if (!pointer || !a || !b) throw new Error("Not a Hermes log workbook; refusing access.");
  return {
    read: function() {
      var v = pointer.getRange(1, 1, 1, 2).getValues()[0];
      if (!v[1]) return null;
      return book.getSheetByName(v[0]).getRange(1, 1, v[1], 1).getValues().map(function(r) {
        if (typeof r[0] !== "string" || r[0].slice(0, 3) !== "hl:") throw new Error("Invalid Hermes log chunk.");
        return r[0].slice(3);
      }).join("");
    },
    write: function(text) {
      var active = pointer.getRange(1, 1).getValue(), target = active === HERMES_SHEETS[0] ? b : a, chunks = [];
      for (var i = 0; i < text.length; i += 30000) chunks.push(text.slice(i, i + 30000));
      if (chunks.length > 1000) throw new Error("Hermes log size limit exceeded.");
      if (target.getMaxRows() < chunks.length) target.insertRowsAfter(target.getMaxRows(), chunks.length - target.getMaxRows());
      target.clearContents();
      target.getRange(1, 1, chunks.length, 1).setNumberFormat("@").setValues(chunks.map(function(s) { return ["hl:" + s]; }));
      SpreadsheetApp.flush();
      pointer.getRange(1, 1, 1, 2).setValues([[target.getName(), chunks.length]]);
    }
  };
}
function hermesRead_() {
  var cache = CacheService.getScriptCache(), hit = cache.get("hermes:doc");
  if (hit) { try { return JSON.parse(hit); } catch (_) {} }
  var text = hermesStorage_().read(), doc = text ? JSON.parse(text) : {schema: 1, products: [], runs: [], updated_at: ""};
  if (doc.schema !== 1) throw new Error("Unsupported Hermes log schema.");
  var s = JSON.stringify(doc);
  if (s.length < 90000) cache.put("hermes:doc", s, 300);
  return doc;
}
function hermesReport_(body) {
  hermesRequireKey_(body.hermes_key);
  var products = (Array.isArray(body.products) ? body.products : []).slice(0, HERMES_MAX_PRODUCTS).map(hermesProduct_).filter(Boolean);
  var run = hermesRun_(body.run);
  if (!run.started_at) throw new Error("Run start time required.");
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error("Hermes log is busy; retry.");
  try {
    CacheService.getScriptCache().remove("hermes:doc");
    var text = hermesStorage_().read(), doc = text ? JSON.parse(text) : {schema: 1, products: [], runs: []};
    run.received_at = new Date().toISOString();
    doc.runs = [run].concat((doc.runs || []).filter(function(r) { return r.started_at !== run.started_at; })).slice(0, HERMES_MAX_RUNS);
    doc.products = products;
    doc.updated_at = run.received_at;
    hermesStorage_().write(JSON.stringify(doc));
    CacheService.getScriptCache().remove("hermes:doc");
    return {ok: true, products: products.length, runs: doc.runs.length};
  } finally { lock.releaseLock(); }
}
function hermesLog_(body) {
  requireOperatorKey_(body.key);
  var doc = hermesRead_(), runs = hermesInt_(body.runs) || 40;
  return {ok: true, updated_at: doc.updated_at || "", products: doc.products || [], runs: (doc.runs || []).slice(0, Math.min(runs, HERMES_MAX_RUNS))};
}
// Product Manager inventory entries for tracked products (merged by ProductManagerCore pmInventory_).
function hermesInventory_() {
  try {
    return (hermesRead_().products || []).map(function(p) {
      return {Code: p.code, DisplayName: p.name, sport: p.sport, year: p.year, manufacturer: p.manufacturer, stage: p.stage, first_seen: p.first_seen, needs_count: (p.needs || []).length};
    });
  } catch (_) { return []; }   // The log must never take Product Manager down.
}
