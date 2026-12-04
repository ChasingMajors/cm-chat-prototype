/*******************************************************
 * Chasing Majors Command Center - Operator Backend
 *
 * Purpose:
 * - Run source-watch work from Apps Script, where we can safely use
 *   URLFetchApp, Google Sheets access, Script Properties, and later
 *   approved publish functions.
 * - Keep the public GitHub Pages Command Center free of secrets.
 *œ
 * Current actions:
 * - health
 * - sourceWatch
 * - validateSourceProduct
 * - previewSourceImport
 * - executeSourceImport
 * - dispatchVisualProductTest
 * - getVisualProductTestStatus
 * - loadAgentMemory
 * - saveAgentMemory
 * - runScheduledSourceWatch
 * - runScheduledAgentSweep
 * - installDailyAgentSweepTrigger
 *
 * Current safety:
 * - Sheet writes require Script Property CM_OPERATOR_KEY.
 * - GitHub workflow dispatch requires CM_OPERATOR_KEY and CM_GITHUB_TOKEN.
 * - Source import writes are idempotent by product code.
 *******************************************************/

const CM_OPERATOR_VERSION = "2026-10-18-checklist-import-identity-v7-r3";
const CM_SCHEDULED_AUTO_ACTION_LIMIT = 1;
const CM_MANUAL_AUTO_ACTION_LIMIT = 3;
const CM_PUBLIC_VALIDATION_RETRY_LIMIT = 5;
const CM_SENTINEL_ALERT_EMAIL_PROPERTY = "CM_SENTINEL_ALERT_EMAIL";
const CM_SENTINEL_ALERT_WEBHOOK_URL_PROPERTY = "CM_SENTINEL_ALERT_WEBHOOK_URL";
const CM_SENTINEL_ALERT_SMS_WEBHOOK_URL_PROPERTY = "CM_SENTINEL_ALERT_SMS_WEBHOOK_URL";
const CM_SENTINEL_ALERT_LAST_KEY_PROPERTY = "CM_SENTINEL_ALERT_LAST_KEY";
const CM_SENTINEL_ALERT_LAST_AT_PROPERTY = "CM_SENTINEL_ALERT_LAST_AT";
const CM_SENTINEL_ALERT_DEDUPE_MINUTES = 180;
const CM_APP_DATA_BASE = "https://app.chasingmajors.com/data/v1";
const CM_CHECKLISTCENTER_HOME = "https://www.checklistcenter.com/";
const CM_CHECKLISTCENTER_POSTS_API = "https://www.checklistcenter.com/wp-json/wp/v2/posts?per_page=20&_fields=link,title,date,slug";
const CM_SLABSQUATCH_ARCHIVE_API = "https://slabsquatch.substack.com/api/v1/archive?sort=new&search=&offset=0&limit=20";
const CM_ALLOWED_SPORTS = ["baseball", "football", "basketball", "hockey", "soccer"];
const CM_PRODUCTS_SHEET = "Products";
const CM_CHECKLIST_ROWS_SHEET = "ChecklistRows";
const CM_PARALLELS_SHEET = "Parallels";
const CM_PRV_INDEX_SHEET = "Index";
const CM_VAULT_SPREADSHEET_ID_PROPERTY = "CM_VAULT_SPREADSHEET_ID";
const CM_VAULT_SPREADSHEET_ID_FALLBACK = "1Rmo0R46j_MdK7oQX-Z00PfOsRsoiHNgNTkNS3PbMeuE";
const CM_OPERATOR_KEY_PROPERTY = "CM_OPERATOR_KEY";
const CM_STATIC_EXPORTER_URL_PROPERTY = "CM_STATIC_EXPORTER_URL";
const CM_GITHUB_TOKEN_PROPERTY = "CM_GITHUB_TOKEN";
const CM_VISUAL_TEST_CHATBOT_BASE_PROPERTY = "CM_VISUAL_TEST_CHATBOT_BASE";
const CM_VISUAL_TEST_CHECKLIST_BASE_PROPERTY = "CM_VISUAL_TEST_CHECKLIST_BASE";
const CM_VISUAL_TEST_OWNER = "ChasingMajors";
const CM_VISUAL_TEST_REPO = "cm-chat-prototype";
const CM_APP_DATA_OWNER = "ChasingMajors";
const CM_APP_DATA_REPO = "chasing-majors-app";
const CM_VISUAL_TEST_WORKFLOW = "visual-product-test.yml";
const CM_SENTINEL_TEST_WORKFLOW = "sentinel-command-center-test.yml";
const CM_VISUAL_TEST_BRANCH = "main";
const CM_AGENT_MEMORY_BRANCH = "command-center-memory";
const CM_AGENT_MEMORY_PATH = "data/command-center/agent-memory.json";
const CM_CHECKLIST_SOURCE_MAP = {
  baseball: {
    current: "1knoZy155nQOw-_9o5ragmoBS_FaxwoZ3lEQ4YGgeSeg",
    "2026": "1knoZy155nQOw-_9o5ragmoBS_FaxwoZ3lEQ4YGgeSeg",
    "2025": "1-oJ8JqCuxuxtbBVpVfa9NM4BS5GUSzZel_glGOreewM",
    "2024": "1jpjTuuB2nrXlcM9mXlAAO1V3nM0EMNL4WHIURHSCjSw",
    "2023": "11usGtSRq61ohj5ok3gde1yDS4dROuOUl6nNIeEC2Cjg",
    "2022": "1F-Zl1Ts12HPzg7iPrBlpBFsRml3HmnhEKH1KkN5BT00",
    "2021": "1qOsq-zu5qDbESJtSjb4-RYmicjs6BFFIXkmmmd4PNr0",
    "2020": "1HE6ZV7XkjSOJ8TVA4QoBkRx_dHtA65L0H0DHCT76k8s",
    "2019": "1HTBMx9ml1-LQvlb8zhorzB2SmyEDugmLHZx13rzVC4M",
    "2018": "1kWESwMoFYOlOH5Y-rfSWE6m8pHm7-pZZKey27pCP8I0",
    "2017": "1NglNmuUWuKgbZRpqvvU7AeTN4FKwaLt4imVdw_EwnYQ",
    "2016": "1xfzStBiQhrnGs2GYVbDdaKzVMaLkfqd_rIZ1mILjMKw"
  },
  football: {
    current: "1Sj0nui8PkfDCyGq5L_6ctWnoNt9L2T4MXSU1U4ZM70U",
    "2026": "1Sj0nui8PkfDCyGq5L_6ctWnoNt9L2T4MXSU1U4ZM70U",
    "2025": "1bHkBThVdfRb5YpzGXkr696I-biTYfc9CuwHQrpYFR9M",
    "2024": "1h1jAF3fda-wIii4-N7b4TbrAkSDxxAldm_2L2ogr9Ic",
    "2023": "19i4PTO2aAgmBPEAocfqSL5B33BLMOhC3oSsR7F3bQ1U"
  },
  basketball: {
    current: "1VbBlGrQILiwBYP1J81pNiFwYxJju3cMWWEVkCxgcHFM",
    "2025-26": "1VbBlGrQILiwBYP1J81pNiFwYxJju3cMWWEVkCxgcHFM",
    "2024-25": "1H3ult43T-iBwUtevPizUwVHgul0yAS4kGo6j8U6Nsh0",
    "2023-24": "12PxOlX8rCARVFujvud00arXOaTSixydHQhyk5ylC24I"
  },
  hockey: {
    current: "16eT73CzM7JQMZcaEI3Zc0elX5lzzMtrvX8TGr1aKYKc",
    "2025-26": "16eT73CzM7JQMZcaEI3Zc0elX5lzzMtrvX8TGr1aKYKc",
    "2025": "16eT73CzM7JQMZcaEI3Zc0elX5lzzMtrvX8TGr1aKYKc",
    "2024": "1164NTKL3HyxCqY5WSpY87cAc10HDm1LG06usP2LlbvQ",
    "2023": "1riKx-h-ChEpA-UK4e7UmnWd6OcpPsqFx0oSrxYvcA74"
  },
  soccer: {
    current: "1G90AI7ZhIsTyHDmqdiZ26_ZgWRm4RRaDzdED3CzEG3g",
    "2026": "1G90AI7ZhIsTyHDmqdiZ26_ZgWRm4RRaDzdED3CzEG3g",
    "2025-26": "1G90AI7ZhIsTyHDmqdiZ26_ZgWRm4RRaDzdED3CzEG3g",
    "2024-25": "14JWdRdT9xsjVbWGUQszbiBgtMNJCxtrMV1yINm_edcE",
    "2023-24": "1k_7N09xelDEcVUGhIFRSFBKa9NHK3xFCW2urvHYxEZw"
  }
};
const CM_BLOCKED_TERMS = [
  "mma",
  "ufc",
  "wwe",
  "wrestling",
  "racing",
  "nascar",
  "f1",
  "formula 1",
  "pokemon",
  "marvel",
  "disney",
  "star wars",
  "entertainment"
];

function doGet(e) {
  const p = (e && e.parameter) ? e.parameter : {};
  const action = safeString_(p.action).trim();

  try {
    if (action === "health") return json_(buildHealthPayload_());

    if (["printRunAdminCapabilities", "publishPrintRunProject", "printRunPublishStatus"].includes(action)) return json_({ok:false,error:"Lab administration requires authenticated POST. Keys are not accepted in query strings."});

    if (action === "publishMonitorStatus") return json_({ok:false,error:"Publish monitoring requires authenticated POST."});

    if (action === "sourceWatch") return json_(runSourceWatch_(p.mode || ""));

    if (action === "runDeepBackendAudit") return json_(runDeepBackendAudit_(p));

    if (action === "prvSourceWatch") return json_(runPrvSourceWatch_(p.mode || "", p.sourceUrl || p.url || ""));

    if (action === "previewPrvSource") {
      return json_(previewPrvSource_({
        sourceUrl: p.sourceUrl || p.url || "",
        sport: p.sport || ""
      }));
    }

    if (action === "executePrvSourceImport") {
      return json_(executePrvSourceImport_({
        sourceUrl: p.sourceUrl || p.url || "",
        sport: p.sport || "",
        key: p.key || ""
      }));
    }

    if (action === "validateSourceProduct") {
      return json_(validateSourceProduct_({
        title: p.title || "",
        sport: p.sport || "",
        mode: p.mode || ""
      }));
    }

    if (action === "previewSourceImport") {
      return json_(previewSourceImport_({
        sourceUrl: p.sourceUrl || p.url || "",
        sport: p.sport || "",
        previewOffset: p.previewOffset || "0"
      }));
    }

    if (action === "findChecklistCenterSource") {
      return json_(findChecklistCenterSource_({
        title: p.title || p.product || "",
        sport: p.sport || ""
      }));
    }

    if (requiresPostOnlyAction_(action)) {
      return json_({
        ok: false,
        error: "This admin action requires POST. Keys are not accepted in query strings.",
        action: action
      });
    }

    if (action === "executeSourceImport") {
      return json_(executeSourceImport_({
        sourceUrl: p.sourceUrl || p.url || "",
        sport: p.sport || "",
        key: p.key || "",
        publish: p.publish || ""
      }));
    }

    if (action === "publishImportedChecklist") {
      return json_(publishImportedChecklist_({
        sport: p.sport || "",
        bucket: p.bucket || p.year || "",
        code: p.code || "",
        key: p.key || ""
      }));
    }

    if (action === "publishPrvVaultStaticData") {
      return json_(publishPrvVaultStaticData_({
        code: p.code || "",
        fullSync: p.fullSync || p.full_sync || "",
        scope: p.scope || "",
        validate_public: p.validate_public || "",
        key: p.key || ""
      }));
    }

    if (action === "validatePrvVaultProduct") {
      return json_(validatePrvVaultProduct_({
        code: p.code || ""
      }));
    }

    if (action === "dispatchVisualProductTest") {
      return json_(dispatchVisualProductTest_({
        productName: p.productName || p.product_name || "",
        sport: p.sport || "",
        code: p.code || p.productCode || p.product_code || "",
        key: p.key || ""
      }));
    }

    if (action === "getVisualProductTestStatus") {
      return json_(getVisualProductTestStatus_({
        productName: p.productName || p.product_name || "",
        sport: p.sport || "",
        code: p.code || p.productCode || p.product_code || "",
        startedAt: p.startedAt || p.started_at || "",
        key: p.key || ""
      }));
    }

    if (action === "dispatchSentinelSelfTest") {
      return json_(dispatchSentinelSelfTest_({
        commandCenterUrl: p.commandCenterUrl || p.command_center_url || "",
        key: p.key || ""
      }));
    }

    if (action === "getSentinelSelfTestStatus") {
      return json_(getSentinelSelfTestStatus_({
        startedAt: p.startedAt || p.started_at || "",
        key: p.key || ""
      }));
    }

    if (action === "loadAgentMemory") {
      return json_(loadAgentMemory_({ key: p.key || "" }));
    }

    if (action === "runScheduledSourceWatch") {
      return json_(runScheduledSourceWatch_({
        mode: p.mode || "",
        key: p.key || ""
      }));
    }

    if (action === "runScheduledPrvSync") {
      return json_(runScheduledPrvSync_({
        key: p.key || ""
      }));
    }

    if (action === "runScheduledAgentSweep") {
      return json_(runScheduledAgentSweep_({
        mode: p.mode || "",
        key: p.key || "",
        maxAutoActions: p.maxAutoActions || p.max_auto_actions || ""
      }));
    }

    if (action === "installDailyAgentSweepTrigger") {
      return json_(installDailyAgentSweepTrigger_(p));
    }

    if (action === "testSentinelAlert") {
      return json_(testSentinelAlert_(p));
    }

    return json_({
      ok: false,
      error: "Unknown action",
      supported_actions: ["health", "sourceWatch", "runDeepBackendAudit", "prvSourceWatch", "previewPrvSource", "executePrvSourceImport", "publishPrvVaultStaticData", "validatePrvVaultProduct", "validateSourceProduct", "previewSourceImport", "findChecklistCenterSource", "executeSourceImport", "publishImportedChecklist", "dispatchVisualProductTest", "getVisualProductTestStatus", "dispatchSentinelSelfTest", "getSentinelSelfTestStatus", "loadAgentMemory", "saveAgentMemory", "runScheduledSourceWatch", "runScheduledPrvSync", "runScheduledAgentSweep", "installDailyAgentSweepTrigger", "testSentinelAlert"]
    });
  } catch (err) {
    return json_({
      ok: false,
      error: err && err.message ? err.message : String(err)
    });
  }
}

function requiresPostOnlyAction_(action) {
  const a = safeString_(action).trim();
  return [
    "executePrvSourceImport",
    "executeSourceImport",
    "publishImportedChecklist",
    "publishPrvVaultStaticData",
    "dispatchVisualProductTest",
    "getVisualProductTestStatus",
    "dispatchSentinelSelfTest",
    "getSentinelSelfTestStatus",
    "loadAgentMemory",
    "saveAgentMemory",
    "runScheduledSourceWatch",
    "runScheduledPrvSync",
    "runScheduledAgentSweep",
    "installDailyAgentSweepTrigger",
    "testSentinelAlert"
  ].indexOf(a) > -1;
}

function doPost(e) {
  const body = parseBody_(e);
  const action = safeString_(body.action).trim();

  try {
    if (action === "printRunAdminCapabilities") return json_(prlAdminCapabilities_(body));
    if (action === "publishPrintRunProject") return json_(prlPublish_(body));
    if (action === "printRunPublishStatus") return json_(prlStatus_(body));
    if (action === "publishMonitorStatus") return json_(publishMonitorStatus_(body));
    if (action === "health") return json_(buildHealthPayload_());

    if (action === "productManagerList") return json_(pmList_(body));
    if (action === "productManagerDetail") return json_(pmDetail_(body));
    if (action === "hermesReport") return json_(hermesReport_(body));
    if (action === "hermesLog") return json_(hermesLog_(body));

    if (action === "sourceWatch") return json_(runSourceWatch_(body.mode || ""));

    if (action === "runDeepBackendAudit") return json_(runDeepBackendAudit_(body));

    if (action === "prvSourceWatch") return json_(runPrvSourceWatch_(body.mode || "", body.sourceUrl || body.url || ""));

    if (action === "previewPrvSource") {
      return json_(previewPrvSource_(body));
    }

    if (action === "executePrvSourceImport") {
      return json_(executePrvSourceImport_(body));
    }

    if (action === "validateSourceProduct") {
      return json_(validateSourceProduct_(body));
    }

    if (action === "previewSourceImport") {
      return json_(previewSourceImport_(body));
    }

    if (action === "findChecklistCenterSource") {
      return json_(findChecklistCenterSource_(body));
    }

    if (action === "executeSourceImport") {
      return json_(executeSourceImport_(body));
    }

    if (action === "publishImportedChecklist") {
      return json_(publishImportedChecklist_(body));
    }

    if (action === "publishPrvVaultStaticData") {
      return json_(publishPrvVaultStaticData_(body));
    }

    if (action === "validatePrvVaultProduct") {
      return json_(validatePrvVaultProduct_(body));
    }

    if (action === "dispatchVisualProductTest") {
      return json_(dispatchVisualProductTest_(body));
    }

    if (action === "getVisualProductTestStatus") {
      return json_(getVisualProductTestStatus_(body));
    }

    if (action === "dispatchSentinelSelfTest") {
      return json_(dispatchSentinelSelfTest_(body));
    }

    if (action === "getSentinelSelfTestStatus") {
      return json_(getSentinelSelfTestStatus_(body));
    }

    if (action === "loadAgentMemory") {
      return json_(loadAgentMemory_(body));
    }

    if (action === "saveAgentMemory") {
      return json_(saveAgentMemory_(body));
    }

    if (action === "runScheduledSourceWatch") {
      return json_(runScheduledSourceWatch_(body));
    }

    if (action === "runScheduledPrvSync") {
      return json_(runScheduledPrvSync_(body));
    }

    if (action === "runScheduledAgentSweep") {
      return json_(runScheduledAgentSweep_(body));
    }

    if (action === "installDailyAgentSweepTrigger") {
      return json_(installDailyAgentSweepTrigger_(body));
    }

    if (action === "testSentinelAlert") {
      return json_(testSentinelAlert_(body));
    }

    return json_({
      ok: false,
      error: "Unknown action",
      supported_actions: ["sourceWatch", "runDeepBackendAudit", "prvSourceWatch", "previewPrvSource", "executePrvSourceImport", "publishPrvVaultStaticData", "validatePrvVaultProduct", "validateSourceProduct", "previewSourceImport", "findChecklistCenterSource", "executeSourceImport", "publishImportedChecklist", "dispatchVisualProductTest", "getVisualProductTestStatus", "dispatchSentinelSelfTest", "getSentinelSelfTestStatus", "loadAgentMemory", "saveAgentMemory", "runScheduledSourceWatch", "runScheduledPrvSync", "runScheduledAgentSweep", "installDailyAgentSweepTrigger", "testSentinelAlert"]
    });
  } catch (err) {
    return json_({
      ok: false,
      error: err && err.message ? err.message : String(err)
    });
  }
}

function buildHealthPayload_() {
  return {
    ok: true,
    service: "cm_command_center_operator",
    version: CM_OPERATOR_VERSION,
    mode: "review_only",
    supported_sports: CM_ALLOWED_SPORTS,
    sport_inference: getSportInferenceSelfTest_(),
    updated_at: new Date().toISOString()
  };
}

function previewSourceImport_(input) {
  const sourceUrl = safeString_(input && (input.sourceUrl || input.url)).trim();
  const requestedSport = normalize_(input && input.sport);

  if (!sourceUrl) {
    return {
      ok: false,
      error: "Missing sourceUrl"
    };
  }

  if (!/^https:\/\/www\.checklistcenter\.com\//i.test(sourceUrl)) {
    return {
      ok: false,
      error: "Only Checklistcenter URLs are supported in this preview."
    };
  }

  const html = fetchText_(sourceUrl);
  const title = extractPageTitle_(html) || normalizeTitleFromLink_(titleFromChecklistCenterHref_(sourceUrl));
  const sport = requestedSport || inferSport_(title + " " + sourceUrl);

  if (!isAllowedSport_(sport)) {
    return {
      ok: true,
      status: "ignored",
      title: title,
      sport: sport,
      source_url: sourceUrl,
      reason: "Unsupported sport. Preview import only supports baseball, football, basketball, hockey, and soccer."
    };
  }

  if (hasBlockedTerm_(title)) {
    return {
      ok: true,
      status: "ignored",
      title: title,
      sport: sport,
      source_url: sourceUrl,
      reason: "Blocked category term detected."
    };
  }

  const product = buildProductPreview_(title, sport, sourceUrl);
  const parsed = parseChecklistCenterArticle_(html, product);
  const catalog = readChecklistImportCatalog_(product);
  const identity = resolveChecklistImportIdentity_(product, catalog);
  if (identity.state === "uncertain") return {ok:false,status:"needs_review",source_url:sourceUrl,product:product,error:identity.reason};
  if (identity.match) product.code = identity.match.code;
  parsed.rows = parsed.rows.map(row => Object.assign({}, row, {code:product.code}));
  parsed.parallels = parsed.parallels.map(row => Object.assign({}, row, {code:product.code}));
  const sourceFingerprint = checklistImportFingerprint_(parsed.rows, parsed.parallels);
  const previewToken = hashSentinelAlertKey_(JSON.stringify([sourceUrl, product.sport, product.target_bucket, product.code, sourceFingerprint]));
  const previewOffset = Math.max(0, Math.floor(Number(input && input.previewOffset) || 0));

  return {
    ok: true,
    mode: "preview_only",
    status: parsed.rows.length ? "preview_ready" : "needs_review",
    identity_state: identity.state,
    preview_token: previewToken,
    source_fingerprint: sourceFingerprint,
    source_url: sourceUrl,
    product: product,
    row_count: parsed.rows.length,
    parallel_count: parsed.parallels.length,
    sections: parsed.sections,
    sample_rows: parsed.rows.slice(0, 10),
    sample_parallels: parsed.parallels.slice(0, 10),
    rows: parsed.rows.slice(previewOffset, previewOffset + 500),
    preview_page: {offset:previewOffset,next_offset:previewOffset+500<parsed.rows.length?previewOffset+500:null,total:parsed.rows.length},
    parallels: parsed.parallels.slice(0, 500),
    warnings: parsed.warnings,
    next_step: "Review preview counts and samples. Sheet write is intentionally not enabled yet."
  };
}

function findChecklistCenterSource_(input) {
  const title = safeString_(input && (input.title || input.product)).trim();
  const sport = normalize_(input && input.sport);

  if (!title) {
    return {
      ok: false,
      error: "Missing title"
    };
  }

  if (!isAllowedSport_(sport)) {
    return {
      ok: false,
      error: "Unsupported sport"
    };
  }

  const url = "https://www.checklistcenter.com/wp-json/wp/v2/search?per_page=10&search="
    + encodeURIComponent(title);
  const items = JSON.parse(fetchText_(url));
  const candidates = (Array.isArray(items) ? items : [])
    .map(function(item) {
      const sourceTitle = normalizeTitleFromLink_(item && item.title ? item.title : titleFromChecklistCenterHref_(item && item.url));
      const sourceUrl = absoluteChecklistCenterUrl_(item && item.url);
      const sourceSport = inferSport_(sourceTitle + " " + sourceUrl);

      return {
        title: sourceTitle,
        sport: sourceSport,
        source_url: sourceUrl,
        score: scoreSourceTitleMatch_(title, sourceTitle, sport, sourceSport)
      };
    })
    .filter(function(item) {
      return item.source_url &&
        item.sport === sport &&
        isProductChecklistHref_(item.source_url) &&
        !hasBlockedTerm_(item.title) &&
        item.score >= 80;
    })
    .sort(function(a, b) { return b.score - a.score; });

  if (!candidates.length) {
    return {
      ok: false,
      status: "not_found",
      title: title,
      sport: sport,
      error: "No matching Checklistcenter source page found."
    };
  }

  return {
    ok: true,
    status: "found",
    title: title,
    sport: sport,
    match: candidates[0],
    candidates: candidates.slice(0, 5)
  };
}

function scoreSourceTitleMatch_(targetTitle, sourceTitle, targetSport, sourceSport) {
  const targetNorm = normalize_(targetTitle);
  const sourceNorm = normalize_(sourceTitle);
  const targetLoose = looseProductKey_(targetTitle);
  const sourceLoose = looseProductKey_(sourceTitle);
  let score = targetSport === sourceSport ? 40 : 0;

  if (targetNorm === sourceNorm) score += 300;
  if (targetLoose && targetLoose === sourceLoose) score += 240;
  if (sourceNorm.includes(targetNorm)) score += 160;
  if (targetNorm.includes(sourceNorm) && sourceNorm.length > 10) score += 120;

  targetNorm.split(" ").filter(Boolean).forEach(function(token) {
    if (sourceNorm.includes(token)) score += 8;
  });

  return score;
}

function executeSourceImportBase_(input) {
  requireOperatorKey_(input && input.key);

  const preview = previewSourceImport_(input);
  if (!preview || !preview.ok) return preview;

  if (preview.status !== "preview_ready") {
    return {
      ok: false,
      status: preview.status || "not_ready",
      error: "Source import preview is not ready for write.",
      preview: preview
    };
  }

  if (!input.previewToken || input.previewToken !== preview.preview_token || input.targetCode !== preview.product.code) return {ok:false,status:"needs_review",error:"Checklist source or target changed. Preview again before writing."};

  const product = preview.product || {};
  const sport = normalize_(product.sport);
  const shouldPublish = shouldPublishAfterImport_(input && input.publish);
  const targetSpreadsheetId = getChecklistSpreadsheetId_(sport, product.target_bucket || product.year);
  if (!targetSpreadsheetId) {
    return {
      ok: false,
      error: "No target spreadsheet configured for " + sport + " " + (product.target_bucket || product.year || "")
    };
  }

  const ss = SpreadsheetApp.openById(targetSpreadsheetId);
  const productRow = productToSheetObject_(product);
  const fullParsed = parseFullSourceForWrite_(input.sourceUrl || input.url, sport);
  const rows = fullParsed.rows.map(row => Object.assign({}, row, {code:product.code}));
  const parallels = fullParsed.parallels.map(row => Object.assign({}, row, {code:product.code}));
  if (checklistImportFingerprint_(rows, parallels) !== preview.source_fingerprint) throw new Error("Checklist source changed after preview. No source rows were written.");
  const currentIdentity = resolveChecklistImportIdentity_(product, readChecklistImportCatalog_(product));
  if (currentIdentity.state === "uncertain" || (currentIdentity.match && currentIdentity.match.code !== product.code)) throw new Error("Checklist identity changed before write. Preview again.");

  upsertProducts_(ss, product.code, productRow);
  replaceRowsByCode_(ss, CM_CHECKLIST_ROWS_SHEET, product.code, rows, [
    "code", "sport", "section", "subset", "card_no", "player", "team", "tag"
  ]);
  replaceRowsByCode_(ss, CM_PARALLELS_SHEET, product.code, parallels, [
    "code", "sport", "applies_to_section", "applies_to_subset", "parallel_name", "serial_no"
  ]);

  const validation = validateWrittenProduct_(ss, product.code);

  const publishResult = shouldPublish
    ? publishChecklistAfterImport_(product, input && input.key)
    : {
      ok: false,
      skipped: true,
      reason: "Publish skipped for phased import. Run publishImportedChecklist next."
    };

  return {
    ok: true,
    status: publishResult && publishResult.ok ? "written_published_validated" : "written_publish_needs_review",
    mode: "sheet_write_publish_validate",
    source_url: input.sourceUrl || input.url || "",
    target_spreadsheet_id: targetSpreadsheetId,
    target_bucket: product.target_bucket || product.year || "",
    product: product,
    wrote: {
      products: 1,
      rows: rows.length,
      parallels: parallels.length
    },
    validation: validation,
    publish: publishResult,
    publish_next: getPublishRecommendation_(sport, product.target_bucket || product.year),
    next_step: publishResult && publishResult.ok
      ? "Published and validated. Open Checklist Vault and ChatBot test links for final human review."
      : "Sheet write succeeded, but publish/live validation needs review.",
    updated_at: new Date().toISOString()
  };
}

function shouldPublishAfterImport_(value) {
  const raw = safeString_(value).trim().toLowerCase();
  return !(raw === "0" || raw === "false" || raw === "no" || raw === "skip");
}

function runSourceWatch_(mode) {
  const auditMode = normalizeSourceWatchMode_(mode);
  const indexRows = fetchChecklistIndex_(auditMode);
  const sourceItems = fetchRecentChecklistCenterItems_();

  const results = sourceItems.map(function(item) {
    return classifySourceItem_(item, indexRows);
  });

  const summary = results.reduce(function(out, item) {
    out[item.status] = (out[item.status] || 0) + 1;
    return out;
  }, {});

  return {
    ok: true,
    mode: auditMode,
    coverage_source: auditMode === "quick_json" ? "public_json" : "google_sheets",
    source: "checklistcenter",
    source_url: CM_CHECKLISTCENTER_HOME,
    fetched_count: sourceItems.length,
    supported_count: results.filter(function(r) { return r.status !== "ignored"; }).length,
    summary: summary,
    items: results,
    next_step: auditMode === "quick_json"
      ? "Quick JSON review is for daily triage. Use Deep Sheets Audit before any approved sheet write."
      : "Deep Sheets Audit checks source Google Sheets. Missing or needs_review items should become approval tasks before any sheet write.",
    updated_at: new Date().toISOString()
  };
}

function runDeepBackendAudit_(input) {
  const startedAt = new Date();
  const sourceRows = fetchChecklistSourceRows_();
  const publicRows = fetchChecklistPublicJsonRows_();
  const issues = [];
  const stats = {
    sheet_products: sourceRows.length,
    public_products: publicRows.length,
    duplicate_codes: 0,
    missing_public_json: 0,
    stale_public_json: 0,
    empty_sheet_products: 0,
    missing_required_fields: 0,
    public_without_source: 0,
    warnings: 0,
    errors: 0
  };

  const sourceByKey = {};
  const publicByKey = {};
  const sourceCodeBuckets = {};

  sourceRows.forEach(function(row) {
    const sport = normalize_(row.sport || "");
    const code = safeString_(row.Code || row.code || "").trim();
    const key = sport + "|" + code;
    if (!sport || !code) return;

    if (!sourceByKey[key]) sourceByKey[key] = [];
    sourceByKey[key].push(row);

    const codeKey = sport + "|" + code;
    if (!sourceCodeBuckets[codeKey]) sourceCodeBuckets[codeKey] = [];
    sourceCodeBuckets[codeKey].push(row);
  });

  publicRows.forEach(function(row) {
    const sport = normalize_(row.sport || "");
    const code = safeString_(row.Code || row.code || "").trim();
    if (!sport || !code) return;
    publicByKey[sport + "|" + code] = row;
  });

  Object.keys(sourceCodeBuckets).forEach(function(key) {
    const rows = sourceCodeBuckets[key] || [];
    if (rows.length < 2) return;
    stats.duplicate_codes += 1;
    pushBackendAuditIssue_(issues, {
      type: "duplicate_product_code",
      severity: "high",
      status: "needs_admin",
      product: rows[0].DisplayName || rows[0].displayName || rows[0].Code || "",
      sport: rows[0].sport || "",
      code: rows[0].Code || "",
      bucket: rows.map(function(row) { return row.source_key || row.year || ""; }).filter(Boolean).join(", "),
      title: "Duplicate product code in source Sheets",
      detail: "The same product code appears " + rows.length + " times in source Google Sheets. This can confuse JSON publish and search.",
      recommended_action: "Review duplicate Product rows and keep one source-of-truth row before publishing."
    });
  });

  sourceRows.forEach(function(row) {
    const sport = normalize_(row.sport || "");
    const code = safeString_(row.Code || row.code || "").trim();
    const key = sport + "|" + code;
    if (!sport || !code) return;

    const displayName = safeString_(row.DisplayName || row.displayName || "").trim();
    const publicRow = publicByKey[key] || null;
    const sourceRowCount = Number(row.row_count || 0);
    const sourceParallelCount = Number(row.parallel_count || 0);
    const publicRowCount = publicRow ? Number(publicRow.row_count || 0) : 0;
    const publicParallelCount = publicRow ? Number(publicRow.parallel_count || 0) : 0;

    const missingFields = [];
    if (!displayName) missingFields.push("DisplayName");
    if (!row.year) missingFields.push("Year");
    if (!sport) missingFields.push("Sport");
    if (!safeString_(row.Keywords || row.keywords || "").trim()) missingFields.push("Keywords");

    if (missingFields.length) {
      stats.missing_required_fields += 1;
      pushBackendAuditIssue_(issues, {
        type: "missing_product_metadata",
        severity: missingFields.indexOf("DisplayName") > -1 ? "high" : "medium",
        status: "needs_admin",
        product: displayName || code,
        sport: sport,
        code: code,
        bucket: row.source_key || row.year || "",
        title: "Product row needs metadata",
        detail: "Missing: " + missingFields.join(", ") + ". Search and routing quality may suffer.",
        recommended_action: "Fill missing metadata in the Products tab, then publish the affected checklist JSON."
      });
    }

    if (sourceRowCount === 0) {
      stats.empty_sheet_products += 1;
      if (publicRow && publicRow.status === "empty") {
        pushBackendAuditIssue_(issues, {
          type: "product_has_no_checklist_rows",
          severity: "low",
          status: "known_empty",
          product: displayName || code,
          sport: sport,
          code: code,
          bucket: row.source_key || row.year || "",
          title: "Product is a known-empty published shell",
          detail: "The Products tab has this product with 0 ChecklistRows, and the public index publishes it as an intentional empty shell (status 'empty').",
          recommended_action: "No import needed. This is an intentional published shell; it is reachable by direct link and shows 'Data unavailable'."
        });
      } else {
        pushBackendAuditIssue_(issues, {
          type: "product_has_no_checklist_rows",
          severity: "medium",
          status: "needs_admin",
          product: displayName || code,
          sport: sport,
          code: code,
          bucket: row.source_key || row.year || "",
          title: "Product has no checklist rows",
          detail: "The Products tab has this product, but ChecklistRows has 0 rows for the code.",
          recommended_action: "Add checklist rows or confirm this is a shell product that should stay unpublished."
        });
      }
    }

    if (!publicRow) {
      stats.missing_public_json += 1;
      pushBackendAuditIssue_(issues, {
        type: "missing_public_json",
        severity: "high",
        status: "needs_admin",
        product: displayName || code,
        sport: sport,
        code: code,
        bucket: row.source_key || row.year || "",
        title: "Source product missing from public JSON",
        detail: "Google Sheets has " + sourceRowCount + " checklist rows and " + sourceParallelCount + " parallels, but public JSON index does not list this product.",
        recommended_action: "Run the product/year publish function, rebuild checklist index if this is new, then validate CV and ChatBot."
      });
      return;
    }

    if (publicRowCount < sourceRowCount || publicParallelCount < sourceParallelCount) {
      stats.stale_public_json += 1;
      pushBackendAuditIssue_(issues, {
        type: "stale_public_json",
        severity: "high",
        status: "pending_public_validation",
        product: displayName || publicRow.DisplayName || code,
        sport: sport,
        code: code,
        bucket: row.source_key || row.year || "",
        title: "Public JSON appears stale",
        detail: "Sheets show " + sourceRowCount + " rows / " + sourceParallelCount + " parallels. Public JSON index shows " + publicRowCount + " rows / " + publicParallelCount + " parallels.",
        recommended_action: "Publish the product/year JSON and let Sentinel recheck public validation.",
        expected_row_count: sourceRowCount,
        expected_parallel_count: sourceParallelCount,
        public_row_count: publicRowCount,
        public_parallel_count: publicParallelCount
      });
    }

    if (sourceRowCount > 100 && sourceParallelCount === 0) {
      pushBackendAuditIssue_(issues, {
        type: "missing_or_unparsed_parallels",
        severity: "low",
        status: "needs_admin",
        product: displayName || code,
        sport: sport,
        code: code,
        bucket: row.source_key || row.year || "",
        title: "Large checklist has no parallels",
        detail: "This can be valid, but it is worth review for modern products.",
        recommended_action: "Confirm the source has no parallels. If it does, import or add them before publish."
      });
    }
  });

  Object.keys(publicByKey).forEach(function(key) {
    if (sourceByKey[key]) return;
    const row = publicByKey[key] || {};
    stats.public_without_source += 1;
    pushBackendAuditIssue_(issues, {
      type: "public_json_without_source_product",
      severity: "medium",
      status: "needs_admin",
      product: row.DisplayName || row.displayName || row.Code || "",
      sport: row.sport || "",
      code: row.Code || row.code || "",
      bucket: row.year || "",
      title: "Public JSON product not found in source Sheets",
      detail: "The public checklist index has this product, but the configured source Google Sheets did not return a matching Product row.",
      recommended_action: "Confirm the source sheet mapping and product code. Do not delete public data until the source-of-truth row is found."
    });
  });

  issues.forEach(function(issue) {
    if (issue.severity === "high") stats.errors += 1;
    else stats.warnings += 1;
  });
  issues.sort(compareBackendAuditIssues_);

  const durationMs = new Date().getTime() - startedAt.getTime();
  return {
    ok: true,
    status: issues.length ? "needs_review" : "validated",
    mode: "deep_backend_audit",
    read_only: true,
    coverage_source: "google_sheets_vs_public_json",
    summary: stats,
    issue_count: issues.length,
    issues: issues.slice(0, 150),
    next_step: issues.length
      ? "Review audit issues in the Agent Action Queue. Safe publish-validation items can be handled by Run Agent Cycle; metadata or duplicate issues need admin review."
      : "No backend source-vs-public JSON issues found.",
    duration_ms: durationMs,
    updated_at: new Date().toISOString()
  };
}

function compareBackendAuditIssues_(a, b) {
  function score(issue) {
    issue = issue || {};
    const severity = safeString_(issue.severity).trim().toLowerCase();
    const type = safeString_(issue.type).trim().toLowerCase();
    let out = 0;
    if (severity === "high") out += 1000;
    else if (severity === "medium") out += 500;
    else if (severity === "low") out += 100;

    if (type === "missing_public_json") out += 300;
    if (type === "stale_public_json") out += 260;
    if (type === "duplicate_product_code") out += 240;
    if (type === "missing_product_metadata") out += 80;
    if (type === "missing_or_unparsed_parallels") out -= 120;

    const rows = Number(issue.expected_row_count || issue.expectedRowCount || 0);
    out += Math.min(100, Math.floor(rows / 100));
    return out;
  }

  return score(b) - score(a);
}

function pushBackendAuditIssue_(issues, input) {
  issues.push({
    id: [
      "backend_audit",
      normalize_(input.type || "issue"),
      normalize_(input.sport || ""),
      safeString_(input.code || "").trim() || normalize_(input.product || "")
    ].filter(Boolean).join("|"),
    type: input.type || "backend_data_issue",
    target_tool: "checklist",
    discovery_source: "deep_backend_audit",
    status: input.status || "needs_admin",
    severity: input.severity || "medium",
    title: input.title || "Backend data issue",
    product: input.product || "",
    matched_name: input.product || "",
    sport: input.sport || "",
    code: input.code || "",
    matched_code: input.code || "",
    bucket: input.bucket || "",
    detail: input.detail || "",
    reason: input.detail || "",
    recommended_action: input.recommended_action || "Review and fix the source data, then publish and validate.",
    expected_row_count: Number(input.expected_row_count || 0),
    expected_parallel_count: Number(input.expected_parallel_count || 0),
    public_row_count: Number(input.public_row_count || 0),
    public_parallel_count: Number(input.public_parallel_count || 0),
    source_url: "",
    url: ""
  });
}

function runPrvSourceWatch_(mode, sourceUrl) {
  const auditMode = normalizeSourceWatchMode_(mode || "quick_json");
  const vaultRows = fetchVaultPublicIndexRows_();
  const directItem = buildPrvSourceWatchItemFromUrl_(sourceUrl);
  const archiveItems = fetchRecentSlabSquatchItems_();
  const sourceItems = mergeSourceItems_((directItem ? [directItem] : []).concat(archiveItems));

  const budget = {remaining:8};
  const results = sourceItems.map(function(item) {
    return reviewPrvSourceCoverage_(classifyPrvSourceItem_(item, vaultRows), vaultRows, budget);
  });
  PropertiesService.getScriptProperties().setProperty("CM_SLABSQUATCH_ARCHIVE_OFFSET_V1", String(archiveItems.scan_coverage.next_offset));

  const summary = results.reduce(function(out, item) {
    out[item.status] = (out[item.status] || 0) + 1;
    return out;
  }, {});

  return {
    ok: true,
    mode: auditMode,
    coverage_source: "public_vault_json",
    source: "slabsquatch",
    archive_scan: archiveItems.scan_coverage,
    source_url: sourceUrl || "https://substack.com/@slabsquatch",
    requested_source_url: sourceUrl || "",
    fetched_count: sourceItems.length,
    supported_count: results.filter(function(r) { return r.status !== "ignored"; }).length,
    summary: summary,
    items: results,
    next_step: "Review SlabSquatch posts against Print Run Vault. Missing or possible_update items should become PRV review tasks before any sheet write.",
    updated_at: new Date().toISOString()
  };
}

function previewPrvSource_(input) {
  const sourceUrl = safeString_(input && (input.sourceUrl || input.url)).trim();
  const requestedSport = normalize_(input && input.sport);

  if (!sourceUrl) {
    return {
      ok: false,
      error: "Missing sourceUrl"
    };
  }

  if (!/^https:\/\/slabsquatch\.substack\.com\/p\//i.test(sourceUrl)) {
    return {
      ok: false,
      error: "Only SlabSquatch Substack post URLs are supported in PRV preview."
    };
  }

  const html = fetchText_(sourceUrl);
  const title = extractSubstackPostTitle_(html) || extractPageTitle_(html) || titleFromSubstackUrl_(sourceUrl);
  const productName = normalizePrvSourceTitle_(title);
  const tagText = extractSubstackPostTagTextFromHtml_(html);
  const sport = requestedSport || inferSport_(productName + " " + tagText + " " + sourceUrl);

  if (!isAllowedSport_(sport)) {
    return {
      ok: true,
      status: "ignored",
      title: productName,
      sport: sport,
      source_url: sourceUrl,
      reason: "Unsupported sport."
    };
  }

  if (hasBlockedTerm_(productName)) {
    return {
      ok: true,
      status: "ignored",
      title: productName,
      sport: sport,
      source_url: sourceUrl,
      reason: "Blocked category term detected."
    };
  }

  const bodyHtml = extractSubstackBodyHtml_(html);
  const rows = parseSlabSquatchPrintRunRows_(bodyHtml, sourceUrl);
  const productNames = splitPrvProductTitles_(productName, sport);
  const products = productNames.map(function(name) {
    return buildPrvProductPreview_(name, sport, sourceUrl);
  });
  const product = products[0] || buildPrvProductPreview_(productName, sport, sourceUrl);
  const paywalled = isSubstackPostPaywalled_(html, bodyHtml);
  let review={state:"blocked",coverage:{state:"unverified",reason:"Select a single parsed product before writing."}};
  if(rows.length && products.length===1){try{review=reviewPrvImportPreview_(product,rows,sourceUrl,paywalled);}catch(err){review={state:"blocked",coverage:{state:"unverified",reason:err.message || String(err)}};}}

  return {
    ok: true,
    mode: "prv_preview_only",
    status: review.state==="already_covered" ? "already_covered" : review.state==="ready" ? "preview_ready" : "needs_review",
    coverage_review:review.coverage,
    identity_state:review.identity_state || "unverified",
    source_fingerprint:review.fingerprint || "",
    preview_token:review.token || "",
    source_url: sourceUrl,
    product: product,
    products: products,
    multi_product: products.length > 1,
    row_count: rows.length,
    rows: rows.slice(0, 200),
    sample_rows: rows.slice(0, 12),
    warnings: paywalled ? ["Restricted source content cannot be imported."] : rows.length
      ? []
      : [paywalled
        ? "Source post appears paid/locked. Public HTML does not expose writable print-run rows."
        : "No print-run rows were parsed from the source post."],
    next_step: review.coverage.reason
  };
}

function buildPrvSourceWatchItemFromUrl_(sourceUrl) {
  const url = safeString_(sourceUrl).trim();
  if (!url) return null;
  if (!/^https:\/\/slabsquatch\.substack\.com\/p\//i.test(url)) return null;

  try {
    const html = fetchText_(url);
    const title = extractSubstackPostTitle_(html) || extractPageTitle_(html) || titleFromSubstackUrl_(url);
    const productName = normalizePrvSourceTitle_(title);
    const tagText = extractSubstackPostTagTextFromHtml_(html);
    const sport = inferSport_(productName + " " + tagText + " " + url);

    return {
      title: productName,
      raw_title: title,
      sport: sport,
      url: url,
      source_url: url,
      source_text: tagText,
      discovery_source: "slabsquatch_direct_url",
      target_tool: "prv"
    };
  } catch (err) {
    return {
      title: normalizePrvSourceTitle_(titleFromSubstackUrl_(url)),
      raw_title: titleFromSubstackUrl_(url),
      sport: inferSport_(url),
      url: url,
      source_url: url,
      source_text: err && err.message ? err.message : String(err),
      discovery_source: "slabsquatch_direct_url",
      target_tool: "prv"
    };
  }
}

function executePrvSourceImportBase_(input) {
  requireOperatorKey_(input && input.key);

  const preview = previewPrvSource_(input);
  if (!preview || !preview.ok) return preview;

  if (preview.status !== "preview_ready") {
    return {
      ok: false,
      status: preview.status || "not_ready",
      error: "PRV source preview is not ready for write.",
      preview: preview
    };
  }

  const product = preview.product || {};
  const rows = Array.isArray(preview.rows) ? preview.rows : [];
  if (!product.code || !product.display_name || !rows.length) {
    return {
      ok: false,
      status: "not_ready",
      error: "Missing PRV product metadata or print-run rows.",
      preview: preview
    };
  }

  const ss = SpreadsheetApp.openById(getVaultSpreadsheetId_());
  upsertPrvIndex_(ss, product);
  replaceRowsByCode_(ss, CM_PRODUCTS_SHEET, product.code, rows.map(function(row) {
    return prvRowToSheetObject_(product, row);
  }), [
    "code", "display_name", "keywords", "year", "sport", "manufacturer", "product", "setType", "setLine", "printRun", "serial", "subSetSize", "notes", "cmURL"
  ]);

  const validation = validateWrittenPrvProduct_(ss, product.code);

  return {
    ok: true,
    status: validation.ok ? "written_needs_publish" : "written_needs_review",
    mode: "prv_sheet_write_review_only",
    source_url: input.sourceUrl || input.url || "",
    target_spreadsheet_id: getVaultSpreadsheetId_(),
    product: product,
    wrote: {
      index: 1,
      rows: rows.length
    },
    validation: validation,
    publish: {
      ok: false,
      skipped: true,
      reason: "PRV JSON publish is intentionally not wired to this preview write yet. Run publishVaultStaticDataToGitHub after review."
    },
    next_step: "PRV Google Sheet was updated for this product only. Review the Products rows, then run publishVaultStaticDataToGitHub when ready.",
    updated_at: new Date().toISOString()
  };
}

function getVaultSpreadsheetId_() {
  const configured = PropertiesService.getScriptProperties().getProperty(CM_VAULT_SPREADSHEET_ID_PROPERTY);
  return safeString_(configured || CM_VAULT_SPREADSHEET_ID_FALLBACK).trim();
}

function upsertPrvIndexBase_(ss, product) {
  const sh = ensureSheetWithHeaders_(ss, CM_PRV_INDEX_SHEET, [
    "code", "display_name", "year", "sport", "manufacturer", "product", "keywords", "cmURL"
  ]);
  const headers = getHeaders_(sh);
  const obj = {
    code: product.code || "",
    display_name: product.display_name || "",
    displayname: product.display_name || "",
    year: product.year || "",
    sport: product.sport || "",
    manufacturer: product.manufacturer || "",
    product: product.product || "",
    keywords: product.keywords || buildPrvKeywordString_(product),
    cmURL: product.source_url || "",
    cmurl: product.source_url || ""
  };
  const rowValues = headers.map(function(header) {
    return safeString_(objectValueForHeader_(obj, header));
  });
  const values = sh.getDataRange().getValues();
  let rowIndex = -1;

  for (let i = 1; i < values.length; i++) {
    if (safeString_(values[i][0]).trim() === product.code) {
      rowIndex = i + 1;
      break;
    }
  }

  if (rowIndex > -1) {
    sh.getRange(rowIndex, 1, 1, rowValues.length).setNumberFormat("@");
    sh.getRange(rowIndex, 1, 1, rowValues.length).setValues([rowValues]);
  } else {
    sh.appendRow(rowValues);
  }
}

function prvRowToSheetObject_(product, row) {
  return {
    code: product.code || "",
    display_name: product.display_name || "",
    displayname: product.display_name || "",
    keywords: product.keywords || buildPrvKeywordString_(product),
    year: product.year || "",
    sport: titleCase_(product.sport || ""),
    manufacturer: product.manufacturer || "",
    product: product.product || "",
    setType: row.setType || "",
    settype: row.setType || "",
    setLine: row.setLine || "",
    setline: row.setLine || "",
    printRun: row.printRun || "",
    printrun: row.printRun || "",
    serial: row.serial || "",
    subSetSize: row.subSetSize || "",
    subsetsize: row.subSetSize || "",
    notes: row.notes || "",
    cmURL: row.cmURL || "",
    cmurl: row.cmURL || ""
  };
}

function validateWrittenPrvProduct_(ss, code) {
  const indexCount = countRowsByFirstColumn_(ss.getSheetByName(CM_PRV_INDEX_SHEET), code);
  const rowCount = countRowsByFirstColumn_(ss.getSheetByName(CM_PRODUCTS_SHEET), code);

  return {
    index_rows: indexCount,
    product_rows: rowCount,
    ok: indexCount === 1 && rowCount > 0
  };
}

function buildPrvKeywordString_(product) {
  const name = safeString_(product && product.display_name);
  const year = safeString_(product && product.year);
  const manufacturer = safeString_(product && product.manufacturer);
  const line = safeString_(product && product.product);
  const sport = titleCase_(product && product.sport);
  const shortYear = year.match(/^\d{4}$/) ? year.slice(2) : "";
  const sportAlias = sport === "Football" ? "NFL" :
    sport === "Baseball" ? "MLB" :
    sport === "Basketball" ? "NBA" :
    sport === "Hockey" ? "NHL" : sport;

  return [
    name,
    [year, manufacturer, line, sport].filter(Boolean).join(" "),
    [year, manufacturer, line, sportAlias].filter(Boolean).join(" "),
    [year, line, sport].filter(Boolean).join(" "),
    [year, line, sportAlias].filter(Boolean).join(" "),
    [shortYear, manufacturer, line, sport].filter(Boolean).join(" "),
    [shortYear, manufacturer, line, sportAlias].filter(Boolean).join(" "),
    [manufacturer, line, sport].filter(Boolean).join(" "),
    [manufacturer, line, sportAlias].filter(Boolean).join(" "),
    [line, sport].filter(Boolean).join(" "),
    [line, sportAlias].filter(Boolean).join(" "),
    name + " print run",
    name + " production",
    name + " odds",
    name + " PRV",
    name + " checklist",
    [manufacturer, line, "checklist"].filter(Boolean).join(" ")
  ].filter(Boolean).join(" ");
}

function extractSubstackBodyHtml_(html) {
  const raw = safeString_(html);
  const preloadPost = extractSubstackPreloadPost_(raw);

  if (preloadPost && typeof preloadPost.body_html === "string" && preloadPost.body_html) {
    return preloadPost.body_html;
  }

  const patterns = [
    /\\"body_html\\":\\"([\s\S]*?)\\",\\"truncated_body_text\\"/,
    /"body_html":"([\s\S]*?)","truncated_body_text"/
  ];
  let match = null;

  for (let i = 0; i < patterns.length; i++) {
    match = raw.match(patterns[i]);
    if (match) break;
  }

  if (!match) {
    const marker = raw.search(/Part\\?u003c?\/?strong\\?u003e?:?\s*(?:The\s*)?Print\s*Runs|Part\s*\d+:\s*(?:The\s*)?Print\s*Runs/i);
    if (marker < 0) return "";

    const tail = raw.slice(marker, marker + 30000);
    return tail
      .replace(/\\"/g, "\"")
      .replace(/\\n/g, "\n")
      .replace(/\\u003c/g, "<")
      .replace(/\\u003e/g, ">")
      .replace(/\\u0026/g, "&");
  }

  try {
    return JSON.parse("\"" + match[1] + "\"");
  } catch (err) {
    return match[1]
      .replace(/\\"/g, "\"")
      .replace(/\\n/g, "\n")
      .replace(/\\u003c/g, "<")
      .replace(/\\u003e/g, ">")
      .replace(/\\u0026/g, "&");
  }
}

function extractSubstackPreloadPost_(html) {
  const raw = safeString_(html);
  const preloadMatch = raw.match(/window\._preloads\s*=\s*JSON\.parse\("([\s\S]*?)"\)\s*<\/script>/i);
  if (!preloadMatch || !preloadMatch[1]) return null;

  try {
    const preloads = JSON.parse(JSON.parse("\"" + preloadMatch[1] + "\""));
    return preloads && (preloads.post || preloads.postData && preloads.postData.post) || null;
  } catch (err) {
    return null;
  }
}

function extractSubstackPostTagTextFromHtml_(html) {
  const post = extractSubstackPreloadPost_(html);
  return getSubstackPostTagText_(post);
}

function extractSubstackPostTitle_(html) {
  const raw = safeString_(html);
  const og = raw.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ||
    raw.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i);
  if (og && og[1]) return cleanProductTitle_(og[1]);

  const jsonLd = raw.match(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/i);
  if (jsonLd && jsonLd[1]) {
    try {
      const parsed = JSON.parse(stripHtml_(jsonLd[1]));
      if (parsed && parsed.headline) return cleanProductTitle_(parsed.headline);
    } catch (err) {}
  }

  const postH1 = raw.match(/<h1[^>]+class=["'][^"']*post-title[^"']*["'][^>]*>([\s\S]*?)<\/h1>/i);
  if (postH1 && postH1[1]) return cleanProductTitle_(stripHtml_(postH1[1]));

  return "";
}

function isSubstackPostPaywalled_(html, bodyHtml) {
  const raw = safeString_(html);
  const body = safeString_(bodyHtml);
  return /"audience"\s*:\s*"only_paid"/i.test(raw) ||
    /data-testid=["']paywall["']/i.test(raw) ||
    /class=["'][^"']*paywall/i.test(raw) ||
    /subscription-widget/i.test(body) && !/~\s*[\d,]+\s*ea/i.test(body);
}

function parseSlabSquatchPrintRunRows_(bodyHtml, sourceUrl) {
  const rows = [];
  const sectionBlocks = [];
  const html = decodeEntities_(safeString_(bodyHtml));
  const marker = html.search(/Part\s*\d+:\s*(?:The\s*)?Print\s*Runs/i);
  const target = marker > -1 ? html.slice(marker) : html;
  const directParagraphRe = /<p>\s*(?:<strong>)?([^<]*?):\s*~\s*([\d,]+)\s*ea(?:<\/strong>)?\s*<\/p>/gi;
  const re = /<p>\s*(?:<strong>)?([\s\S]*?):\s*(?:<\/strong>)?\s*<\/p>\s*<ul>([\s\S]*?)<\/ul>/gi;
  let match;

  while ((match = directParagraphRe.exec(target)) !== null) {
    const heading = stripHtml_(match[1]).replace(/:$/, "").trim();
    const setType = normalizePrvSetType_(heading);
    const parsed = parseSlabSquatchPrintRunLine_("~" + match[2] + " ea", heading, setType, sourceUrl);
    if (parsed) rows.push(parsed);
  }

  while ((match = re.exec(target)) !== null) {
    sectionBlocks.push({
      heading: stripHtml_(match[1]),
      listHtml: match[2]
    });
  }

  sectionBlocks.forEach(function(block) {
    const setType = normalizePrvSetType_(block.heading);
    const items = extractListTextItems_(block.listHtml);

    items.forEach(function(text) {
      const parsed = parseSlabSquatchPrintRunLine_(text, block.heading, setType, sourceUrl);
      if (parsed) rows.push(parsed);
    });
  });

  extractSlabSquatchPrintRunTextLines_(target).forEach(function(item) {
    const parsed = parseSlabSquatchPrintRunLine_(item.text, item.heading, item.setType, sourceUrl);
    if (parsed) rows.push(parsed);
  });

  return inferMissingPrvSubsetSizes_(dedupePrvRows_(rows));
}

function extractSlabSquatchPrintRunTextLines_(html) {
  const lines = htmlToLines_(html);
  const out = [];
  let heading = "";

  lines.forEach(function(line) {
    const text = safeString_(line).replace(/\s+/g, " ").trim();
    if (!text) return;

    if (isLikelyPrvSectionHeading_(text)) {
      heading = text.replace(/:$/, "").trim();
      return;
    }

    if (!hasPrvPrintRunSignal_(text)) return;
    out.push({
      text: text,
      heading: heading,
      setType: normalizePrvSetType_(heading || text)
    });
  });

  return out;
}

function extractListTextItems_(html) {
  const out = [];
  const re = /<li[^>]*>([\s\S]*?)<\/li>/gi;
  let match;

  while ((match = re.exec(safeString_(html))) !== null) {
    const text = stripHtml_(match[1])
      .replace(/\s+/g, " ")
      .trim();
    if (text) out.push(text);
  }

  return out;
}

function parseSlabSquatchPrintRunLine_(line, heading, setType, sourceUrl) {
  const text = safeString_(line).replace(/\s+/g, " ").trim();
  if (!text) return null;

  const runMatch = findPrvPrintRunMatch_(text);
  if (!runMatch) return null;

  const cardListMatch = text.match(/\((\d+)\s*card\s*CL\)/i) ||
    safeString_(heading).match(/\((\d+)\s*card\s*CL\)/i);
  let setLine = text
    .replace(/\s*[-:]\s*~\s*[\d,]+\s*ea.*$/i, "")
    .replace(/^~\s*[\d,]+\s*ea.*$/i, "")
    .replace(/\b(?:print\s*run|pr|production|numbered\s*to|limited\s*to|limited|copies|copy|made)\b\s*[:\-]?\s*~?\s*[\d,]+(?:\s*(?:ea|each|copies|copy|cards?))?/ig, "")
    .replace(/\s*[-–—]\s*~?\s*[\d,]+\s*(?:ea|each|copies|copy|cards?)\b.*$/i, "")
    .replace(/\s*[-–—]\s*(?:print\s*run|pr)\s*[:\-]?\s*~?\s*[\d,]+.*$/i, "")
    .replace(/\s*#?\s*\/\s*[\d,]+\b/g, "")
    .replace(/\(\d+\s*card\s*CL\)/i, "")
    .replace(/\s{2,}/g, " ")
    .replace(/\s*[-–—:]\s*$/g, "")
    .trim();

  if (/^~\s*[\d,]+$/.test(setLine)) setLine = "";
  if (!setLine) setLine = safeString_(heading).replace(/\(\d+\s*card\s*CL\)/i, "").replace(/:$/, "").trim();

  return {
    setType: setType,
    setLine: setLine,
    printRun: Number(runMatch.value.replace(/,/g, "")),
    serial: "",
    subSetSize: cardListMatch ? Number(cardListMatch[1]) : "",
    notes: "Source: SlabSquatch. Review before PRV write. " + sourceUrl,
    cmURL: sourceUrl
  };
}

function findPrvPrintRunMatch_(text) {
  const raw = safeString_(text);
  const patterns = [
    /~\s*([\d,]+)\b/i,
    /~\s*([\d,]+)\s*(?:ea|each)\b/i,
    /\b(?:print\s*run|pr|production|produced|limited\s*to|numbered\s*to)\b\s*[:\-]?\s*~?\s*([\d,]+)\b/i,
    /\b~?\s*([\d,]+)\s*(?:copies|copy|made)\b/i,
    /#?\s*\/\s*([\d,]{2,6})\b/i
  ];

  for (let i = 0; i < patterns.length; i++) {
    const match = raw.match(patterns[i]);
    if (match && match[1]) {
      const value = match[1].replace(/,/g, "");
      const number = Number(value);
      if (number > 0) return { value: match[1], index: match.index || 0 };
    }
  }

  return null;
}

function hasPrvPrintRunSignal_(text) {
  const raw = safeString_(text);
  return /~\s*[\d,]+\s*(?:ea|each)\b/i.test(raw) ||
    /^~\s*[\d,]+\b/i.test(raw) ||
    /\b(?:print\s*run|pr|production|produced|limited\s*to|numbered\s*to)\b\s*[:\-]?\s*~?\s*[\d,]+\b/i.test(raw) ||
    /\b~?\s*[\d,]+\s*(?:copies|copy|made)\b/i.test(raw) ||
    /#?\s*\/\s*[\d,]{2,6}\b/i.test(raw);
}

function isLikelyPrvSectionHeading_(text) {
  const raw = safeString_(text).trim();
  if (!raw || raw.length > 90) return false;
  if (hasPrvPrintRunSignal_(raw)) return false;
  return /\b(base|parallel|parallels|auto|autos|autographs?|insert|inserts|short\s*print|ssp|case\s*hit)\b/i.test(raw) ||
    /\(\d+\s*card\s*CL\)/i.test(raw);
}

function dedupePrvRows_(rows) {
  const seen = {};
  return (rows || []).filter(function(row) {
    const key = [
      normalize_(row && row.setType || ""),
      normalize_(row && row.setLine || ""),
      Number(row && row.printRun || 0),
      Number(row && row.subSetSize || 0)
    ].join("|");
    if (seen[key]) return false;
    seen[key] = true;
    return true;
  });
}

function inferMissingPrvSubsetSizes_(rows) {
  const sizeByBaseLine = {};

  (rows || []).forEach(function(row) {
    const size = Number(row && row.subSetSize || 0);
    if (!row || !row.setLine || !size) return;

    const baseKey = normalizePrvSetLineBase_(row.setLine);
    if (!baseKey) return;
    if (!sizeByBaseLine[baseKey]) sizeByBaseLine[baseKey] = size;
  });

  return (rows || []).map(function(row) {
    if (!row || row.subSetSize) return row;

    const baseKey = normalizePrvSetLineBase_(row.setLine);
    const inferredSize = baseKey ? sizeByBaseLine[baseKey] : 0;
    if (!inferredSize) return row;

    const out = shallowClone_(row);
    out.subSetSize = inferredSize;
    out.notes = safeString_(out.notes)
      + " Inferred CL " + inferredSize + " from matching base set name.";
    return out;
  });
}

function normalizePrvSetLineBase_(value) {
  return normalize_(value)
    .replace(/\b(refractors?|shimmers?|xfractors?|x fractors?|prisms?|silver|gold|blue|green|purple|orange|red|black|pink|aqua|atomic|mojo|wave|ice|speckle|sparkle|parallel|parallels)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizePrvSetType_(heading) {
  const h = normalize_(heading);
  if (h.indexOf("auto") > -1) return "Auto";
  if (h.indexOf("insert") > -1) return "Insert";
  if (h.indexOf("parallel") > -1) return "Parallel";
  if (h.indexOf("base") > -1) return "Base";
  return titleCase_(heading).replace(/\s*\(\d+\s*Card\s*Cl\)\s*$/i, "");
}

function resolvePrvImportIdentity_(product, catalog) {
  const key=prvCoverageProductKey_(product.display_name,product.sport);
  const exact=(catalog || []).filter(function(row){return normalize_(row.sport)===product.sport && prvCoverageProductKey_(row.name,product.sport)===key;});
  const unique={};exact.forEach(function(row){unique[row.code]=row;});
  const matches=Object.keys(unique);
  if(matches.length===1) return {state:"existing",match:unique[matches[0]]};
  if(matches.length>1) return {state:"uncertain",reason:"Multiple existing codes match this product. Resolve the duplicate identities before importing."};
  if((catalog || []).some(function(row){return row.code===product.code;})) return {state:"uncertain",reason:"The generated code belongs to a different product identity."};
  const near=findVaultIndexMatch_(product.display_name,product.sport,catalog || []);
  if(near && near.score>=140) return {state:"uncertain",reason:"A similar existing product needs an identity review before a new code can be created."};
  return {state:"new"};
}

function prvImportRowsFingerprint_(rows) {
  return hashSentinelAlertKey_(JSON.stringify(rows.map(function(row){return [row.setType,row.setLine,row.printRun,row.serial,row.subSetSize];})));
}

function reviewPrvImportPreview_(product, rows, sourceUrl, paywalled) {
  const fingerprint=prvImportRowsFingerprint_(rows);
  if(paywalled) return {state:"blocked",coverage:{state:"blocked_source",reason:"Restricted source content cannot replace published PRV data."},fingerprint:fingerprint};
  const catalog=fetchVaultPublicIndexRows_(),identity=resolvePrvImportIdentity_(product,catalog);
  if(identity.state==="uncertain") return {state:"blocked",coverage:{state:"uncertain_match",reason:identity.reason},fingerprint:fingerprint};
  let coverage={state:"product_not_found",reason:"No existing product identity was found in published PRV data."},publicFile="";
  if(identity.match){
    const match=identity.match;publicFile=match.public_file;
    if(!/^[a-z0-9][a-z0-9-]*\.json$/i.test(publicFile || "")) throw new Error("Published product file is unavailable.");
    const payload=JSON.parse(fetchText_(CM_APP_DATA_BASE.replace(/\/v1$/, "/v2/vault/products/")+publicFile));
    if(!payload.meta || payload.meta.code!==match.code || normalize_(payload.meta.sport)!==product.sport || !Array.isArray(payload.rows)) throw new Error("Published product identity could not be verified.");
    Object.assign(product,{code:match.code,display_name:match.name,year:match.year || product.year,manufacturer:match.manufacturer || product.manufacturer,product:match.product || product.product,keywords:match.keywords || product.keywords});
    coverage=comparePrvCoverageRows_(rows,payload.rows);
    coverage.reason=coverage.state==="parsed_rows_match" ? "All parsed source rows already match this published product. No write is needed." : coverage.state==="uncertain_match" ? "Published rows cannot be compared unambiguously; review before replacing them." : "Review the differences before replacing rows for this existing product.";
  }
  const writable=coverage.state!=="parsed_rows_match" && coverage.state!=="uncertain_match" && coverage.state!=="unverified";
  return {state:coverage.state==="parsed_rows_match" ? "already_covered" : writable ? "ready" : "blocked",identity_state:identity.state,coverage:coverage,fingerprint:fingerprint,token:hashSentinelAlertKey_(JSON.stringify([sourceUrl,product.code,fingerprint,publicFile,identity.state]))};
}

function readPrvImportCatalog_(ss) {
  const byCode={};
  [CM_PRV_INDEX_SHEET,CM_PRODUCTS_SHEET].forEach(function(name){
    const sheet=ss.getSheetByName(name);if(!sheet)return;
    const values=sheet.getDataRange().getValues();if(!values.length)return;
    const headers=values[0].map(function(h){return normalize_(h).replace(/[^a-z0-9]/g,"");});
    values.slice(1).forEach(function(cells){const row={};headers.forEach(function(h,i){row[h]=safeString_(cells[i]);});if(!row.code || byCode[row.code])return;byCode[row.code]={code:row.code,name:row.displayname,sport:normalize_(row.sport),year:row.year,keywords:row.keywords};});
  });
  return Object.keys(byCode).map(function(code){return byCode[code];});
}

function buildPrvProductPreview_(productName, sport, sourceUrl) {
  const year = extractPrvProductYear_(productName);
  const cleaned = safeString_(productName).replace(/\bNFL\b/gi, "Football").trim();
  const manufacturer = inferManufacturer_(cleaned);
  const productLine = cleaned
    .replace(year, "")
    .replace(new RegExp("\\b" + manufacturer + "\\b", "i"), "")
    .replace(new RegExp("\\b" + titleCase_(sport) + "\\b", "i"), "")
    .replace(/\s+/g, " ")
    .trim();
  const product = {
    code: buildPrvProductCode_(cleaned, sport),
    display_name: cleaned,
    year: year,
    sport: sport,
    manufacturer: manufacturer,
    product: productLine,
    source_url: sourceUrl
  };
  product.keywords = buildPrvKeywordString_(product);

  return product;
}

function splitPrvProductTitles_(productName, sport) {
  const cleaned = safeString_(productName)
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return [];

  const parts = cleaned
    .split(/\s+(?:and|&)\s+(?=(?:19|20)\d{2}\b)/i)
    .map(function(part) {
      return safeString_(part).replace(/\s+/g, " ").trim();
    })
    .filter(Boolean);

  if (parts.length < 2) return [cleaned];

  const sportLabel = titleCase_(sport);
  return parts.map(function(part) {
    if (sportLabel && normalize_(part).indexOf(normalize_(sportLabel)) < 0) {
      return (part + " " + sportLabel).replace(/\s+/g, " ").trim();
    }
    return part;
  });
}

function extractPrvProductYear_(value) {
  const raw = safeString_(value);
  const season = raw.match(/\b(19|20)\d{2}\s*[-/]\s*\d{2}\b/);
  if (season) return normalizeSeasonYear_(season[0]);
  const year = raw.match(/\b(19|20)\d{2}\b/);
  return year ? year[0] : "";
}

function normalizeSeasonYear_(value) {
  return safeString_(value)
    .replace(/\b((?:19|20)\d{2})\s*\/\s*(\d{2})\b/g, "$1-$2")
    .replace(/\b((?:19|20)\d{2})\s*-\s*(\d{2})\b/g, "$1-$2")
    .trim();
}

function buildPrvProductCode_(name, sport) {
  const rawName = safeString_(name);
  const s = normalize_(sport);
  const base = normalize_(rawName).indexOf(s) > -1 ? rawName : rawName + " " + sport;
  return safeString_(base)
    .toLowerCase()
    .replace(/\b(19|20)(\d{2})-(\d{2})\b/g, "$1$2_$3")
    .replace(/\s+/g, "_")
    .replace(/[^a-z0-9_]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "");
}

function titleFromSubstackUrl_(url) {
  const slug = safeString_(url).split("/p/")[1] || "";
  return slug.split("?")[0]
    .replace(/-/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function fetchSlabSquatchArchiveWindow_() {
  const pageSize = 20, maxPages = 5, property = "CM_SLABSQUATCH_ARCHIVE_OFFSET_V1";
  const properties = PropertiesService.getScriptProperties();
  const saved = Number(properties.getProperty(property));
  let offset = Number.isInteger(saved) && saved >= pageSize ? saved : pageSize;
  let pages = 0, complete = false;
  const seen = {}, posts = [];
  function page(start) {
    const url = CM_SLABSQUATCH_ARCHIVE_API.replace(/offset=\d+/, "offset=" + start);
    const rows = JSON.parse(fetchText_(url));
    if (!Array.isArray(rows)) throw new Error("SlabSquatch archive did not return a post list.");
    pages++;
    rows.forEach(function(post) {
      const id = safeString_(post && (post.canonical_url || post.url || post.post_url || post.id));
      if (!id) return;
      if (!seen[id]) { seen[id] = true; posts.push(post); }
    });
    return rows;
  }
  // Recheck new posts every cycle, then resume the older archive independently.
  const newest = page(0);
  if (newest.length < pageSize) complete = true;
  while (!complete && pages < maxPages) {
    const rows = page(offset);
    offset += rows.length;
    if (rows.length < pageSize) complete = true;
  }
  // Failed page requests never advance the checkpoint. End-of-archive resets
  // the sweep so changed articles are revisited on later cycles.
  return {posts:posts,coverage:{posts_checked:posts.length,pages_checked:pages,archive_complete:complete,next_offset:complete ? pageSize : offset}};
}

function fetchRecentSlabSquatchItems_() {
  try {
    const archive = fetchSlabSquatchArchiveWindow_();
    const posts = archive.posts;
    const items = posts.map(function(post) {
      const title = decodeEntities_(safeString_(post && post.title)).trim();
      const url = safeString_(post && (post.canonical_url || post.url || post.post_url)).trim();
      const tagText = getSubstackPostTagText_(post);
      const sport = inferSport_(title + " " + safeString_(post && post.subtitle) + " " + tagText);

      return {
        title: normalizePrvSourceTitle_(title),
        raw_title: title,
        sport: sport,
        url: url,
        source_url: url,
        source_text: [safeString_(post && post.subtitle), tagText].filter(Boolean).join(" "),
        discovery_source: "slabsquatch_substack",
        published_at: safeString_(post && post.post_date),
        target_tool: "prv"
      };
    }).filter(isUsablePrvSourceItem_);
    items.scan_coverage = archive.coverage;
    return items;
  } catch (err) {
    throw new Error("Print-run source discovery failed: " + (err && err.message ? err.message : String(err)));
  }
}

function getSubstackPostTagText_(post) {
  const tags = Array.isArray(post && post.postTags) ? post.postTags : [];
  return tags.map(function(tag) {
    return safeString_(tag && (tag.name || tag.slug)).trim();
  }).filter(Boolean).join(" ");
}

function isUsablePrvSourceItem_(item) {
  if (!item || !item.title || !item.url) return false;
  if (!isAllowedSport_(item.sport)) return false;
  if (hasBlockedTerm_(item.title)) return false;
  const text = normalize_(item.title + " " + item.source_text);
  return /analysis|deep dive|odds|print run|numbers|base|value|mega|sapphire|chrome|bowman|topps|panini|donruss|prizm|finest/.test(text);
}

function prvCoverageProductKey_(title, sport) {
  return looseProductKey_(normalizePrvSourceTitle_(title).replace(new RegExp("\\s+" + sport + "$", "i"), ""));
}

function comparePrvCoverageRows_(sourceRows, publicRows) {
  const groups = {};
  function key(row) {return normalize_(safeString_(row.set_name || row.setLine)).replace(/^the print runs\s*:?\s*/i, "").replace(/\s+/g," ").trim();}
  (publicRows || []).forEach(function(row) {const k=key(row);(groups[k] || (groups[k]=[])).push(row);});
  const missing=[],changed=[],uncertain=[];
  sourceRows.forEach(function(source) {
    const candidates=groups[key(source)] || [];
    if (!candidates.length) {missing.push(source.setLine);return;}
    if (candidates.length !== 1) {uncertain.push(source.setLine);return;}
    const row=candidates[0],raw=row.raw || row;
    const kind=row.measurement && row.measurement.kind;
    if (!source.serial && (row.serial_limit || raw.serial || kind === "serial_limit")) {uncertain.push(source.setLine);return;}
    const value=row.measurement ? row.measurement.value : raw.printRun;
    if (value === null || value === "" || value === undefined || !Number.isFinite(Number(value)) || !Number.isFinite(Number(source.printRun))) {uncertain.push(source.setLine);return;}
    if (Number(value)!==Number(source.printRun) || source.serial && safeString_(source.serial)!==safeString_(raw.serial)) {changed.push(source.setLine);return;}
    const size=Number(source.subSetSize || 0),publishedSize=Number(row.checklist_size || raw.subSetSize || 0);
    if (size && size!==publishedSize) changed.push(source.setLine);
  });
  const state=missing.length ? "partially_covered" : changed.length ? "source_updated" : uncertain.length ? "uncertain_match" : sourceRows.length ? "parsed_rows_match" : "unverified";
  return {state:state,source_rows:sourceRows.length,missing_groups:missing,changed_groups:changed,uncertain_groups:uncertain};
}

function reviewPrvSourceCoverage_(item, vaultRows, budget) {
  if (!item || item.status === "ignored" || item.status === "known_empty") return item;
  const match=(vaultRows || []).find(function(row) {return row.code===item.matched_code;});
  if (match) {
    const key=prvCoverageProductKey_(item.title,item.sport);
    const exact=(vaultRows || []).filter(function(row) {return row.sport===item.sport && prvCoverageProductKey_(row.name,item.sport)===key;});
    if (exact.length!==1 || exact[0].code!==match.code) return Object.assign({},item,{status:"needs_review",coverage_state:"uncertain_match",reason:"Product identity is ambiguous; review the name, season and edition before importing."});
  }
  const cache=typeof CacheService !== "undefined" ? CacheService.getScriptCache() : null;
  const cacheKey=cache ? "prv-coverage-v1:"+hashSentinelAlertKey_(JSON.stringify([item.source_url,item.matched_code,match && match.public_file,match && match.public_revision])) : "";
  if (cache) {const saved=cache.get(cacheKey);if(saved) return Object.assign({},item,JSON.parse(saved),{coverage_cached:true});}
  if (budget.remaining<=0) return Object.assign({},item,{status:match ? "needs_review" : item.status,coverage_state:"unverified",reason:match ? "Existing product found; source comparison is pending. Open Preview or run another cycle." : item.reason});
  budget.remaining--;
  let result;
  try {
    const html=fetchText_(item.source_url),body=extractSubstackBodyHtml_(html);
    if (isSubstackPostPaywalled_(html,body)) result={status:"known_issue",coverage_state:"blocked_source",blocked_reason:"Source access is restricted; existing rows cannot establish complete coverage."};
    else if (!match) result={status:item.status,coverage_state:"product_not_found"};
    else {
      if (!/^[a-z0-9][a-z0-9-]*\.json$/i.test(match.public_file || "")) throw new Error("Missing published product file.");
      const published=JSON.parse(fetchText_(CM_APP_DATA_BASE.replace(/\/v1$/, "/v2/vault/products/")+match.public_file));
      if (!published.meta || published.meta.code!==match.code || normalize_(published.meta.sport)!==item.sport || !Array.isArray(published.rows)) throw new Error("Published product identity could not be verified.");
      const articleTitle=normalizePrvSourceTitle_(extractSubstackPostTitle_(html) || extractPageTitle_(html));
      if (!articleTitle || prvCoverageProductKey_(articleTitle,item.sport)!==prvCoverageProductKey_(item.title,item.sport) || splitPrvProductTitles_(articleTitle,item.sport).length!==1) throw new Error("Article product identity requires review.");
      const sourceRows=parseSlabSquatchPrintRunRows_(body,item.source_url),comparison=comparePrvCoverageRows_(sourceRows,published.rows);
      const descriptions={parsed_rows_match:"All parsed source rows match published names, values and available checklist counts. Article parsing may omit unsupported content.",partially_covered:"Existing product is missing source groups; review additions before importing.",source_updated:"Source values or checklist counts differ from published data; review the changes.",uncertain_match:"Source rows cannot be matched unambiguously or use different measurement types.",unverified:"No comparable print-run rows could be parsed; coverage remains unverified."};
      result={status:comparison.state==="parsed_rows_match" ? "covered" : ["partially_covered","source_updated"].indexOf(comparison.state)>=0 ? "possible_update" : "needs_review",coverage_state:comparison.state,comparison:comparison,source_fingerprint:hashSentinelAlertKey_(JSON.stringify(sourceRows.map(function(r){return [r.setType,r.setLine,r.printRun,r.serial,r.subSetSize];}))),reason:descriptions[comparison.state]};
    }
  } catch(err) {
    if (err && err.statusCode === 404) return Object.assign({},item,{status:"needs_review",coverage_state:"data_unavailable",reason:"PRV has no published file for this product yet; it is recognized as not available, not an error."});
    return Object.assign({},item,{status:"needs_review",coverage_state:"unverified",reason:"Coverage check failed: "+(err.message || String(err))});
  }
  result.coverage_checked_at=new Date().toISOString();
  if(cache) cache.put(cacheKey,JSON.stringify(result),300);
  return Object.assign({},item,result);
}

function classifyPrvSourceItem_(item, vaultRows) {
  const title = safeString_(item && item.title).trim();
  const sport = normalize_(item && item.sport);

  if (!isAllowedSport_(sport)) {
    return {
      status: "ignored",
      title: title,
      sport: sport,
      source_url: item.url || "",
      target_tool: "prv",
      reason: "Unsupported or unknown sport."
    };
  }

  const match = findVaultIndexMatch_(title, sport, vaultRows);
  if (match && match.score >= 140) {
    if (Number(match.row_count || 0) > 0) {
      return {
        status: "needs_review",
        coverage_state: "unverified",
        title: title,
        sport: sport,
        source_url: item.url || "",
        matched_name: match.name,
        matched_code: match.code,
        match_score: match.score,
        public_rows: Number(match.row_count || 0),
        comparison_source: "public_vault_json",
        discovery_source: item.discovery_source || "slabsquatch_substack",
        target_tool: "prv",
        published_at: item.published_at || "",
        recommended_action: "Existing product found; source content has not yet been compared."
      };
    }

    if (match.status === "empty" || Number(match.row_count || 0) === 0) {
      return {
        status: "known_empty",
        coverage_state: "known_empty",
        title: title,
        sport: sport,
        source_url: item.url || "",
        matched_name: match.name,
        matched_code: match.code,
        match_score: match.score,
        comparison_source: "public_vault_json",
        discovery_source: item.discovery_source || "slabsquatch_substack",
        target_tool: "prv",
        published_at: item.published_at || "",
        recommended_action: "PRV product is published but intentionally has no print-run rows yet; recognized as covered — no duplicate import."
      };
    }

    return {
      status: "possible_update",
      title: title,
      sport: sport,
      source_url: item.url || "",
      matched_name: match.name,
      matched_code: match.code,
      match_score: match.score,
      comparison_source: "public_vault_json",
      discovery_source: item.discovery_source || "slabsquatch_substack",
      target_tool: "prv",
      published_at: item.published_at || "",
      recommended_action: "SlabSquatch has a recent print-run/odds analysis for a PRV-covered product. Compare source numbers against PRV and flag discrepancies before updating."
    };
  }

  if (match && match.score >= 85) {
    return {
      status: "needs_review",
      title: title,
      sport: sport,
      source_url: item.url || "",
      matched_name: match.name,
      matched_code: match.code,
      match_score: match.score,
      comparison_source: "public_vault_json",
      discovery_source: item.discovery_source || "slabsquatch_substack",
      target_tool: "prv",
      published_at: item.published_at || "",
      recommended_action: "Review naming/alias match before using this SlabSquatch post for PRV validation."
    };
  }

  return {
    status: "missing",
    title: title,
    sport: sport,
    source_url: item.url || "",
    discovery_source: item.discovery_source || "slabsquatch_substack",
    target_tool: "prv",
    published_at: item.published_at || "",
    recommended_action: "PRV does not appear to have this product. Review SlabSquatch post and decide whether to build Print Run Vault data."
  };
}

function markLockedPrvSourceIssue_(item) {
  const status = safeString_(item && item.status).trim().toLowerCase();
  const sourceUrl = safeString_(item && item.source_url).trim();
  if (!item || !sourceUrl) return item;
  if (status !== "missing" && status !== "needs_review" && status !== "possible_update") return item;

  const lock = inspectPrvSourceLock_(sourceUrl);
  if (!lock.locked) return item;

  return Object.assign({}, item, {
    status: "known_issue",
    blocked_reason: lock.reason,
    recommended_action: "Source post appears paid/locked. Public HTML does not expose writable print-run rows. Keep as known issue unless admin has another source."
  });
}

function inspectPrvSourceLock_(sourceUrl) {
  try {
    const html = fetchText_(sourceUrl);
    const bodyHtml = extractSubstackBodyHtml_(html);
    const rows = parseSlabSquatchPrintRunRows_(bodyHtml, sourceUrl);
    const locked = isSubstackPostPaywalled_(html, bodyHtml) && !rows.length;

    return {
      locked: locked,
      row_count: rows.length,
      reason: locked
        ? "Source post appears paid/locked. Public HTML does not expose writable print-run rows."
        : ""
    };
  } catch (err) {
    return {
      locked: false,
      row_count: 0,
      reason: err && err.message ? err.message : String(err)
    };
  }
}

function fetchVaultPublicIndexRows_() {
  const payload = JSON.parse(fetchText_(CM_APP_DATA_BASE.replace(/\/v1$/, "/v2/vault/index.json")));
  if (payload.schema_version !== 2 || !Array.isArray(payload.index)) throw new Error("Published PRV coverage is unavailable; scan stopped without assuming products are missing.");
  return payload.index.map(function(row) {
    return {code:safeString_(row.Code),name:safeString_(row.DisplayName),keywords:safeString_(row.Keywords),year:safeString_(row.year),sport:normalize_(row.sport),manufacturer:safeString_(row.manufacturer),product:safeString_(row.product),row_count:row.row_count,status:safeString_(row.status) || (Number(row.row_count||0) ? 'ok' : 'empty'),public_file:row.file,public_revision:payload.source_revision};
  }).filter(function(row) {return row.code && row.name;});
}

function fetchVaultPublicRowCounts_() {
  const out = {};

  try {
    const manifest = JSON.parse(fetchText_(CM_APP_DATA_BASE + "/vault/products/all.json"));
    const productMap = manifest.product_map || manifest.productMap || {};
    const seenShards = {};
    const shards = Object.keys(productMap).map(function(code) {
      return productMap[code];
    }).filter(Boolean).filter(function(shard) {
      if (seenShards[shard]) return false;
      seenShards[shard] = true;
      return true;
    });

    shards.forEach(function(shard) {
      try {
        const shardPayload = JSON.parse(fetchText_(CM_APP_DATA_BASE + "/vault/products/" + shard));
        const products = shardPayload && shardPayload.products
          ? shardPayload.products
          : shardPayload && shardPayload.data && shardPayload.data.products
            ? shardPayload.data.products
            : {};

        Object.keys(products || {}).forEach(function(code) {
          const product = products[code] || {};
          const rows = Array.isArray(product.rows) ? product.rows : [];
          out[code] = rows.length;
        });
      } catch (err) {}
    });
  } catch (err) {}

  return out;
}

function validatePrvVaultProduct_(input) {
  const code = safeString_(input && input.code).trim();
  if (!code) {
    return {
      ok: false,
      error: "Missing PRV product code."
    };
  }

  try {
    const manifest = JSON.parse(fetchText_(CM_APP_DATA_BASE + "/vault/products/all.json"));
    const productMap = manifest.product_map || manifest.productMap || {};
    const shard = productMap[code];
    if (!shard) {
      const sourceSheet = safeValidateWrittenPrvProduct_(code);
      return {
        ok: false,
        code: code,
        row_count: 0,
        source_sheet: sourceSheet,
        error: sourceSheet && sourceSheet.product_rows > 0
          ? "Product exists in the PRV source Sheet, but is not in public PRV JSON yet. Static Data Exporter may be publishing stale data or the wrong Vault spreadsheet."
          : "Product code not found in public PRV product manifest yet. Run PRV source write before publishing, or confirm the write targeted the same Vault spreadsheet Static Data Exporter publishes."
      };
    }

    const shardPayload = JSON.parse(fetchText_(CM_APP_DATA_BASE + "/vault/products/" + shard));
    const products = shardPayload && shardPayload.products
      ? shardPayload.products
      : shardPayload && shardPayload.data && shardPayload.data.products
        ? shardPayload.data.products
        : {};
    const product = products[code] || null;
    const rows = product && Array.isArray(product.rows) ? product.rows : [];

    return {
      ok: rows.length > 0,
      code: code,
      shard: shard,
      row_count: rows.length,
      source_sheet: rows.length > 0 ? null : safeValidateWrittenPrvProduct_(code),
      display_name: product && product.meta ? product.meta.displayName || product.meta.display_name || "" : "",
      updated_at: new Date().toISOString()
    };
  } catch (err) {
    return {
      ok: false,
      code: code,
      row_count: 0,
      error: err && err.message ? err.message : String(err),
      updated_at: new Date().toISOString()
    };
  }
}

function safeValidateWrittenPrvProduct_(code) {
  try {
    const ss = SpreadsheetApp.openById(getVaultSpreadsheetId_());
    return validateWrittenPrvProduct_(ss, code);
  } catch (err) {
    return {
      ok: false,
      index_rows: 0,
      product_rows: 0,
      error: err && err.message ? err.message : String(err)
    };
  }
}

function findVaultIndexMatch_(title, sport, rows) {
  const titleNorm = normalize_(title);
  const titleLoose = looseProductKey_(title);
  let best = null;

  (rows || []).forEach(function(row) {
    if (normalize_(row.sport) !== sport) return;

    const nameNorm = normalize_(row.name);
    const text = normalize_([
      row.name,
      row.keywords,
      row.year,
      row.sport,
      row.manufacturer,
      row.product,
      row.code
    ].join(" "));
    const nameLoose = looseProductKey_(row.name);
    let score = 0;

    if (nameNorm === titleNorm) score += 240;
    if (nameLoose && titleLoose && nameLoose === titleLoose) score += 220;
    if (text.indexOf(titleNorm) > -1) score += 140;
    if (titleNorm.indexOf(nameNorm) > -1 && nameNorm.length > 8) score += 120;

    titleNorm.split(" ").filter(Boolean).forEach(function(token) {
      if (text.indexOf(token) > -1) score += 6;
    });

    if (!best || score > best.score) {
      best = {
        code: row.code,
        name: row.name,
        score: score,
        row_count: Number(row.row_count || 0),
        status: row.status || (Number(row.row_count || 0) ? 'ok' : 'empty')
      };
    }
  });

  return best;
}

function normalizePrvSourceTitle_(title) {
  return safeString_(title)
    .replace(/\b((?:19|20)\d{2})\s*\/\s*(\d{2})\b/g, "$1-$2")
    .replace(/\b((?:19|20)\d{2})\s*-\s*(\d{2})\b/g, "$1-$2")
    .replace(/\bNFL\b/gi, "Football")
    .replace(/\bNBA\b/gi, "Basketball")
    .replace(/\bMLB\b/gi, "Baseball")
    .replace(/\bNHL\b/gi, "Hockey")
    .replace(/\s+Analysis(?:\s*(?:&|and)\s*Deep Dive)?\s*$/i, "")
    .replace(/\s+Baby Deep Dive\s*$/i, "")
    .replace(/\s+(?:&|and)\s*Deep Dive\s*$/i, "")
    .replace(/\s+Deep Dive\s*$/i, "")
    .replace(/\s+Baby\s*$/i, "")
    .replace(/\s+and Updated Base Numbers\s*$/i, "")
    .replace(/\s+Value Boxes Analysis\s*$/i, " Value Box")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeSourceWatchMode_(mode) {
  const raw = normalize_(mode || "");
  if (raw === "quick" || raw === "json" || raw === "quick_json") return "quick_json";
  if (raw === "deep" || raw === "sheets" || raw === "google_sheets" || raw === "deep_sheets") return "deep_sheets";
  return "deep_sheets";
}

function validateSourceProduct_(input) {
  const title = safeString_(input && input.title).trim();
  const sport = normalize_(input && input.sport);
  const auditMode = normalizeSourceWatchMode_(input && input.mode ? input.mode : "quick_json");

  if (!title) {
    return {
      ok: false,
      status: "needs_review",
      error: "Missing title"
    };
  }

  if (!isAllowedSport_(sport)) {
    return {
      ok: true,
      status: "ignored",
      title: title,
      sport: sport,
      reason: "Unsupported sport. Command Center only supports baseball, football, basketball, hockey, and soccer."
    };
  }

  if (hasBlockedTerm_(title)) {
    return {
      ok: true,
      status: "ignored",
      title: title,
      sport: sport,
      reason: "Blocked non-supported category term detected."
    };
  }

  const indexRows = fetchChecklistIndex_(auditMode);
  const item = {
    title: title,
    sport: sport,
    url: ""
  };
  const classified = classifySourceItem_(item, indexRows);

  if (auditMode === "quick_json" && classified && classified.matched_code) {
    const counts = fetchPublicChecklistProductCounts_(sport, classified.matched_code);
    if (counts && counts.found) {
      classified.sheet_row_count = counts.row_count;
      classified.sheet_parallel_count = counts.parallel_count;
      classified.public_row_count = counts.row_count;
      classified.public_parallel_count = counts.parallel_count;
      classified.public_shard = counts.shard;
    }
  }

  return Object.assign({
    ok: true,
    mode: auditMode,
    coverage_source: auditMode === "quick_json" ? "public_json" : "google_sheets"
  }, classified);
}

function fetchRecentChecklistCenterItems_() {
  const wpItems = fetchRecentChecklistCenterItemsFromApi_();
  const homeItems = fetchRecentChecklistCenterItemsFromHome_();
  return mergeSourceItems_(wpItems.concat(homeItems)).slice(0, 40);
}

function fetchRecentChecklistCenterItemsFromApi_() {
  try {
    const posts = JSON.parse(fetchText_(CM_CHECKLISTCENTER_POSTS_API));
    if (!Array.isArray(posts)) return [];

    return posts.map(function(post) {
      const titleRaw = post && post.title && post.title.rendered ? post.title.rendered : "";
      const title = normalizeTitleFromLink_(titleRaw || titleFromChecklistCenterHref_(post && post.link));
      const url = absoluteChecklistCenterUrl_(post && post.link);
      const sport = inferSport_(title + " " + url);

      return {
        title: title,
        sport: sport,
        url: url,
        source_text: stripHtml_(titleRaw),
        discovery_source: "wordpress_api",
        published_at: safeString_(post && post.date)
      };
    }).filter(isUsableSourceItem_);
  } catch (err) {
    return [];
  }
}

function fetchRecentChecklistCenterItemsFromHome_() {
  const html = fetchText_(CM_CHECKLISTCENTER_HOME);
  const links = extractChecklistCenterLinks_(html);
  const deduped = {};

  links.forEach(function(link) {
    const title = normalizeTitleFromLink_(link.text || titleFromChecklistCenterHref_(link.href) || "");
    const sport = inferSport_(title + " " + link.href);
    const url = absoluteChecklistCenterUrl_(link.href);
    const key = normalize_(url);

    if (!title || deduped[key]) return;
    deduped[key] = {
      title: title,
      sport: sport,
      url: url,
      source_text: link.text || "",
      discovery_source: "homepage_html"
    };
  });

  return Object.keys(deduped)
    .map(function(key) { return deduped[key]; })
    .filter(isUsableSourceItem_)
    .slice(0, 40);
}

function mergeSourceItems_(items) {
  const deduped = {};
  (items || []).forEach(function(item) {
    const key = normalize_(item && item.url) || normalize_(item && item.title);
    if (!key || deduped[key]) return;
    deduped[key] = item;
  });
  return Object.keys(deduped).map(function(key) { return deduped[key]; });
}

function isUsableSourceItem_(item) {
  return !!(item && item.title && (isAllowedSport_(item.sport) || hasBlockedTerm_(item.title) || item.url));
}

function extractChecklistCenterLinks_(html) {
  const out = [];
  const re = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match;

  while ((match = re.exec(html)) !== null) {
    const href = safeString_(match[1]);
    const text = stripHtml_(match[2]);
    const combined = href + " " + text;

    if (!isProductChecklistHref_(href)) continue;
    if (/#respond|\/category\//i.test(href)) continue;
    if (/no comments|player card checklists|checklists$/i.test(text)) continue;
    if (!/checklist/i.test(combined)) continue;
    if (!/card|baseball|basketball|football|hockey|soccer|topps|panini|upper deck|bowman/i.test(combined)) continue;

    out.push({
      href: href,
      text: text
    });
  }

  return out;
}

function isProductChecklistHref_(href) {
  const raw = safeString_(href);
  if (!raw) return false;
  if (!/card-checklist\/?$/i.test(raw)) return false;
  if (/\/category\//i.test(raw)) return false;
  if (/#/i.test(raw)) return false;
  return true;
}

function classifySourceItem_(item, indexRows) {
  const title = safeString_(item && item.title).trim();
  const sport = normalize_(item && item.sport);

  if (!isAllowedSport_(sport)) {
    return {
      status: "ignored",
      title: title,
      sport: sport,
      source_url: item.url || "",
      reason: "Unsupported or unknown sport."
    };
  }

  if (hasBlockedTerm_(title)) {
    return {
      status: "ignored",
      title: title,
      sport: sport,
      source_url: item.url || "",
      reason: "Blocked category term."
    };
  }

  const match = findChecklistIndexMatch_(title, sport, indexRows);
  if (match && match.score >= 140) {
    if (Number(match.row_count || 0) <= 0) {
      return {
        status: "needs_review",
        title: title,
        sport: sport,
        source_url: item.url || "",
        matched_name: match.name,
        matched_code: match.code,
        match_score: match.score,
        sheet_row_count: Number(match.row_count || 0),
        sheet_parallel_count: Number(match.parallel_count || 0),
        comparison_source: match.comparison_source || "google_sheets",
        discovery_source: item.discovery_source || "",
        recommended_action: "Product row exists in Google Sheets, but source Google Sheet has no checklist rows. Import or rebuild this product before calling it covered."
      };
    }

    return {
      status: "covered",
      title: title,
      sport: sport,
      source_url: item.url || "",
      matched_name: match.name,
      matched_code: match.code,
      match_score: match.score,
      sheet_row_count: Number(match.row_count || 0),
      sheet_parallel_count: Number(match.parallel_count || 0),
      comparison_source: match.comparison_source || "google_sheets",
      discovery_source: item.discovery_source || "",
      recommended_action: "No import needed unless source has newer rows/parallels than the source Google Sheet."
    };
  }

  if (match && match.score >= 85) {
    return {
      status: "needs_review",
      title: title,
      sport: sport,
      source_url: item.url || "",
      matched_name: match.name,
      matched_code: match.code,
      match_score: match.score,
      sheet_row_count: Number(match.row_count || 0),
      sheet_parallel_count: Number(match.parallel_count || 0),
      comparison_source: match.comparison_source || "google_sheets",
      discovery_source: item.discovery_source || "",
      recommended_action: "Review naming/alias match before import."
    };
  }

  return {
    status: "missing",
    title: title,
    sport: sport,
    source_url: item.url || "",
    discovery_source: item.discovery_source || "",
    recommended_action: buildMissingRecommendedAction_(title, sport)
  };
}

function findChecklistIndexMatch_(title, sport, indexRows) {
  const titleNorm = normalize_(title);
  const titleCompact = titleNorm.replace(/\s+/g, "");
  const titleLoose = looseProductKey_(title);
  let best = null;

  (indexRows || []).forEach(function(row) {
    const rowSport = normalize_(row.sport || row.Sport || "");
    if (rowSport !== sport) return;

    const name = safeString_(row.DisplayName || row.displayName || row.display_name || row.name || "");
    const code = safeString_(row.Code || row.code || "");
    const keywords = safeString_(row.Keywords || row.keywords || "");
    const nameNorm = normalize_(name);
    const nameCompact = nameNorm.replace(/\s+/g, "");
    const nameLoose = looseProductKey_(name);
    const hayLoose = looseProductKey_([name, code, keywords].join(" "));
    const hay = normalize_([name, code, keywords].join(" "));
    let score = 0;

    if (nameNorm === titleNorm) score += 220;
    if (nameCompact === titleCompact) score += 200;
    if (nameLoose === titleLoose) score += 220;
    if (hayLoose.indexOf(titleLoose) > -1) score += 165;
    if (hay.indexOf(titleNorm) > -1) score += 140;
    if (titleNorm.indexOf(nameNorm) > -1 && nameNorm.length > 8) score += 90;

    titleNorm.split(" ").filter(Boolean).forEach(function(token) {
      if (hay.indexOf(token) > -1) score += 5;
    });

    if (!best || score > best.score) {
      best = {
        score: score,
        name: name,
        code: code,
        row_count: Number(row.row_count || row.checklist_row_count || 0),
        parallel_count: Number(row.parallel_count || row.parallel_row_count || 0),
        comparison_source: row.comparison_source || "google_sheets",
        spreadsheet_id: row.spreadsheet_id || "",
        source_key: row.source_key || ""
      };
    }
  });

  return best;
}

function looseProductKey_(value) {
  return normalize_(value)
    .replace(/\b(19|20)(\d{2})\s+(\d{2})\b/g, "$1$2$3")
    .replace(/\b(19|20)(\d{2})-(\d{2})\b/g, "$1$2$3")
    .replace(/\bo\s+pee\s+chee\b/g, "opeechee")
    .replace(/\beuro\s+league\b/g, "euroleague")
    .replace(/\bworld\s+cup\s+26\b/g, "worldcup")
    .replace(/\bfifa\b/g, "fifa")
    .replace(/\buefa\b/g, "uefa")
    .replace(/\bwnba\b/g, "wnba")
    .replace(/\bnba\b/g, "nba")
    .replace(/\bmls\b/g, "mls")
    .replace(/\s+/g, "")
    .replace(/[^a-z0-9]/g, "");
}

function fetchChecklistIndex_(mode) {
  const auditMode = normalizeSourceWatchMode_(mode || "deep_sheets");
  if (auditMode === "quick_json") return fetchChecklistPublicJsonRows_();
  return fetchChecklistSourceRows_();
}

function fetchChecklistPublicJsonRows_() {
  const data = JSON.parse(fetchText_(CM_APP_DATA_BASE + "/checklists/index.json"));
  const rows = data.index || data.rows || [];

  return rows.map(function(row) {
    return Object.assign({}, row, {
      comparison_source: "public_json",
      row_count: Number(row.row_count || row.checklist_row_count || 1),
      parallel_count: Number(row.parallel_count || row.parallel_row_count || 0)
    });
  });
}

function fetchPublicChecklistProductCounts_(sport, code) {
  const s = normalize_(sport);
  const c = safeString_(code).trim();
  if (!s || !c) return null;

  try {
    const manifest = JSON.parse(fetchText_(CM_APP_DATA_BASE + "/checklists/products/" + encodeURIComponent(s) + ".json"));
    const productMap = manifest.product_map || manifest.productMap || {};
    const shard = productMap[c];
    if (!shard) return null;

    const shardData = JSON.parse(fetchText_(CM_APP_DATA_BASE + "/checklists/products/" + encodeURIComponent(shard)));
    const products = shardData.products || {};
    const product = products[c] || null;
    if (!product) return null;

    return {
      found: true,
      source: "app_public_json",
      shard: shard,
      row_count: Array.isArray(product.rows) ? product.rows.length : 0,
      parallel_count: Array.isArray(product.parallels) ? product.parallels.length : 0
    };
  } catch (err) {
    return fetchGitHubChecklistProductCounts_(s, c);
  }
}

function fetchPublishedChecklistProductCounts_(sport, code) {
  const publicCounts = fetchPublicChecklistProductCounts_(sport, code);
  if (publicCounts && publicCounts.found) return publicCounts;

  const githubCounts = fetchGitHubChecklistProductCounts_(sport, code);
  if (githubCounts && githubCounts.found) return githubCounts;

  return publicCounts || githubCounts || null;
}

function fetchGitHubChecklistProductCounts_(sport, code) {
  const s = normalize_(sport);
  const c = safeString_(code).trim();
  if (!s || !c) return null;

  const token = PropertiesService.getScriptProperties().getProperty(CM_GITHUB_TOKEN_PROPERTY);
  if (!token) {
    return {
      found: false,
      source: "github_main_json",
      row_count: 0,
      parallel_count: 0,
      error: "Missing Script Property " + CM_GITHUB_TOKEN_PROPERTY + " for canonical GitHub JSON validation."
    };
  }

  try {
    const manifest = JSON.parse(getGitHubRepoContentText_(CM_APP_DATA_OWNER, CM_APP_DATA_REPO, "data/v1/checklists/products/" + s + ".json", token, CM_VISUAL_TEST_BRANCH));
    const productMap = manifest.product_map || manifest.productMap || {};
    const shard = productMap[c];
    if (!shard) {
      return {
        found: false,
        source: "github_main_json",
        row_count: 0,
        parallel_count: 0,
        error: "Product code not found in GitHub main checklist manifest."
      };
    }

    const shardData = JSON.parse(getGitHubRepoContentText_(CM_APP_DATA_OWNER, CM_APP_DATA_REPO, "data/v1/checklists/products/" + shard, token, CM_VISUAL_TEST_BRANCH));
    const products = shardData.products || {};
    const product = products[c] || null;
    if (!product) {
      return {
        found: false,
        source: "github_main_json",
        shard: shard,
        row_count: 0,
        parallel_count: 0,
        error: "Product code not found in GitHub main checklist shard."
      };
    }

    return {
      found: true,
      source: "github_main_json",
      shard: shard,
      row_count: Array.isArray(product.rows) ? product.rows.length : 0,
      parallel_count: Array.isArray(product.parallels) ? product.parallels.length : 0
    };
  } catch (err) {
    return {
      found: false,
      source: "github_main_json",
      row_count: 0,
      parallel_count: 0,
      error: err && err.message ? err.message : String(err)
    };
  }
}

function fetchChecklistSourceRows_() {
  const out = [];
  const seenSpreadsheets = {};

  Object.keys(CM_CHECKLIST_SOURCE_MAP || {}).forEach(function(sport) {
    const sourceMap = CM_CHECKLIST_SOURCE_MAP[sport] || {};

    Object.keys(sourceMap).forEach(function(sourceKey) {
      const spreadsheetId = sourceMap[sourceKey];
      if (!spreadsheetId || seenSpreadsheets[spreadsheetId]) return;
      seenSpreadsheets[spreadsheetId] = true;

      const ss = SpreadsheetApp.openById(spreadsheetId);
      const checklistCounts = countRowsByCodeMap_(ss.getSheetByName(CM_CHECKLIST_ROWS_SHEET));
      const parallelCounts = countRowsByCodeMap_(ss.getSheetByName(CM_PARALLELS_SHEET));
      const products = readSheetObjects_(ss.getSheetByName(CM_PRODUCTS_SHEET));

      products.forEach(function(row) {
        const code = safeString_(pickField_(row, ["code", "Code"])).trim();
        if (!code) return;

        out.push({
          Code: code,
          DisplayName: safeString_(pickField_(row, ["display_name", "displayName", "DisplayName", "name"])).trim(),
          Keywords: safeString_(pickField_(row, ["keywords", "Keywords"])).trim(),
          year: safeString_(pickField_(row, ["year", "Year"])).trim(),
          sport: normalize_(pickField_(row, ["sport", "Sport"]) || sport),
          manufacturer: safeString_(pickField_(row, ["manufacturer", "Manufacturer"])).trim(),
          product: safeString_(pickField_(row, ["product", "Product"])).trim(),
          row_count: checklistCounts[code] || 0,
          parallel_count: parallelCounts[code] || 0,
          spreadsheet_id: spreadsheetId,
          source_key: sourceKey,
          comparison_source: "google_sheets"
        });
      });
    });
  });

  return out;
}

function readSheetObjects_(sh) {
  if (!sh) return [];
  const values = sh.getDataRange().getDisplayValues();
  if (!values || values.length < 2) return [];

  const headers = values[0].map(function(header) {
    return safeString_(header).trim();
  });

  return values.slice(1)
    .filter(function(row) {
      return row.some(function(cell) {
        return safeString_(cell).trim() !== "";
      });
    })
    .map(function(row) {
      const obj = {};
      headers.forEach(function(header, index) {
        if (!header) return;
        obj[header] = row[index];
        obj[normalizeHeader_(header)] = row[index];
      });
      return obj;
    });
}

function pickField_(obj, candidates) {
  for (let i = 0; i < candidates.length; i++) {
    const key = safeString_(candidates[i]);
    const normalizedKey = normalizeHeader_(key);
    if (Object.prototype.hasOwnProperty.call(obj || {}, key)) return obj[key];
    if (Object.prototype.hasOwnProperty.call(obj || {}, normalizedKey)) return obj[normalizedKey];
  }
  return "";
}

function normalizeHeader_(header) {
  return safeString_(header)
    .trim()
    .toLowerCase()
    .replace(/[^\w]+/g, "");
}

function countRowsByCodeMap_(sh) {
  const out = {};
  if (!sh) return out;

  const values = sh.getDataRange().getDisplayValues();
  for (let i = 1; i < values.length; i++) {
    const code = safeString_(values[i][0]).trim();
    if (!code) continue;
    out[code] = (out[code] || 0) + 1;
  }

  return out;
}

function parseFullSourceForWrite_(sourceUrl, sport) {
  const html = fetchText_(sourceUrl);
  const title = extractPageTitle_(html) || normalizeTitleFromLink_(titleFromChecklistCenterHref_(sourceUrl));
  const resolvedSport = normalize_(sport) || inferSport_(title + " " + sourceUrl);
  const product = buildProductPreview_(title, resolvedSport, sourceUrl);
  return parseChecklistCenterArticle_(html, product);
}

function requireOperatorKey_(providedKey) {
  const expected = PropertiesService.getScriptProperties().getProperty(CM_OPERATOR_KEY_PROPERTY);
  if (!expected) {
    throw new Error("Missing Script Property " + CM_OPERATOR_KEY_PROPERTY + ". Set it before enabling sheet writes.");
  }

  if (safeString_(providedKey) !== expected) {
    throw new Error("Invalid operator key.");
  }
}

function getChecklistSpreadsheetId_(sport, bucket) {
  const s = normalize_(sport);
  const key = getChecklistCanonicalBucket_(s, bucket);
  const map = CM_CHECKLIST_SOURCE_MAP[s] || {};

  if (key && map[key]) return map[key];
  // Only an explicit current request may use the current-season alias.
  // A missing future/historical season must never write into a different year.
  if ((!key || key === "current") && map.current) return map.current;
  return "";
}

function productToSheetObject_(product) {
  return {
    code: product.code || "",
    display_name: product.display_name || "",
    year: product.year || "",
    sport: product.sport || "",
    manufacturer: product.manufacturer || "",
    product: product.product || "",
    keywords: product.keywords || ""
  };
}

function upsertProductsBase_(ss, code, productObj) {
  const sh = ensureSheetWithHeaders_(ss, CM_PRODUCTS_SHEET, [
    "code", "display_name", "year", "sport", "manufacturer", "product", "keywords"
  ]);
  const headers = getHeaders_(sh);
  const values = sh.getDataRange().getValues();
  const rowValues = headers.map(function(header) {
    return safeString_(objectValueForHeader_(productObj, header));
  });
  let rowIndex = -1;

  for (let i = 1; i < values.length; i++) {
    if (safeString_(values[i][0]).trim() === code) {
      rowIndex = i + 1;
      break;
    }
  }

  if (rowIndex > -1) {
    sh.getRange(rowIndex, 1, 1, rowValues.length).setValues([rowValues]);
  } else {
    sh.appendRow(rowValues);
  }
}

function replaceRowsByCodeBase_(ss, sheetName, code, objects, defaultHeaders) {
  const sh = ensureSheetWithHeaders_(ss, sheetName, defaultHeaders);
  const headers = getHeaders_(sh);
  const rowsToWrite = objects.map(function(obj) {
    return headers.map(function(header) {
      return safeString_(objectValueForHeader_(obj, header));
    });
  });

  validateSheetWriteRows_(rowsToWrite, headers.length, sheetName);

  const existingRowNumbers = getRowNumbersByFirstColumnValue_(sh, code);
  const updateCount = Math.min(existingRowNumbers.length, rowsToWrite.length);

  for (let i = 0; i < updateCount; i++) {
    sh.getRange(existingRowNumbers[i], 1, 1, headers.length).setNumberFormat("@");
    sh.getRange(existingRowNumbers[i], 1, 1, headers.length).setValues([rowsToWrite[i]]);
  }

  const rowsToAppend = rowsToWrite.slice(updateCount);
  if (rowsToAppend.length) {
    const startRow = sh.getLastRow() + 1;
    sh.getRange(startRow, 1, rowsToAppend.length, headers.length).setNumberFormat("@");
    sh.getRange(startRow, 1, rowsToAppend.length, headers.length).setValues(rowsToAppend);
  }
}

function validateSheetWriteRows_(rows, width, sheetName) {
  rows.forEach(function(row, index) {
    if (!Array.isArray(row) || row.length !== width) {
      throw new Error("Prepared row width mismatch for " + sheetName + " at row " + (index + 1) + ".");
    }
  });
}

function getRowNumbersByFirstColumnValue_(sh, code) {
  const out = [];
  const lastRow = sh.getLastRow();
  if (lastRow < 2) return out;

  const values = sh.getRange(2, 1, lastRow - 1, 1).getValues();
  for (let i = 0; i < values.length; i++) {
    if (safeString_(values[i][0]).trim() === code) {
      out.push(i + 2);
    }
  }
  return out;
}

function validateWrittenProduct_(ss, code) {
  const productCount = countRowsByFirstColumn_(ss.getSheetByName(CM_PRODUCTS_SHEET), code);
  const rowCount = countRowsByFirstColumn_(ss.getSheetByName(CM_CHECKLIST_ROWS_SHEET), code);
  const parallelCount = countRowsByFirstColumn_(ss.getSheetByName(CM_PARALLELS_SHEET), code);

  return {
    product_rows: productCount,
    checklist_rows: rowCount,
    parallel_rows: parallelCount,
    ok: productCount === 1 && rowCount > 0
  };
}

function countRowsByFirstColumn_(sh, code) {
  if (!sh) return 0;
  const values = sh.getDataRange().getValues();
  let count = 0;
  for (let i = 1; i < values.length; i++) {
    if (safeString_(values[i][0]).trim() === code) count++;
  }
  return count;
}

function ensureSheetWithHeaders_(ss, sheetName, defaultHeaders) {
  let sh = ss.getSheetByName(sheetName);
  if (!sh) sh = ss.insertSheet(sheetName);

  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, defaultHeaders.length).setValues([defaultHeaders]);
  }

  return sh;
}

function getHeaders_(sh) {
  const lastColumn = Math.max(sh.getLastColumn(), 1);
  return sh.getRange(1, 1, 1, lastColumn).getValues()[0].map(function(header) {
    return safeString_(header).trim();
  }).filter(Boolean);
}

function objectValueForHeader_(obj, header) {
  const source = obj || {};
  const direct = safeString_(header);
  if (Object.prototype.hasOwnProperty.call(source, direct)) return source[direct];

  const normalized = normalizeHeader_(direct);
  if (Object.prototype.hasOwnProperty.call(source, normalized)) return source[normalized];

  const keys = Object.keys(source);
  for (let i = 0; i < keys.length; i++) {
    if (normalizeHeader_(keys[i]) === normalized) return source[keys[i]];
  }

  return "";
}

function getPublishRecommendation_(sport, bucket) {
  const s = normalize_(sport);
  const b = getChecklistCanonicalBucket_(s, bucket);
  if (s === "soccer" && b === "2025-26") return "publishCurrentSoccerChecklistToGitHub";
  if (s === "basketball" && b === "2025-26") return "publishCurrentBasketballChecklistToGitHub";
  if (s === "football" && b === "2026") return "publishCurrentFootballChecklistToGitHub";
  if (s === "baseball" && b === "2026") return "publishCurrentBaseballChecklistToGitHub";
  if (s === "hockey" && (b === "2025" || b === "2025-26")) return "publishCurrentHockeyChecklistToGitHub";

  return "Run the matching publish function for " + s + " " + b + ", then rebuild the checklist index if this is a new product.";
}

function publishChecklistAfterImportBase_(product, key) {
  const exporterUrl = PropertiesService.getScriptProperties().getProperty(CM_STATIC_EXPORTER_URL_PROPERTY);
  if (!exporterUrl) {
    return {
      ok: false,
      skipped: true,
      error: "Missing Script Property " + CM_STATIC_EXPORTER_URL_PROPERTY + ". Sheet write completed, but publish was not run."
    };
  }

  return postStaticExporterJson_(exporterUrl, {
    action: "publishChecklistAfterImport",
    sport: product.sport || "",
    bucket: getPublishBucketForChecklist_(product.sport, product.target_bucket || product.year || ""),
    code: product.code || "",
    key: key || ""
  }, "Static Data Exporter publish call failed");
}

function getPublishBucketForChecklist_(sport, bucket) {
  const s = normalize_(sport);
  const b = getChecklistCanonicalBucket_(s, bucket);
  if (s === "hockey" && b === "2025-26") return "2025";
  return b;
}

function getChecklistCanonicalBucket_(sport, bucket) {
  const s = normalize_(sport);
  const b = safeString_(bucket || "").trim();
  if (s === "soccer" && b === "2026") return "2025-26";
  return b;
}

function publishImportedChecklistBase_(input) {
  requireOperatorKey_(input && input.key);

  const product = {
    sport: normalize_(input && input.sport),
    target_bucket: safeString_(input && (input.bucket || input.year)).trim(),
    year: safeString_(input && (input.bucket || input.year)).trim(),
    code: safeString_(input && input.code).trim()
  };

  if (!product.sport || !product.target_bucket || !product.code) {
    return {
      ok: false,
      error: "Missing sport, bucket, or code for publishImportedChecklist."
    };
  }

  const publish = publishChecklistAfterImport_(product, input && input.key);
  return {
    ok: !!(publish && publish.ok),
    status: publish && publish.status
      ? publish.status
      : publish && publish.ok
        ? "published"
        : "publish_needs_review",
    product: product,
    publish: publish,
    public_pending: !!(publish && publish.ok && publish.status === "published_pages_pending"),
    updated_at: new Date().toISOString()
  };
}

function summarizePublishResult_(publish) {
  if (!publish) return "No publish response.";
  if (publish.ok) {
    return "Publish returned ok" + (publish.commit ? " commit " + publish.commit : "") + ".";
  }
  if (publish.error) return publish.error;
  if (publish.status || publish.status_code) {
    return "Publish returned " + (publish.status || publish.status_code) + ".";
  }
  if (publish.response && publish.response.error) return publish.response.error;
  if (publish.response && publish.response.message) return publish.response.message;
  if (publish.response && publish.response.raw) return safeString_(publish.response.raw).slice(0, 220);
  if (publish.raw) return safeString_(publish.raw).slice(0, 220);
  try {
    return JSON.stringify(publish).slice(0, 220);
  } catch (err) {
    return "Publish response was not readable.";
  }
}

function publishPrvVaultStaticDataPipelinePrevious_(input) {
  requireOperatorKey_(input && input.key);

  const code = safeString_(input && input.code).trim();
  const fullSync = !code || isTruthy_(input && (input.fullSync || input.full_sync)) || safeString_(input && input.scope).trim().toLowerCase() === "full";
  const sourceSheet = code ? safeValidateWrittenPrvProduct_(code) : null;
  const exporterUrl = PropertiesService.getScriptProperties().getProperty(CM_STATIC_EXPORTER_URL_PROPERTY);
  if (!exporterUrl) {
    return {
      ok: false,
      skipped: true,
      error: "Missing Script Property " + CM_STATIC_EXPORTER_URL_PROPERTY + ". PRV sheet write completed, but publish was not run."
    };
  }

  const data = postStaticExporterJson_(exporterUrl, {
    action: "publishVaultStaticDataToGitHub",
    code: code,
    fullSync: fullSync,
    full_sync: fullSync ? "1" : "0",
    scope: fullSync ? "full" : "product",
    validate_public: "1",
    key: input && input.key || ""
  }, "Static Data Exporter PRV publish call failed");

  return {
    ok: !!(data && data.ok),
    status: data && data.status ? data.status : data && data.ok ? "published" : "publish_needs_review",
    mode: fullSync ? "full_prv_sync" : "approved_prv_publish",
    code: code,
    full_sync: fullSync,
    source_sheet: sourceSheet,
    publish: data,
    updated_at: new Date().toISOString()
  };
}

function postStaticExporterJson_(exporterUrl, payload, failurePrefix) {
  const monitored = payload && ["publishChecklistAfterImport", "publishVaultStaticDataToGitHub"].includes(payload.action);
  const monitorInput = monitored ? Object.assign({}, payload, {request_id:payload.request_id || payload.job_id || "monitor-" + Utilities.getUuid()}) : null;
  if (monitored) pubmonRegister_(monitorInput);
  const res = UrlFetchApp.fetch(exporterUrl, {
    method: "post",
    contentType: "text/plain;charset=utf-8",
    payload: JSON.stringify(payload || {}),
    muteHttpExceptions: true
  });
  const status = res.getResponseCode();
  const text = res.getContentText();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch (err) {
    data = { raw: text };
  }

  if (status < 200 || status >= 300) {
    return {
      ok: false,
      status_code: status,
      error: failurePrefix + " with " + status,
      response: data
    };
  }

  if (data && data.ok === false && data.error === "Unknown action") {
    return Object.assign({}, data, {
      error: "Static Data Exporter does not recognize action '" + safeString_(payload && payload.action) + "'. Confirm CM_STATIC_EXPORTER_URL points to the Static Data Exporter web app and deploy the current exporter code.",
      static_exporter_action: safeString_(payload && payload.action)
    });
  }

  if (monitored) {
    try { data.publish_monitor = pubmonCapture_(monitorInput, data); }
    catch (_) { data.monitor_warning = "Publish response received, but monitoring evidence could not be saved. Do not repeat the upload; inspect Actions."; }
  }
  return data;
}

function isTruthy_(value) {
  const raw = safeString_(value).trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes" || raw === "y" || raw === "on";
}

function dispatchVisualProductTest_(input) {
  requireOperatorKey_(input && input.key);

  const productName = safeString_(input && (input.productName || input.product_name)).trim();
  const sport = normalize_(input && input.sport);
  const code = safeString_(input && (input.code || input.productCode || input.product_code)).trim();
  const startedAt = new Date().toISOString();

  if (!productName) {
    return {
      ok: false,
      error: "Missing productName"
    };
  }

  if (!isAllowedSport_(sport)) {
    return {
      ok: false,
      error: "Unsupported or missing sport"
    };
  }

  const token = PropertiesService.getScriptProperties().getProperty(CM_GITHUB_TOKEN_PROPERTY);
  if (!token) {
    return {
      ok: false,
      error: "Missing Script Property " + CM_GITHUB_TOKEN_PROPERTY + ". Add a GitHub token with Actions workflow permission."
    };
  }

  const apiUrl = githubApiUrl_("/actions/workflows/" + encodeURIComponent(CM_VISUAL_TEST_WORKFLOW) + "/dispatches");

  const payload = {
    ref: CM_VISUAL_TEST_BRANCH,
    inputs: {
      product_name: productName,
      sport: sport,
      product_code: code,
      app_base: "https://app.chasingmajors.com",
      chatbot_base: getScriptPropertyWithDefault_(CM_VISUAL_TEST_CHATBOT_BASE_PROPERTY, "https://app.chasingmajors.com/ChatBot"),
      checklist_base: getScriptPropertyWithDefault_(CM_VISUAL_TEST_CHECKLIST_BASE_PROPERTY, "https://app.chasingmajors.com")
    }
  };

  const res = githubFetch_(apiUrl, token, {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify(payload)
  });

  const status = res.getResponseCode();
  const text = res.getContentText();
  let response = {};
  try {
    response = text ? JSON.parse(text) : {};
  } catch (err) {
    response = { raw: text };
  }

  if (status < 200 || status >= 300) {
    return {
      ok: false,
      status_code: status,
      error: "GitHub workflow dispatch failed with " + status,
      response: response
    };
  }

  const workflowUrl = "https://github.com/"
    + CM_VISUAL_TEST_OWNER
    + "/"
    + CM_VISUAL_TEST_REPO
    + "/actions/workflows/"
    + CM_VISUAL_TEST_WORKFLOW;

  return {
    ok: true,
    status: "queued",
    product_name: productName,
    sport: sport,
    product_code: code,
    started_at: startedAt,
    tracking_key: buildVisualProductTrackingKey_(productName, sport, code),
    workflow_url: workflowUrl,
    actions_url: "https://github.com/" + CM_VISUAL_TEST_OWNER + "/" + CM_VISUAL_TEST_REPO + "/actions",
    note: "Visual product test queued. GitHub may take a few seconds to show the new run."
  };
}

function getVisualProductTestStatus_(input) {
  requireOperatorKey_(input && input.key);

  const productName = safeString_(input && (input.productName || input.product_name)).trim();
  const sport = normalize_(input && input.sport);
  const code = safeString_(input && (input.code || input.productCode || input.product_code)).trim();
  const startedAt = safeString_(input && (input.startedAt || input.started_at)).trim();

  if (!productName) {
    return {
      ok: false,
      error: "Missing productName"
    };
  }

  const token = PropertiesService.getScriptProperties().getProperty(CM_GITHUB_TOKEN_PROPERTY);
  if (!token) {
    return {
      ok: false,
      error: "Missing Script Property " + CM_GITHUB_TOKEN_PROPERTY + ". Add a GitHub token with Actions workflow permission."
    };
  }

  const apiUrl = githubApiUrl_("/actions/workflows/" + encodeURIComponent(CM_VISUAL_TEST_WORKFLOW) + "/runs?event=workflow_dispatch&per_page=100");
  const res = githubFetch_(apiUrl, token, { method: "get" });
  const status = res.getResponseCode();
  const text = res.getContentText();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch (err) {
    data = { raw: text };
  }

  if (status < 200 || status >= 300) {
    return {
      ok: false,
      status_code: status,
      error: "GitHub workflow status lookup failed with " + status,
      response: data
    };
  }

  const run = findVisualProductRun_(data.workflow_runs || [], productName, startedAt);
  if (!run) {
    return {
      ok: true,
      status: "queued",
      conclusion: "",
      product_name: productName,
      sport: sport,
      product_code: code,
      tracking_key: buildVisualProductTrackingKey_(productName, sport, code),
      note: "No matching GitHub run is visible yet."
    };
  }

  return {
    ok: true,
    status: run.status || "",
    conclusion: run.conclusion || "",
    result: run.conclusion === "success"
      ? "passed"
      : run.conclusion === "failure"
        ? "failed"
        : (run.status || "running"),
    product_name: productName,
    sport: sport,
    product_code: code,
    tracking_key: buildVisualProductTrackingKey_(productName, sport, code),
    run_id: run.id || "",
    run_number: run.run_number || "",
    run_url: run.html_url || "",
    created_at: run.created_at || "",
    updated_at: run.updated_at || "",
    head_sha: run.head_sha || "",
    display_title: run.display_title || run.name || ""
  };
}

function findVisualProductRun_(runs, productName, startedAt) {
  const target = normalize_(productName);
  const startedMs = startedAt ? Date.parse(startedAt) : 0;

  const exactTitleMatches = (runs || []).filter(function(run) {
    const title = normalize_(run.display_title || run.name || "");
    return !target || title.indexOf(target) > -1;
  }).sort(function(a, b) {
    const aMs = Date.parse(a.created_at || "") || 0;
    const bMs = Date.parse(b.created_at || "") || 0;
    return bMs - aMs;
  });

  const exactMatches = exactTitleMatches.filter(function(run) {
    if (startedMs) {
      const createdMs = Date.parse(run.created_at || "");
      if (Number.isFinite(createdMs) && createdMs < startedMs - 120000) return false;
    }

    return true;
  });

  if (exactMatches.length) return exactMatches[0];

  const completedExactMatch = exactTitleMatches.filter(function(run) {
    return run.status === "completed" && (run.conclusion === "success" || run.conclusion === "failure");
  })[0];
  if (completedExactMatch) return completedExactMatch;

  if (!startedMs) return null;

  const nearbyRuns = (runs || []).filter(function(run) {
    const title = normalize_(run.display_title || run.name || "");
    if (target && title.indexOf(target) === -1) return false;
    const createdMs = Date.parse(run.created_at || "");
    if (!Number.isFinite(createdMs)) return false;
    return createdMs >= startedMs - 120000 && createdMs <= startedMs + 15 * 60 * 1000;
  }).sort(function(a, b) {
    const aMs = Date.parse(a.created_at || "") || 0;
    const bMs = Date.parse(b.created_at || "") || 0;
    return Math.abs(aMs - startedMs) - Math.abs(bMs - startedMs);
  });

  return nearbyRuns.length ? nearbyRuns[0] : null;
}

function buildVisualProductTrackingKey_(productName, sport, code) {
  return [
    normalize_(sport || ""),
    safeString_(code || "").trim() || normalize_(productName || "")
  ].filter(Boolean).join("|");
}

function dispatchSentinelSelfTest_(input) {
  requireOperatorKey_(input && input.key);

  const commandCenterUrl = safeString_(input && (input.commandCenterUrl || input.command_center_url)).trim()
    || "https://chasingmajors.github.io/cm-chat-prototype/command-center/";
  const startedAt = new Date().toISOString();

  const token = PropertiesService.getScriptProperties().getProperty(CM_GITHUB_TOKEN_PROPERTY);
  if (!token) {
    return {
      ok: false,
      error: "Missing Script Property " + CM_GITHUB_TOKEN_PROPERTY + ". Add a GitHub token with Actions workflow permission."
    };
  }

  const apiUrl = githubApiUrl_("/actions/workflows/" + encodeURIComponent(CM_SENTINEL_TEST_WORKFLOW) + "/dispatches");
  const payload = {
    ref: CM_VISUAL_TEST_BRANCH,
    inputs: {
      command_center_url: commandCenterUrl
    }
  };

  const res = githubFetch_(apiUrl, token, {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify(payload)
  });

  const status = res.getResponseCode();
  const text = res.getContentText();
  let response = {};
  try {
    response = text ? JSON.parse(text) : {};
  } catch (err) {
    response = { raw: text };
  }

  if (status < 200 || status >= 300) {
    return {
      ok: false,
      status_code: status,
      error: "GitHub Sentinel workflow dispatch failed with " + status,
      response: response
    };
  }

  const workflowUrl = "https://github.com/"
    + CM_VISUAL_TEST_OWNER
    + "/"
    + CM_VISUAL_TEST_REPO
    + "/actions/workflows/"
    + CM_SENTINEL_TEST_WORKFLOW;

  return {
    ok: true,
    status: "queued",
    started_at: startedAt,
    command_center_url: commandCenterUrl,
    workflow_url: workflowUrl,
    actions_url: "https://github.com/" + CM_VISUAL_TEST_OWNER + "/" + CM_VISUAL_TEST_REPO + "/actions",
    note: "Sentinel command center test queued. GitHub may take a few seconds to show the new run."
  };
}

function getSentinelSelfTestStatus_(input) {
  requireOperatorKey_(input && input.key);

  const startedAt = safeString_(input && (input.startedAt || input.started_at)).trim();
  const token = PropertiesService.getScriptProperties().getProperty(CM_GITHUB_TOKEN_PROPERTY);
  if (!token) {
    return {
      ok: false,
      error: "Missing Script Property " + CM_GITHUB_TOKEN_PROPERTY + ". Add a GitHub token with Actions workflow permission."
    };
  }

  const apiUrl = githubApiUrl_("/actions/workflows/" + encodeURIComponent(CM_SENTINEL_TEST_WORKFLOW) + "/runs?event=workflow_dispatch&per_page=25");
  const res = githubFetch_(apiUrl, token, { method: "get" });
  const status = res.getResponseCode();
  const text = res.getContentText();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch (err) {
    data = { raw: text };
  }

  if (status < 200 || status >= 300) {
    return {
      ok: false,
      status_code: status,
      error: "GitHub Sentinel workflow status lookup failed with " + status,
      response: data
    };
  }

  const run = findSentinelSelfTestRun_(data.workflow_runs || [], startedAt);
  if (!run) {
    return {
      ok: true,
      status: "queued",
      conclusion: "",
      result: "queued",
      note: "No matching Sentinel GitHub run is visible yet."
    };
  }

  return {
    ok: true,
    status: run.status || "",
    conclusion: run.conclusion || "",
    result: run.conclusion === "success"
      ? "passed"
      : run.conclusion === "failure"
        ? "failed"
        : (run.status || "running"),
    run_id: run.id || "",
    run_number: run.run_number || "",
    run_url: run.html_url || "",
    created_at: run.created_at || "",
    updated_at: run.updated_at || "",
    head_sha: run.head_sha || "",
    display_title: run.display_title || run.name || ""
  };
}

function findSentinelSelfTestRun_(runs, startedAt) {
  const startedMs = startedAt ? Date.parse(startedAt) : 0;
  const matches = (runs || []).filter(function(run) {
    const title = normalize_(run.display_title || run.name || "");
    if (title.indexOf("sentinel command center test") === -1) return false;

    if (startedMs) {
      const createdMs = Date.parse(run.created_at || "");
      if (Number.isFinite(createdMs) && createdMs < startedMs - 120000) return false;
    }

    return true;
  });

  return matches.length ? matches[0] : null;
}

function loadAgentMemory_(input) {
  requireOperatorKey_(input && input.key);

  const token = PropertiesService.getScriptProperties().getProperty(CM_GITHUB_TOKEN_PROPERTY);
  if (!token) throw new Error("Missing Script Property " + CM_GITHUB_TOKEN_PROPERTY + ".");

  const existing = getGitHubContentFile_(CM_AGENT_MEMORY_PATH, token, CM_AGENT_MEMORY_BRANCH);
  if (!existing.exists) {
    return {
      ok: true,
      has_memory: false,
      memory: null,
      path: CM_AGENT_MEMORY_PATH,
      updated_at: new Date().toISOString()
    };
  }

  let memory = {};
  try {
    memory = JSON.parse(existing.text || "{}");
  } catch (err) {
    throw new Error("Saved agent memory JSON could not be parsed.");
  }

  return {
    ok: true,
    has_memory: true,
    memory: memory,
    path: CM_AGENT_MEMORY_PATH,
    sha: existing.sha || "",
    updated_at: new Date().toISOString()
  };
}

function saveAgentMemory_(input) {
  requireOperatorKey_(input && input.key);

  const memory = input && input.memory;
  if (!memory || memory.schema !== "agent_memory_v1") {
    throw new Error("Missing valid agent memory payload.");
  }

  const token = PropertiesService.getScriptProperties().getProperty(CM_GITHUB_TOKEN_PROPERTY);
  if (!token) throw new Error("Missing Script Property " + CM_GITHUB_TOKEN_PROPERTY + ".");

  const payload = shallowClone_(memory);
  payload.saved_at = new Date().toISOString();
  payload.saved_by = "cm_command_center_operator";

  ensureGitHubBranch_(CM_AGENT_MEMORY_BRANCH, token);
  const result = putGitHubContentJson_(CM_AGENT_MEMORY_PATH, payload, token, "Save Command Center agent memory", CM_AGENT_MEMORY_BRANCH);

  return {
    ok: true,
    path: CM_AGENT_MEMORY_PATH,
    sha: result.sha || "",
    commit: result.commit || "",
    saved_at: payload.saved_at
  };
}

function runScheduledSourceWatch_(input) {
  requireOperatorKey_(input && input.key);

  const fastSweep = shouldUseFastAgentSweep_(input);
  const mode = fastSweep ? "quick_json" : (input && input.mode ? input.mode : "deep_sheets");
  const watch = runSourceWatch_(mode);
  const memory = loadOrCreateAgentMemoryForSchedule_(input && input.key);
  const sourceIgnores = memory.source_ignores || {};
  const skippedIgnored = (watch.items || []).filter(function(item) {
    return isMemorySourceIgnored_(item, sourceIgnores);
  }).length;
  const actionable = (watch.items || []).filter(function(item) {
    if (isMemorySourceIgnored_(item, sourceIgnores)) return false;
    return item.status === "missing" || item.status === "needs_review" || item.status === "possible_update";
  });
  const now = new Date().toISOString();

  memory.agent_actions = mergeScheduledSourceActions_(memory.agent_actions || [], actionable, now, watch.mode);
  memory.activity_log = prependMemoryActivity_(memory.activity_log || [], {
    id: "log_" + Date.now(),
    ts: now,
    type: "source_watch",
    title: "Scheduled Source Watch complete",
    detail: actionable.length + " actionable source items found from " + watch.coverage_source + "." + (skippedIgnored ? " " + skippedIgnored + " admin-ignored source item(s) skipped." : ""),
    status: actionable.length ? "needs_review" : "clear",
    product: "",
    source: "operator_backend"
  });
  memory.saved_at = now;

  const saveResult = saveAgentMemory_({
    key: input && input.key,
    memory: memory
  });

  return {
    ok: true,
    mode: watch.mode,
    coverage_source: watch.coverage_source,
    fetched_count: watch.fetched_count,
    actionable_count: actionable.length,
    summary: watch.summary || {},
    memory_path: saveResult.path,
    memory_sha: saveResult.sha,
    updated_at: now
  };
}

function runPrvSyncPublishForSchedule_(key) {
  let publish = {};
  let publishOk = false;
  let detail = "";

  try {
    publish = publishPrvVaultStaticData_({
      key: key,
      code: ""
    });
    publishOk = !!(publish && publish.ok);
    detail = publishOk
      ? "Scheduled PRV JSON sync completed."
      : publish && publish.error
        ? publish.error
        : "Scheduled PRV JSON sync returned a review response.";
  } catch (err) {
    publish = {
      ok: false,
      error: err && err.message ? err.message : String(err),
      stack: err && err.stack ? String(err.stack).slice(0, 2000) : ""
    };
    detail = publish.error;
  }

  return {
    ok: publishOk,
    status: publishOk ? "validated" : "failed",
    publish: publish,
    detail: detail
  };
}

function applyScheduledPrvSyncResultToMemory_(memory, sync, now) {
  const incidentId = "prv_sync_incident_full_vault";
  const actions = Array.isArray(memory.agent_actions) ? memory.agent_actions.slice() : [];
  let existing = null;
  const publishOk = !!(sync && sync.ok);
  const detail = sync && sync.detail ? sync.detail : "";

  actions.forEach(function(action) {
    if (action && action.id === incidentId) existing = action;
  });

  if (publishOk) {
    if (existing) {
      existing.status = "validated";
      existing.executionResult = "Scheduled PRV full JSON sync completed through Static Data Exporter.";
      existing.validationResult = detail;
      existing.recommendedAction = "No admin action needed unless a specific PRV product fails public validation.";
      existing.updatedAt = now;
    }
  } else {
    const patch = {
      id: incidentId,
      type: "prv_sync_incident",
      source: "scheduled_prv_sync",
      product: "Print Run Vault JSON Sync",
      sport: "",
      code: "prv_full_sync",
      riskLevel: "high",
      status: "failed",
      recommendedAction: "Run Agent Cycle to let Sentinel retry PRV JSON sync once. If it fails again, inspect Static Data Exporter logs and GitHub publish permissions.",
      adminDecision: "",
      executionResult: "Scheduled PRV full JSON sync failed.",
      validationResult: detail,
      runUrl: "",
      sourceUrl: "",
      createdAt: existing && existing.createdAt ? existing.createdAt : now,
      updatedAt: now
    };
    if (existing) Object.assign(existing, patch);
    else actions.unshift(patch);
  }

  memory.agent_actions = actions.slice(0, 80);
  memory.activity_log = prependMemoryActivity_(memory.activity_log || [], {
    id: "log_" + Date.now(),
    ts: now,
    type: "prv_sync",
    title: publishOk ? "Scheduled PRV sync complete" : "Scheduled PRV sync failed",
    detail: detail,
    status: publishOk ? "validated" : "failed",
    product: "Print Run Vault",
    source: "operator_backend"
  });
  memory.saved_at = now;
  return memory;
}

function runScheduledPrvSync_(input) {
  requireOperatorKey_(input && input.key);

  const now = new Date().toISOString();
  const sync = runPrvSyncPublishForSchedule_(input && input.key);
  const memory = applyScheduledPrvSyncResultToMemory_(
    loadOrCreateAgentMemoryForSchedule_(input && input.key),
    sync,
    now
  );

  let saveResult = {};
  try {
    saveResult = saveAgentMemory_({
      key: input && input.key,
      memory: memory
    });
  } catch (err) {
    saveResult = {
      ok: false,
      error: err && err.message ? err.message : String(err)
    };
  }

  return {
    ok: sync.ok,
    status: sync.status,
    publish: sync.publish,
    incident_created: !sync.ok,
    memory_path: saveResult.path || "",
    memory_sha: saveResult.sha || "",
    memory_error: saveResult.error || "",
    updated_at: now
  };
}

function runScheduledAgentSweep_(input) {
  requireOperatorKey_(input && input.key);

  const now = new Date().toISOString();
  const fastSweep = shouldUseFastAgentSweep_(input);
  const mode = fastSweep ? "quick_json" : (input && input.mode ? input.mode : "deep_sheets");
  let checklistWatch = {};
  let prvWatch = {};
  let prvSync = {};
  let checklistError = "";
  let prvError = "";

  try {
    checklistWatch = runSourceWatch_(mode);
  } catch (err) {
    checklistError = err && err.message ? err.message : String(err);
    checklistWatch = {
      ok: false,
      mode: mode,
      coverage_source: mode === "quick_json" ? "public_json" : "google_sheets",
      fetched_count: 0,
      summary: {},
      items: [],
      error: checklistError
    };
  }

  try {
    prvWatch = runPrvSourceWatch_("quick_json");
  } catch (err) {
    prvError = err && err.message ? err.message : String(err);
    prvWatch = {
      ok: false,
      mode: "quick_json",
      coverage_source: "public_vault_json",
      fetched_count: 0,
      summary: {},
      items: [],
      error: prvError
    };
  }

  const skipPrvSync = shouldSkipAgentSweepPrvSync_(input);
  prvSync = skipPrvSync
    ? {
      ok: true,
      status: "skipped",
      detail: "PRV sync skipped for fast agent sweep. Use Sync PRV JSON or scheduled PRV sync for full PRV publish validation.",
      publish: {
        ok: true,
        skipped: true
      }
    }
    : runPrvSyncPublishForSchedule_(input && input.key);

  const memory = loadOrCreateAgentMemoryForSchedule_(input && input.key);
  const sourceIgnores = memory.source_ignores || {};
  const checklistItems = checklistWatch.items || [];
  const prvItems = prvWatch.items || [];
  const skippedChecklistIgnored = checklistItems.filter(function(item) {
    return isMemorySourceIgnored_(item, sourceIgnores);
  }).length;
  const skippedPrvIgnored = prvItems.filter(function(item) {
    return isMemorySourceIgnored_(item, sourceIgnores);
  }).length;
  const checklistActionable = checklistItems.filter(function(item) {
    if (isMemorySourceIgnored_(item, sourceIgnores)) return false;
    return item.status === "missing" || item.status === "needs_review" || item.status === "possible_update";
  });
  const prvActionable = prvItems.filter(function(item) {
    if (isMemorySourceIgnored_(item, sourceIgnores)) return false;
    return item.status === "missing" || item.status === "needs_review" || item.status === "possible_update" || item.status === "known_issue";
  });

  memory.agent_actions = mergeScheduledSourceActions_(memory.agent_actions || [], checklistActionable, now, checklistWatch.mode || mode);
  memory.agent_actions = mergeScheduledPrvActions_(memory.agent_actions || [], prvActionable, now, prvWatch.mode || "quick_json");
  applyScheduledPrvSyncResultToMemory_(memory, prvSync, now);

  const autoResult = maybeRunScheduledAutoActions_(
    memory,
    input && input.key,
    now,
    getScheduledAutoActionLimit_(input),
    !!(input && (input.adminApprovedRun || input.admin_approved_run))
  );

  const detailParts = [
    "Checklist: " + checklistActionable.length + " actionable from " + (checklistWatch.fetched_count || 0) + " checked.",
    "PRV: " + prvActionable.length + " actionable from " + (prvWatch.fetched_count || 0) + " checked.",
    "PRV sync: " + (prvSync.status === "skipped" ? "skipped for fast sweep." : (prvSync.ok ? "passed." : "failed."))
  ];
  const sportInference = getSportInferenceSelfTest_();
  if (!sportInference.ok) {
    detailParts.push("Sport inference guard failed: " + sportInference.failed.map(function(item) {
      return item.title + " expected " + item.expected + " got " + item.actual;
    }).join("; "));
  }
  if (skippedChecklistIgnored || skippedPrvIgnored) {
    detailParts.push((skippedChecklistIgnored + skippedPrvIgnored) + " admin-ignored source item(s) skipped.");
  }
  if (autoResult && autoResult.ran) {
    detailParts.push("Auto actions: " + autoResult.count + " run. " + autoResult.summary + (autoResult.queue_count ? " Queue remaining: " + (autoResult.queue_remaining || 0) + "." : ""));
  } else if (autoResult && autoResult.reason) {
    detailParts.push("Auto action: " + autoResult.reason + (autoResult.queue_count ? " Queue count: " + autoResult.queue_count + "." : ""));
  }
  if (checklistError) detailParts.push("Checklist error: " + checklistError);
  if (prvError) detailParts.push("PRV source error: " + prvError);

  const agentReport = buildSentinelAgentReport_({
    now: now,
    checklistWatch: checklistWatch,
    prvWatch: prvWatch,
    checklistActionable: checklistActionable,
    prvActionable: prvActionable,
    checklistError: checklistError,
    prvError: prvError,
    prvSync: prvSync,
    autoResult: autoResult,
    sportInference: sportInference,
    skippedIgnored: skippedChecklistIgnored + skippedPrvIgnored
  });
  memory.last_agent_report = agentReport;

  memory.activity_log = prependMemoryActivity_(memory.activity_log || [], {
    id: "log_" + Date.now(),
    ts: now,
    type: "agent_sweep",
    title: "Scheduled Agent Sweep complete",
    detail: detailParts.join(" "),
    status: checklistActionable.length || prvActionable.length || !prvSync.ok || !sportInference.ok ? "needs_review" : "validated",
    product: "",
    source: "operator_backend"
  });

  const alertResult = maybeSendSentinelSweepAlert_({
    ok: !checklistError && !prvError && !!prvSync.ok && sportInference.ok,
    status: checklistActionable.length || prvActionable.length || !prvSync.ok || !sportInference.ok ? "needs_review" : "validated",
    now: now,
    detail: detailParts.join(" "),
    checklistActionable: checklistActionable,
    prvActionable: prvActionable,
    checklistError: checklistError,
    prvError: prvError,
    prvSync: prvSync,
    autoResult: autoResult,
    report: agentReport,
    sportInference: sportInference
  }, memory);

  memory.saved_at = now;

  let saveResult = {};
  try {
    saveResult = saveAgentMemory_({
      key: input && input.key,
      memory: memory
    });
  } catch (err) {
    saveResult = {
      ok: false,
      error: err && err.message ? err.message : String(err)
    };
  }

  return {
    ok: !checklistError && !prvError && !!prvSync.ok && sportInference.ok,
    status: checklistActionable.length || prvActionable.length || !prvSync.ok || !sportInference.ok ? "needs_review" : "validated",
    mode: checklistWatch.mode || mode,
    checklist: {
      ok: !!checklistWatch.ok,
      coverage_source: checklistWatch.coverage_source || "",
      fetched_count: checklistWatch.fetched_count || 0,
      actionable_count: checklistActionable.length,
      ignored_count: skippedChecklistIgnored,
      summary: checklistWatch.summary || {},
      error: checklistError
    },
    prv: {
      ok: !!prvWatch.ok,
      coverage_source: prvWatch.coverage_source || "",
      fetched_count: prvWatch.fetched_count || 0,
      actionable_count: prvActionable.length,
      ignored_count: skippedPrvIgnored,
      summary: prvWatch.summary || {},
      error: prvError
    },
    prv_sync: {
      ok: !!prvSync.ok,
      status: prvSync.status,
      detail: prvSync.detail,
      publish: prvSync.publish
    },
    auto_action: autoResult && autoResult.primary ? autoResult.primary : autoResult,
    auto_actions: autoResult,
    alert: alertResult,
    report: agentReport,
    sport_inference: sportInference,
    memory_path: saveResult.path || "",
    memory_sha: saveResult.sha || "",
    memory_error: saveResult.error || "",
    updated_at: now
  };
}

function testSentinelAlert_(input) {
  requireOperatorKey_(input && input.key);

  const now = new Date().toISOString();
  const result = sendSentinelAdminAlert_({
    severity: "test",
    title: "CM Sentinel test alert",
    summary: "This is a test alert from CM Sentinel. The agent notification layer is connected.",
    lines: [
      "No action is required.",
      "If you received this, Sentinel can notify admin when an agent sweep finds a problem."
    ],
    dedupeKey: "manual_test_" + now,
    force: true,
    now: now
  });

  return Object.assign({
    ok: true,
    status: "sent"
  }, result || {});
}

function testSentinelAlert() {
  const key = PropertiesService.getScriptProperties().getProperty(CM_OPERATOR_KEY_PROPERTY);
  if (!key) throw new Error("Missing Script Property " + CM_OPERATOR_KEY_PROPERTY + ".");
  return testSentinelAlert_({
    key: key
  });
}

function authorizeSentinelMailAppOnce() {
  const props = PropertiesService.getScriptProperties();
  const email = safeString_(props.getProperty(CM_SENTINEL_ALERT_EMAIL_PROPERTY)).trim() ||
    safeString_(Session.getActiveUser().getEmail()).trim();
  if (!email) throw new Error("Set Script Property " + CM_SENTINEL_ALERT_EMAIL_PROPERTY + " before authorizing MailApp.");

  MailApp.sendEmail({
    to: email,
    subject: "CM Sentinel email authorization",
    body: "MailApp is authorized for CM Sentinel admin alerts."
  });

  return {
    ok: true,
    sent_to: email,
    updated_at: new Date().toISOString()
  };
}

function buildSentinelAgentReport_(input) {
  const now = safeString_(input && input.now).trim() || new Date().toISOString();
  const checklistActionable = Array.isArray(input && input.checklistActionable) ? input.checklistActionable : [];
  const prvActionable = Array.isArray(input && input.prvActionable) ? input.prvActionable : [];
  const auto = input && input.autoResult ? input.autoResult : {};
  const autoList = Array.isArray(auto.results) ? auto.results : auto.primary ? [auto.primary] : auto.ran ? [auto] : [];
  const completed = [];
  const needsAdmin = [];
  const blocked = [];
  const proof = [];

  autoList.forEach(function(item) {
    const status = safeString_(item && item.status).trim();
    const product = safeString_(item && item.product).trim() || safeString_(item && item.type).trim() || "Agent action";
    const detail = safeString_(item && (item.validationResult || item.executionResult || item.error)).trim();
    const line = product + " -> " + (status || "unknown") + (detail ? ": " + detail : "");

    if (status === "validated" || status === "pending_visual_validation") {
      completed.push(line);
      proof.push(line);
    } else if (status === "failed" || status === "known_issue" || status === "blocked") {
      blocked.push(line);
    } else if (status === "needs_admin" || status === "pending_public_validation" || status === "queued" || status === "running") {
      needsAdmin.push(line);
    }
  });

  checklistActionable.forEach(function(item) {
    needsAdmin.push("Checklist review: " + summarizeSourceWatchItem_(item));
  });
  prvActionable.forEach(function(item) {
    needsAdmin.push("PRV review: " + summarizeSourceWatchItem_(item));
  });

  if (input && input.checklistError) blocked.push("Checklist watch failed: " + input.checklistError);
  if (input && input.prvError) blocked.push("PRV watch failed: " + input.prvError);
  if (input && input.prvSync && input.prvSync.ok === false) blocked.push("PRV JSON sync failed: " + (input.prvSync.detail || input.prvSync.error || "No detail returned."));
  if (input && input.sportInference && input.sportInference.ok === false) {
    blocked.push("Sport inference guard failed: " + Number(input.sportInference.failed_count || 0) + " failure(s).");
  }

  const status = blocked.length
    ? "issue"
    : needsAdmin.length
      ? "needs_admin"
      : completed.length
        ? "progress"
        : "clear";
  const nextStep = blocked.length
    ? "Review blocked items first. Sentinel created/kept them out of full-auto until an admin or engineering fix is safe."
    : needsAdmin.length
      ? "Review the top needs-admin item, approve only if the source and target sheet/product are correct, then run Agent Cycle."
      : completed.length
        ? "No admin action needed. Let Sentinel continue daily monitoring and visual validation."
        : "No immediate action. Sentinel can run again on schedule.";

  return {
    ok: status !== "issue",
    status: status,
    generated_at: now,
    checked: {
      checklist_count: Number(input && input.checklistWatch && input.checklistWatch.fetched_count || 0),
      prv_count: Number(input && input.prvWatch && input.prvWatch.fetched_count || 0),
      skipped_ignored: Number(input && input.skippedIgnored || 0)
    },
    completed_count: completed.length,
    needs_admin_count: needsAdmin.length,
    blocked_count: blocked.length,
    completed: completed.slice(0, 12),
    needs_admin: needsAdmin.slice(0, 12),
    blocked: blocked.slice(0, 12),
    proof: proof.slice(0, 12),
    next_step: nextStep,
    summary: "Checked " + Number(input && input.checklistWatch && input.checklistWatch.fetched_count || 0) + " checklist source item(s) and " + Number(input && input.prvWatch && input.prvWatch.fetched_count || 0) + " PRV source item(s). " +
      completed.length + " completed/progress item(s), " + needsAdmin.length + " needs-admin item(s), " + blocked.length + " blocked/issue item(s)."
  };
}

function summarizeSourceWatchItem_(item) {
  item = item || {};
  const title = safeString_(item.title || item.product || item.display_name || item.code).trim() || "Unknown product";
  const sport = safeString_(item.sport).trim();
  const status = safeString_(item.status).trim() || "review";
  const found = safeString_(item.found || item.source || item.coverage_source).trim();
  const pieces = [title];
  if (sport) pieces.push(sport);
  pieces.push(status);
  if (found) pieces.push("found: " + found);
  return pieces.join(" | ");
}

function maybeSendSentinelSweepAlert_(sweep, memory) {
  const now = safeString_(sweep && sweep.now).trim() || new Date().toISOString();
  const report = sweep && sweep.report ? sweep.report : null;
  const lines = [];
  const criticalLines = [];
  const reviewLines = [];
  const repairLines = [];

  if (sweep && sweep.checklistError) criticalLines.push("Checklist source watch failed: " + sweep.checklistError);
  if (sweep && sweep.prvError) criticalLines.push("PRV source watch failed: " + sweep.prvError);
  if (sweep && sweep.prvSync && sweep.prvSync.ok === false) criticalLines.push("PRV JSON sync failed: " + (sweep.prvSync.detail || sweep.prvSync.error || "No detail returned."));
  if (sweep && sweep.sportInference && sweep.sportInference.ok === false) {
    criticalLines.push("Sport inference guard failed for " + Number(sweep.sportInference.failed_count || 0) + " case(s).");
  }

  const auto = sweep && sweep.autoResult ? sweep.autoResult : {};
  const autoList = Array.isArray(auto.results) ? auto.results : auto.primary ? [auto.primary] : auto.ran ? [auto] : [];
  autoList.forEach(function(item) {
    const status = safeString_(item && item.status).trim();
    const product = safeString_(item && item.product).trim() || safeString_(item && item.type).trim() || "Agent action";
    const detail = safeString_(item && (item.validationResult || item.executionResult || item.error)).trim();
    if (status === "failed" || status === "known_issue" || status === "needs_admin" || status === "blocked") {
      reviewLines.push(product + " -> " + status + (detail ? ": " + detail : ""));
    } else if (status === "validated" || status === "pending_visual_validation") {
      repairLines.push(product + " -> " + status + (detail ? ": " + detail : ""));
    }
  });

  const checklistActionable = Array.isArray(sweep && sweep.checklistActionable) ? sweep.checklistActionable : [];
  const prvActionable = Array.isArray(sweep && sweep.prvActionable) ? sweep.prvActionable : [];
  checklistActionable.slice(0, 5).forEach(function(item) {
    reviewLines.push("Checklist needs review: " + (item.title || item.product || item.code || "Unknown product") + " (" + (item.status || "review") + ")");
  });
  prvActionable.slice(0, 5).forEach(function(item) {
    reviewLines.push("PRV needs review: " + (item.title || item.product || item.code || "Unknown product") + " (" + (item.status || "review") + ")");
  });

  if (!criticalLines.length && !reviewLines.length) {
    return {
      ok: true,
      status: "not_needed",
      detail: repairLines.length ? "Agent repairs recorded; no admin escalation needed." : "Sweep had no alert-worthy issues."
    };
  }

  if (criticalLines.length) {
    lines.push("Critical:");
    criticalLines.forEach(function(line) { lines.push("- " + line); });
  }
  if (reviewLines.length) {
    lines.push("Needs admin:");
    reviewLines.slice(0, 10).forEach(function(line) { lines.push("- " + line); });
    if (reviewLines.length > 10) lines.push("- +" + (reviewLines.length - 10) + " more review item(s) in CM Sentinel.");
  }
  if (repairLines.length) {
    lines.push("Agent progress:");
    repairLines.slice(0, 5).forEach(function(line) { lines.push("- " + line); });
  }
  if (report && report.next_step) {
    lines.push("Next step:");
    lines.push("- " + report.next_step);
  }
  if (report && report.summary) {
    lines.push("Report:");
    lines.push("- " + report.summary);
  }

  const severity = criticalLines.length ? "critical" : "needs_review";
  const title = severity === "critical" ? "CM Sentinel needs admin now" : "CM Sentinel found items for admin review";
  const summary = (sweep && sweep.detail) ? sweep.detail : "Agent sweep completed with items needing review.";
  const dedupeKey = [
    severity,
    criticalLines.join("|"),
    reviewLines.slice(0, 8).join("|")
  ].join("::");

  const alert = sendSentinelAdminAlert_({
    severity: severity,
    title: title,
    summary: summary,
    lines: lines,
    dedupeKey: dedupeKey,
    now: now
  });

  if (memory && alert && alert.status !== "skipped_no_destination" && alert.status !== "deduped") {
    memory.activity_log = prependMemoryActivity_(memory.activity_log || [], {
      id: "log_" + Date.now() + "_alert",
      ts: now,
      type: "admin_alert",
      title: title,
      detail: alert.detail || summary,
      status: alert.ok ? "sent" : "failed",
      product: "",
      source: "operator_backend"
    });
  }

  return alert;
}

function sendSentinelAdminAlert_(alert) {
  const props = PropertiesService.getScriptProperties();
  const email = safeString_(props.getProperty(CM_SENTINEL_ALERT_EMAIL_PROPERTY)).trim();
  const webhookUrl = safeString_(props.getProperty(CM_SENTINEL_ALERT_WEBHOOK_URL_PROPERTY)).trim();
  const smsWebhookUrl = safeString_(props.getProperty(CM_SENTINEL_ALERT_SMS_WEBHOOK_URL_PROPERTY)).trim();
  const now = safeString_(alert && alert.now).trim() || new Date().toISOString();
  const title = safeString_(alert && alert.title).trim() || "CM Sentinel alert";
  const summary = safeString_(alert && alert.summary).trim();
  const lines = Array.isArray(alert && alert.lines) ? alert.lines : [];
  const body = [summary].concat(lines).filter(Boolean).join("\n");
  const dedupeKey = hashSentinelAlertKey_(safeString_(alert && alert.dedupeKey).trim() || title + "\n" + body);

  if (!alert.force && isSentinelAlertDeduped_(props, dedupeKey, now)) {
    return {
      ok: true,
      status: "deduped",
      detail: "Alert already sent recently."
    };
  }

  if (!email && !webhookUrl && !smsWebhookUrl) {
    return {
      ok: true,
      status: "skipped_no_destination",
      detail: "Set " + CM_SENTINEL_ALERT_EMAIL_PROPERTY + ", " + CM_SENTINEL_ALERT_WEBHOOK_URL_PROPERTY + ", or " + CM_SENTINEL_ALERT_SMS_WEBHOOK_URL_PROPERTY + " to send external alerts."
    };
  }

  const failures = [];
  const sent = [];
  const payload = {
    app: "CM Sentinel",
    severity: alert && alert.severity || "needs_review",
    title: title,
    summary: summary,
    body: body,
    lines: lines,
    timestamp: now
  };

  if (email) {
    try {
      MailApp.sendEmail({
        to: email,
        subject: title,
        body: body || title
      });
      sent.push("email");
    } catch (err) {
      failures.push("email: " + (err && err.message ? err.message : String(err)));
    }
  }

  if (webhookUrl) {
    const result = postSentinelAlertWebhook_(webhookUrl, payload);
    if (result.ok) sent.push("webhook");
    else failures.push("webhook: " + result.error);
  }

  if (smsWebhookUrl) {
    const smsPayload = Object.assign({}, payload, {
      body: (title + ": " + summary).slice(0, 280)
    });
    const result = postSentinelAlertWebhook_(smsWebhookUrl, smsPayload);
    if (result.ok) sent.push("sms_webhook");
    else failures.push("sms_webhook: " + result.error);
  }

  if (sent.length) {
    props.setProperty(CM_SENTINEL_ALERT_LAST_KEY_PROPERTY, dedupeKey);
    props.setProperty(CM_SENTINEL_ALERT_LAST_AT_PROPERTY, now);
  }

  return {
    ok: failures.length === 0,
    status: failures.length ? "partial_or_failed" : "sent",
    sent: sent,
    failures: failures,
    detail: sent.length ? "Alert sent via " + sent.join(", ") + "." : failures.join(" ")
  };
}

function postSentinelAlertWebhook_(url, payload) {
  try {
    const res = UrlFetchApp.fetch(url, {
      method: "post",
      contentType: "application/json",
      muteHttpExceptions: true,
      payload: JSON.stringify(payload || {})
    });
    const status = res.getResponseCode();
    if (status < 200 || status >= 300) {
      return {
        ok: false,
        error: "HTTP " + status + ": " + res.getContentText().slice(0, 240)
      };
    }
    return {
      ok: true,
      status: status
    };
  } catch (err) {
    return {
      ok: false,
      error: err && err.message ? err.message : String(err)
    };
  }
}

function isSentinelAlertDeduped_(props, key, now) {
  const lastKey = safeString_(props.getProperty(CM_SENTINEL_ALERT_LAST_KEY_PROPERTY)).trim();
  const lastAt = safeString_(props.getProperty(CM_SENTINEL_ALERT_LAST_AT_PROPERTY)).trim();
  if (!lastKey || !lastAt || lastKey !== key) return false;
  const lastMs = new Date(lastAt).getTime();
  const nowMs = new Date(now).getTime();
  if (!lastMs || !nowMs) return false;
  return nowMs - lastMs < CM_SENTINEL_ALERT_DEDUPE_MINUTES * 60 * 1000;
}

function hashSentinelAlertKey_(value) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, value || "");
  return bytes.map(function(byte) {
    const n = byte < 0 ? byte + 256 : byte;
    return ("0" + n.toString(16)).slice(-2);
  }).join("");
}


function installDailyAgentSweepTrigger_(input) {
  requireOperatorKey_(input && input.key);

  const hourRaw = Number(input && (input.hour || input.atHour || input.at_hour || 9));
  const hour = Number.isFinite(hourRaw) ? Math.max(0, Math.min(23, Math.floor(hourRaw))) : 9;
  const existing = ScriptApp.getProjectTriggers().filter(function(trigger) {
    return trigger && trigger.getHandlerFunction && trigger.getHandlerFunction() === "runScheduledAgentSweepTrigger";
  });

  let created = false;
  if (!existing.length) {
    ScriptApp.newTrigger("runScheduledAgentSweepTrigger")
      .timeBased()
      .everyDays(1)
      .atHour(hour)
      .create();
    created = true;
  }

  const after = ScriptApp.getProjectTriggers().filter(function(trigger) {
    return trigger && trigger.getHandlerFunction && trigger.getHandlerFunction() === "runScheduledAgentSweepTrigger";
  });

  return {
    ok: true,
    status: created ? "installed" : "already_installed",
    handler: "runScheduledAgentSweepTrigger",
    cadence: "daily",
    hour: hour,
    trigger_count: after.length,
    message: created
      ? "Daily CM Sentinel agent sweep trigger installed."
      : "Daily CM Sentinel agent sweep trigger already exists.",
    updated_at: new Date().toISOString()
  };
}

function runScheduledPrvSyncTrigger() {
  const key = PropertiesService.getScriptProperties().getProperty(CM_OPERATOR_KEY_PROPERTY);
  if (!key) {
    const result = {
      ok: false,
      error: "Missing Script Property " + CM_OPERATOR_KEY_PROPERTY + ". Scheduled PRV sync did not run.",
      updated_at: new Date().toISOString()
    };
    Logger.log(JSON.stringify(result));
    return result;
  }

  try {
    return runScheduledPrvSync_({ key: key });
  } catch (err) {
    const result = {
      ok: false,
      error: err && err.message ? err.message : String(err),
      stack: err && err.stack ? String(err.stack).slice(0, 2000) : "",
      updated_at: new Date().toISOString()
    };
    Logger.log("Scheduled PRV sync trigger failed: " + JSON.stringify(result));
    return result;
  }
}

function shouldSkipAgentSweepPrvSync_(input) {
  const raw = safeString_(input && (input.skipPrvSync || input.skip_prv_sync || input.fast || input.fastMode || input.fast_mode)).trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes" || raw === "fast";
}

function shouldUseFastAgentSweep_(input) {
  const raw = safeString_(input && (input.fast || input.fastMode || input.fast_mode)).trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes" || raw === "fast";
}

function runScheduledAgentSweepTrigger() {
  const key = PropertiesService.getScriptProperties().getProperty(CM_OPERATOR_KEY_PROPERTY);
  if (!key) {
    const result = {
      ok: false,
      error: "Missing Script Property " + CM_OPERATOR_KEY_PROPERTY + ". Scheduled Agent Sweep did not run.",
      updated_at: new Date().toISOString()
    };
    Logger.log(JSON.stringify(result));
    return result;
  }

  try {
    return runScheduledAgentSweep_({
      key: key,
      mode: "deep_sheets",
      maxAutoActions: CM_SCHEDULED_AUTO_ACTION_LIMIT
    });
  } catch (err) {
    const result = {
      ok: false,
      error: err && err.message ? err.message : String(err),
      stack: err && err.stack ? String(err.stack).slice(0, 2000) : "",
      updated_at: new Date().toISOString()
    };
    Logger.log("Scheduled Agent Sweep trigger failed: " + JSON.stringify(result));
    return result;
  }
}

function getScheduledAutoActionLimit_(input) {
  const raw = Number(input && (input.maxAutoActions || input.max_auto_actions || input.autoLimit || input.auto_limit || 1));
  if (!raw || raw < 1) return 1;
  return Math.min(CM_MANUAL_AUTO_ACTION_LIMIT, Math.floor(raw));
}

function maybeRunScheduledAutoActions_(memory, key, now, maxActions, adminApprovedRun) {
  const mode = safeString_(memory && memory.autonomy_mode).trim() || "approval_required";
  const limit = Math.max(1, Math.min(CM_MANUAL_AUTO_ACTION_LIMIT, Number(maxActions || 1)));
  const queuedIds = normalizeAgentRunQueue_(memory);

  if (mode !== "full_auto" && mode !== "guarded_auto" && !adminApprovedRun) {
    return {
      ran: false,
      count: 0,
      mode: mode,
      queue_count: queuedIds.length,
      results: [],
      reason: "Auto execution is off."
    };
  }

  const results = [];
  for (let i = 0; i < limit; i++) {
    const result = maybeRunScheduledAutoAction_(memory, key, now, adminApprovedRun);
    if (!result || !result.ran) {
      if (!results.length) {
        return {
          ran: false,
          count: 0,
          mode: mode,
          queue_count: queuedIds.length,
          results: [],
          reason: result && result.reason ? result.reason : "No safe auto-executable action found."
        };
      }
      break;
    }

    results.push(result);

    removeResolvedAgentRunQueueItems_(memory);
    const hasMoreQueuedWork = normalizeAgentRunQueue_(memory).some(function(id) {
      return !!findMemoryActionById_(memory.agent_actions || [], id);
    });
    const status = safeString_(result.status).trim().toLowerCase();
    const canContinue = result.validated || status === "validated" || status === "pending_visual_validation";
    if (!canContinue && !hasMoreQueuedWork) break;
  }

  removeResolvedAgentRunQueueItems_(memory);
  return {
    ran: results.length > 0,
    count: results.length,
    mode: mode,
    queue_count: queuedIds.length,
    queue_remaining: normalizeAgentRunQueue_(memory).length,
    primary: results[0] || null,
    results: results,
    summary: results.map(function(result) {
      const detail = safeString_(result.validationResult || result.executionResult || "").slice(0, 120);
      return (result.product || result.type || "action") + " -> " + (result.status || "completed") + (detail ? " (" + detail + ")" : "");
    }).join("; "),
    reason: results.length ? "" : "No safe auto-executable action found."
  };
}

function maybeRunScheduledAutoAction_(memory, key, now, adminApprovedRun) {
  const mode = safeString_(memory && memory.autonomy_mode).trim() || "approval_required";
  if (mode !== "full_auto" && mode !== "guarded_auto" && !adminApprovedRun) {
    return {
      ran: false,
      mode: mode,
      reason: "Auto execution is off."
    };
  }

  const actions = Array.isArray(memory.agent_actions) ? memory.agent_actions : [];
  normalizeQueuedSourceImportActions_(actions, now);
  normalizeStaleVisualFailureActions_(actions, now);

  const bucketRepair = runScheduledChecklistBucketRepairIfAvailable_(memory, key, now);
  if (bucketRepair && bucketRepair.ran) return bucketRepair;

  const action = findNextScheduledAutoAction_(actions, memory);
  if (!action) {
    return {
      ran: false,
      mode: mode,
      queue_count: normalizeAgentRunQueue_(memory).length,
      reason: normalizeAgentRunQueue_(memory).length
        ? "Queued actions exist, but none have a safe executable next step yet."
        : "No safe auto-executable action found."
    };
  }

  applyRunQueueApprovalToMemoryAction_(memory, action, now);
  const actionStatus = safeString_(action.status).trim().toLowerCase();
  const wasPendingPublicValidation = actionStatus === "pending_public_validation";
  const wasPendingVisualValidation = actionStatus === "pending_visual_validation";
  const wasVisualInFlight = (actionStatus === "queued" || actionStatus === "running" || actionStatus === "in_progress") &&
    safeString_(action.validationResult).toLowerCase().indexOf("visual") > -1;
  const isCoverageOnlyAudit = (action.type === "backend_data_issue" || action.source === "deep_backend_audit") &&
    !!safeString_(action.code).trim();
  if ((mode === "guarded_auto" || adminApprovedRun) && actionStatus !== "pending_public_validation" && !wasPendingVisualValidation && !wasVisualInFlight) {
    return {
      ran: false,
      mode: mode,
      action_id: action.id,
      product: action.product || "",
      reason: "This run only self-heals pending public or visual validation. Switch to Full auto for approved writes."
    };
  }

  const safety = validateScheduledAutoActionSafety_(action);
  if (!safety.ok) {
    patchMemoryAction_(actions, action.id, {
      status: "known_issue",
      executionResult: "Full-auto guardrail blocked execution.",
      validationResult: safety.reason,
      updatedAt: now
    });
    memory.activity_log = prependMemoryActivity_(memory.activity_log || [], {
      id: "log_" + Date.now(),
      ts: now,
      type: "auto_action",
      title: "Full-auto action blocked",
      detail: (action.product || action.type || "Action") + ": " + safety.reason,
      status: "needs_review",
      product: action.product || "",
      source: "operator_backend"
    });
    return {
      ran: false,
      mode: mode,
      action_id: action.id,
      product: action.product || "",
      reason: safety.reason
    };
  }

  patchMemoryAction_(actions, action.id, {
    status: "running",
    executionResult: "Full-auto execution started.",
    validationResult: "Running product-scoped write, publish, and published JSON validation.",
    updatedAt: now
  });

  let result = {};
  try {
    if (wasPendingVisualValidation || wasVisualInFlight) {
      result = runScheduledVisualAutoAction_(action, key);
    } else if (isCoverageOnlyAudit || ((action.type === "source_import" || action.type === "checklist_publish" || action.type === "backend_data_issue") && wasPendingPublicValidation)) {
      result = runScheduledChecklistPendingValidationAction_(action, key);
    } else if (action.type === "source_import") {
      result = runScheduledChecklistAutoAction_(action, key);
    } else if (action.type === "prv_source_review") {
      result = runScheduledPrvAutoAction_(action, key);
    } else {
      result = {
        ok: false,
        status: "needs_review",
        error: "Unsupported full-auto action type: " + action.type
      };
    }
  } catch (err) {
    result = {
      ok: false,
      status: "failed",
      error: err && err.message ? err.message : String(err),
      stack: err && err.stack ? String(err.stack).slice(0, 1200) : ""
    };
  }

  const resultStatus = safeString_(result.status).trim().toLowerCase();
  const finalStatus = result.ok && result.pendingVisualValidation
    ? "pending_visual_validation"
    : result.ok && result.validated
    ? "validated"
    : resultStatus === "queued" || resultStatus === "running" || resultStatus === "in_progress"
      ? resultStatus
    : resultStatus === "pending_public_validation"
      ? "pending_public_validation"
    : result.ok
      ? "needs_admin"
      : resultStatus === "known_issue" || resultStatus === "needs_admin" || resultStatus === "blocked"
        ? resultStatus
        : "failed";
  const executionResult = result.executionResult || result.error || "Full-auto action completed.";
  const validationResult = result.validationResult || result.error || "Validation needs review.";

  patchMemoryAction_(actions, action.id, {
    status: finalStatus,
    sport: result.sport || action.sport || "",
    code: result.code || action.code || "",
    targetBucket: result.targetBucket || action.targetBucket || "",
    pendingValidationAttempts: result.pendingValidationAttempts || action.pendingValidationAttempts || 0,
    executionResult: executionResult,
    validationResult: validationResult,
    visualStartedAt: result.visualStartedAt || action.visualStartedAt || "",
    visualRunUrl: result.runUrl || action.visualRunUrl || "",
    runUrl: result.runUrl || action.runUrl || "",
    repairProof: buildAgentRepairProof_(action, result, finalStatus),
    autoExecutedAt: now,
    updatedAt: now
  });

  if (finalStatus === "failed" && (wasPendingVisualValidation || wasVisualInFlight)) {
    appendVisualFailureFixTask_(memory, action, result, now);
  }

  if (finalStatus === "failed" && wasPendingPublicValidation) {
    appendPublicValidationFixTask_(memory, action, result, now);
  }

  memory.activity_log = prependMemoryActivity_(memory.activity_log || [], {
    id: "log_" + Date.now(),
    ts: now,
    type: "auto_action",
    title: finalStatus === "validated" ? "Full-auto action completed" : finalStatus === "failed" ? "Full-auto action failed" : finalStatus === "pending_public_validation" ? "Full-auto action pending public validation" : finalStatus === "pending_visual_validation" ? "Full-auto action pending visual validation" : "Full-auto action needs review",
    detail: (action.product || action.type || "Action") + ": " + executionResult + " " + validationResult,
    status: finalStatus,
    product: action.product || "",
    source: "operator_backend"
  });

  return {
    ran: true,
    mode: mode,
    from_run_queue: isActionQueuedForAgent_(memory, action.id),
    action_id: action.id,
    product: action.product || "",
    type: action.type || "",
    status: finalStatus,
    ok: !!result.ok,
    validated: !!result.validated,
    pendingVisualValidation: !!result.pendingVisualValidation,
    executionResult: executionResult,
    validationResult: validationResult
  };
}

function runScheduledChecklistBucketRepairIfAvailable_(memory, key, now) {
  const actions = Array.isArray(memory && memory.agent_actions) ? memory.agent_actions : [];
  const group = findBestPendingChecklistBucketRepairGroup_(actions);
  if (!group || !group.actions.length) return null;

  const publish = publishChecklistAfterImport_({
    sport: group.sport,
    target_bucket: group.bucket,
    year: group.bucket,
    code: group.actions[0].code || ""
  }, key);

  const publishOk = !!(publish && publish.ok);
  let validatedCount = 0;
  let pendingCount = 0;
  let failedCount = 0;
  const details = [];

  group.actions.forEach(function(action) {
    const code = safeString_(action && action.code).trim();
    const product = safeString_(action && action.product).trim() || code || "Product";
    const expectedRows = Number(action && (action.expectedRowCount || action.expected_row_count) || 0);
    const expectedParallels = Number(action && (action.expectedParallelCount || action.expected_parallel_count) || 0);
    const publicValidation = code ? waitForPublicChecklistProduct_(group.sport, code) : null;
    const publicRows = Number(publicValidation && publicValidation.row_count || 0);
    const publicParallels = Number(publicValidation && publicValidation.parallel_count || 0);
    const meetsRows = expectedRows <= 0 || publicRows >= expectedRows;
    const meetsParallels = expectedParallels <= 0 || publicParallels >= expectedParallels;
    const validated = publishOk && publicRows > 0 && meetsRows && meetsParallels;
    const attempts = Number(action && action.pendingValidationAttempts || 0) + 1;
    const exhausted = attempts >= CM_PUBLIC_VALIDATION_RETRY_LIMIT;

    let status = "pending_public_validation";
    if (validated) status = "pending_visual_validation";
    else if (!publishOk || exhausted) status = "failed";

    if (status === "pending_visual_validation") validatedCount += 1;
    else if (status === "pending_public_validation") pendingCount += 1;
    else failedCount += 1;

    patchMemoryAction_(actions, action.id, {
      status: status,
      sport: group.sport,
      targetBucket: group.bucket,
      pendingValidationAttempts: validated ? 0 : attempts,
      executionResult: "Bucket-level checklist JSON repair ran for " + group.sport + " " + group.bucket + ".",
      validationResult: validated
        ? "Published checklist JSON validated with " + publicRows + " rows and " + publicParallels + " parallels after bucket repair. CV/ChatBot visual validation is pending."
        : "Bucket repair did not fully validate this product yet. Expected " + (expectedRows || "any") + " rows / " + (expectedParallels || "any") + " parallels; found " + publicRows + " rows / " + publicParallels + " parallels. " + (publish ? summarizePublishResult_(publish) : "Publish did not return ok.") + " " + summarizePublicChecklistValidation_(publicValidation),
      repairProof: validated
        ? "Agent repaired stale public JSON for " + product + " by publishing " + group.sport + " " + group.bucket + " and validating public JSON."
        : "Agent attempted bucket repair for " + product + " but public JSON still needs review.",
      autoExecutedAt: now,
      updatedAt: now
    });

    details.push(product + " -> " + status);
  });

  memory.activity_log = prependMemoryActivity_(memory.activity_log || [], {
    id: "log_" + Date.now() + "_bucket_repair",
    ts: now,
    type: "auto_action",
    title: "Bucket-level checklist repair completed",
    detail: group.sport + " " + group.bucket + ": " + validatedCount + " validated, " + pendingCount + " pending, " + failedCount + " failed. " + details.slice(0, 6).join("; "),
    status: failedCount ? "failed" : pendingCount ? "pending_public_validation" : "pending_visual_validation",
    product: group.sport + " " + group.bucket,
    source: "operator_backend"
  });

  return {
    ran: true,
    mode: safeString_(memory && memory.autonomy_mode).trim() || "approval_required",
    type: "checklist_bucket_repair",
    product: group.sport + " " + group.bucket,
    status: failedCount ? "failed" : pendingCount ? "pending_public_validation" : "pending_visual_validation",
    ok: failedCount === 0,
    validated: validatedCount > 0 && pendingCount === 0 && failedCount === 0,
    pendingVisualValidation: validatedCount > 0,
    executionResult: "Bucket-level checklist JSON repair ran for " + group.sport + " " + group.bucket + ".",
    validationResult: validatedCount + " product(s) validated, " + pendingCount + " pending, " + failedCount + " failed.",
    repairedCount: validatedCount,
    pendingCount: pendingCount,
    failedCount: failedCount
  };
}

function findBestPendingChecklistBucketRepairGroup_(actions) {
  const groups = {};
  (Array.isArray(actions) ? actions : []).forEach(function(action) {
    if (!action) return;
    const status = safeString_(action.status).trim().toLowerCase();
    const type = safeString_(action.type).trim().toLowerCase();
    if (status !== "pending_public_validation") return;
    if (type !== "checklist_publish" && type !== "backend_data_issue" && type !== "source_import") return;
    const sport = normalize_(action.sport);
    const code = safeString_(action.code).trim();
    const bucket = getPublishBucketForChecklist_(sport, safeString_(action.targetBucket || action.bucket || action.year).trim());
    if (!isAllowedSport_(sport) || !code || !bucket) return;
    const key = sport + "|" + bucket;
    if (!groups[key]) groups[key] = {
      sport: sport,
      bucket: bucket,
      actions: []
    };
    groups[key].actions.push(action);
  });

  const out = Object.keys(groups).map(function(key) {
    return groups[key];
  }).filter(function(group) {
    return group.actions.length > 1;
  }).sort(function(a, b) {
    return b.actions.length - a.actions.length;
  });

  return out[0] || null;
}

function normalizeAgentRunQueue_(memory) {
  const seen = {};
  const out = [];
  const queue = Array.isArray(memory && memory.agent_run_queue) ? memory.agent_run_queue : [];
  queue.forEach(function(id) {
    id = safeString_(id).trim();
    if (!id || seen[id]) return;
    seen[id] = true;
    out.push(id);
  });
  if (memory) memory.agent_run_queue = out;
  return out;
}

function findMemoryActionById_(actions, id) {
  id = safeString_(id).trim();
  if (!id || !Array.isArray(actions)) return null;
  for (let i = 0; i < actions.length; i++) {
    if (actions[i] && actions[i].id === id) return actions[i];
  }
  return null;
}

function isMemoryActionResolved_(action) {
  const status = safeString_(action && action.status).trim().toLowerCase();
  return status === "validated" || status === "done" || status === "ignored";
}

function isActionQueuedForAgent_(memory, id) {
  id = safeString_(id).trim();
  if (!id) return false;
  return normalizeAgentRunQueue_(memory).indexOf(id) > -1;
}

function removeResolvedAgentRunQueueItems_(memory) {
  const actions = Array.isArray(memory && memory.agent_actions) ? memory.agent_actions : [];
  const before = normalizeAgentRunQueue_(memory);
  const after = before.filter(function(id) {
    const action = findMemoryActionById_(actions, id);
    return !!(action && !isMemoryActionResolved_(action));
  });
  if (memory) memory.agent_run_queue = after;
  return before.length - after.length;
}

function findNextQueuedScheduledAutoAction_(actions, memory) {
  const queue = normalizeAgentRunQueue_(memory);
  for (let i = 0; i < queue.length; i++) {
    const action = findMemoryActionById_(actions, queue[i]);
    if (!action || isMemoryActionResolved_(action)) continue;
    const status = safeString_(action.status).trim().toLowerCase();
    const validation = safeString_(action.validationResult).toLowerCase();
    if ((status === "running" || status === "queued" || status === "in_progress") && validation.indexOf("visual") === -1) continue;
    if (action.type !== "source_import" && action.type !== "checklist_publish" && action.type !== "visual_test" && action.type !== "prv_source_review" && action.type !== "backend_data_issue") continue;
    return action;
  }
  return null;
}

function isRunQueueApprovalEligibleMemoryAction_(action) {
  const type = safeString_(action && action.type).trim().toLowerCase();
  if (type !== "source_import" && type !== "checklist_publish" && type !== "prv_source_review" && type !== "prv_publish" && type !== "backend_data_issue") return false;
  return !!(safeString_(action && action.product).trim() || safeString_(action && action.code).trim());
}

function applyRunQueueApprovalToMemoryAction_(memory, action, now) {
  if (!action || !isActionQueuedForAgent_(memory, action.id)) return action;
  if (!isRunQueueApprovalEligibleMemoryAction_(action)) return action;

  const status = safeString_(action.status).trim().toLowerCase();
  if (status !== "needs_admin" && status !== "approval_required" && status !== "ready") return action;

  action.status = "approved";
  action.adminDecision = "run_queue_approved";
  action.executionResult = action.executionResult || "Admin Run Queue approval recorded.";
  action.validationResult = action.validationResult || "Sentinel may attempt the next product-scoped safe step.";
  action.updatedAt = now;

  memory.activity_log = prependMemoryActivity_(memory.activity_log || [], {
    id: "log_" + Date.now(),
    ts: now,
    type: "agent_run_queue",
    title: "Run Queue approval applied",
    detail: (action.product || action.code || action.type || "Action") + " was approved because admin flagged it for the run queue.",
    status: "approved",
    product: action.product || "",
    source: "operator_backend"
  });

  return action;
}

function findNextScheduledAutoAction_(actions, memory) {
  const queued = findNextQueuedScheduledAutoAction_(actions, memory);
  if (queued) return queued;

  for (let i = 0; i < actions.length; i++) {
    const action = actions[i] || {};
    const status = safeString_(action.status).trim().toLowerCase();
    if (status !== "pending_visual_validation") continue;
    if (action.type !== "source_import" && action.type !== "checklist_publish" && action.type !== "prv_source_review" && action.type !== "backend_data_issue") continue;
    return action;
  }

  for (let i = 0; i < actions.length; i++) {
    const action = actions[i] || {};
    const status = safeString_(action.status).trim().toLowerCase();
    const validation = safeString_(action.validationResult).toLowerCase();
    if (status !== "queued" && status !== "running" && status !== "in_progress") continue;
    if (validation.indexOf("visual") === -1) continue;
    if (action.type !== "source_import" && action.type !== "checklist_publish" && action.type !== "visual_test" && action.type !== "prv_source_review") continue;
    return action;
  }

  for (let i = 0; i < actions.length; i++) {
    const action = actions[i] || {};
    const status = safeString_(action.status).trim().toLowerCase();
    if (status !== "pending_public_validation") continue;
    if (action.type !== "source_import" && action.type !== "checklist_publish" && action.type !== "backend_data_issue" && action.type !== "prv_source_review") continue;
    return action;
  }

  for (let i = 0; i < actions.length; i++) {
    const action = actions[i] || {};
    const status = safeString_(action.status).trim().toLowerCase();
    if (status !== "approval_required" && status !== "needs_admin" && status !== "approved") continue;
    if (action.type !== "source_import" && action.type !== "checklist_publish" && action.type !== "prv_source_review") continue;
    if (safeString_(action.executionResult).toLowerCase().indexOf("full-auto execution started") > -1) continue;
    return action;
  }
  return null;
}

function validateScheduledAutoActionSafety_(action) {
  const sport = normalize_(action && action.sport);
  const sourceUrl = safeString_(action && (action.sourceUrl || action.runUrl)).trim();
  const product = safeString_(action && action.product).trim();
  const code = safeString_(action && action.code).trim();
  const status = safeString_(action && action.status).trim().toLowerCase();
  const isPendingPublicValidation = status === "pending_public_validation";
  const isPendingVisualValidation = status === "pending_visual_validation";
  const isVisualInFlight = (status === "queued" || status === "running" || status === "in_progress") &&
    safeString_(action && action.validationResult).toLowerCase().indexOf("visual") > -1;
  const isCoverageOnlyAudit = (safeString_(action && action.type).trim().toLowerCase() === "backend_data_issue" || safeString_(action && action.source).trim().toLowerCase() === "deep_backend_audit") &&
    !!code;

  if (action.type === "prv_source_review" && action.coverageState && action.coverageState !== "product_not_found" && !isPendingPublicValidation && status !== "approved") return {ok:false,reason:"PRV coverage differences or uncertainty require explicit product approval before writing."};

  if (!product) return { ok: false, reason: "Missing product name." };
  if (!isAllowedSport_(sport)) return { ok: false, reason: "Unsupported or missing sport." };
  if (hasBlockedTerm_(product)) return { ok: false, reason: "Blocked product category term detected." };
  if (isPendingPublicValidation && !code) return { ok: false, reason: "Pending validation is missing product code." };
  if (!isPendingPublicValidation && !isPendingVisualValidation && !isVisualInFlight && !isCoverageOnlyAudit && !sourceUrl) return { ok: false, reason: "Missing source URL." };

  if (!isPendingPublicValidation && !isPendingVisualValidation && !isVisualInFlight && !isCoverageOnlyAudit && action.type === "source_import" && !/^https:\/\/www\.checklistcenter\.com\//i.test(sourceUrl)) {
    return { ok: false, reason: "Checklist auto-import only supports Checklist Center URLs." };
  }

  if (!isPendingPublicValidation && !isPendingVisualValidation && !isVisualInFlight && !isCoverageOnlyAudit && action.type === "prv_source_review" && !/^https:\/\/slabsquatch\.substack\.com\/p\//i.test(sourceUrl)) {
    return { ok: false, reason: "PRV auto-import only supports SlabSquatch post URLs." };
  }

  return { ok: true, reason: "" };
}

function normalizeQueuedSourceImportActions_(actions, now) {
  if (!Array.isArray(actions)) return;

  actions.forEach(function(action) {
    if (!action || action.type !== "source_import") return;

    const sourceText = [
      action.product || "",
      action.sourceUrl || "",
      action.runUrl || "",
      action.code || ""
    ].join(" ");
    const inferredSport = inferSport_(sourceText);

    if (inferredSport && inferredSport !== normalize_(action.sport)) {
      action.previousSport = action.sport || "";
      action.sport = inferredSport;
      action.id = buildScheduledSourceActionId_({
        sport: inferredSport,
        matched_code: action.code || "",
        title: action.product || "",
        url: action.sourceUrl || action.runUrl || ""
      });
      action.updatedAt = now;
      action.validationResult = "Sport corrected from " + action.previousSport + " to " + inferredSport + " before execution.";
    }
  });

  const seen = {};
  actions.forEach(function(action) {
    if (!action || action.type !== "source_import") return;
    const key = buildScheduledActionDedupeKey_(action);
    if (!key) return;

    const existing = seen[key];
    if (!existing) {
      seen[key] = action;
      return;
    }

    const keep = choosePreferredScheduledAction_(existing, action);
    const drop = keep === existing ? action : existing;
    seen[key] = keep;

    drop.status = "validated";
    drop.adminDecision = "auto_deduped";
    drop.executionResult = "Duplicate queued action collapsed into " + (keep.id || "the active action") + ".";
    drop.validationResult = "Same source/product already handled by the active queue item.";
    drop.updatedAt = now;
  });
}

function buildScheduledActionDedupeKey_(action) {
  const source = normalize_(action && (action.sourceUrl || action.runUrl || ""));
  const product = normalize_(action && action.product);
  const code = normalize_(action && action.code);
  return source || code || product;
}

function normalizeStaleVisualFailureActions_(actions, now) {
  if (!Array.isArray(actions)) return;

  actions.forEach(function(action) {
    if (!isStaleVisualFailureAction_(action, now)) return;

    const sport = normalize_(action && action.sport);
    const code = safeString_(action && action.code).trim();
    if (!sport || !code) return;

    const coverage = fetchPublishedChecklistProductCounts_(sport, code);
    if (!coverage || !coverage.found || Number(coverage.row_count || 0) <= 0) return;

    action.previousVisualFailureRunUrl = action.visualRunUrl || action.runUrl || "";
    action.previousVisualFailureAt = action.updatedAt || action.visualStartedAt || "";
    action.status = "pending_visual_validation";
    action.visualStartedAt = "";
    action.visualRunUrl = "";
    action.runUrl = "";
    action.executionResult = "Stale visual failure cleared after current public JSON coverage was found.";
    action.validationResult = "Public JSON now has " + Number(coverage.row_count || 0) + " rows and " + Number(coverage.parallel_count || 0) + " parallels in " + (coverage.shard || "published checklist JSON") + ". Fresh CV/ChatBot visual proof is pending.";
    action.recommendedAction = "Rerun CV/ChatBot visual validation against the current public data.";
    action.updatedAt = now;
  });
}

function isStaleVisualFailureAction_(action, now) {
  const status = safeString_(action && action.status).trim().toLowerCase();
  if (status !== "failed") return false;

  const type = safeString_(action && action.type).trim().toLowerCase();
  const validation = safeString_(action && action.validationResult).toLowerCase();
  const execution = safeString_(action && action.executionResult).toLowerCase();
  const isVisual = type === "visual_test" ||
    validation.indexOf("visual") > -1 ||
    validation.indexOf("cv/chatbot") > -1 ||
    execution.indexOf("visual") > -1 ||
    execution.indexOf("cv/chatbot") > -1;
  if (!isVisual) return false;

  const failedAt = Date.parse(action.updatedAt || action.visualStartedAt || action.createdAt || "");
  if (!failedAt) return true;
  const nowMs = Date.parse(now || new Date().toISOString()) || Date.now();
  return nowMs - failedAt > 60 * 60 * 1000;
}

function choosePreferredScheduledAction_(a, b) {
  const aStatus = safeString_(a && a.status).toLowerCase();
  const bStatus = safeString_(b && b.status).toLowerCase();
  if (aStatus === "validated" && bStatus !== "validated") return a;
  if (bStatus === "validated" && aStatus !== "validated") return b;
  if (normalize_(a && a.sport) === "soccer" && normalize_(b && b.sport) !== "soccer") return a;
  if (normalize_(b && b.sport) === "soccer" && normalize_(a && a.sport) !== "soccer") return b;
  return a;
}

function runScheduledChecklistAutoAction_(action, key) {
  const write = executeSourceImport_({
    sourceUrl: action.sourceUrl || action.runUrl || "",
    sport: action.sport || "",
    key: key,
    publish: "1"
  });

  if (!write || !write.ok) {
    return {
      ok: false,
      status: "failed",
      error: write && write.error ? write.error : "Checklist sheet write failed.",
      executionResult: "Checklist sheet write failed.",
      validationResult: write && write.error ? write.error : "No validation proof."
    };
  }

  const product = write.product || {};
  const publishAttempt = ensureChecklistPublishAfterAutoWrite_(write, product, key);
  const publicValidation = waitForPublicChecklistProduct_(product.sport || action.sport || "", product.code || action.code || "");
  const publicRows = Number(publicValidation && publicValidation.row_count || 0);
  const publishOk = !!(publishAttempt.publish && publishAttempt.publish.ok);
  const validated = publicRows > 0;
  const publishDetail = summarizePublishResult_(publishAttempt.publish);
  const productDetail = "Checked " + (product.sport || action.sport || "unknown sport")
    + " " + (product.target_bucket || product.year || "unknown bucket")
    + " code " + (product.code || action.code || "unknown code") + ".";

  return {
    ok: true,
    validated: validated,
    status: validated ? "pending_visual_validation" : "pending_public_validation",
    sport: product.sport || action.sport || "",
    code: product.code || action.code || "",
    targetBucket: product.target_bucket || product.year || action.targetBucket || "",
    pendingValidationAttempts: validated ? 0 : 1,
    executionResult: publishOk
      ? "Checklist sheet write and JSON publish completed for " + (product.code || action.code || "product") + "."
      : "Checklist sheet write completed; published JSON validation is pending for " + (product.code || action.code || "product") + ".",
    validationResult: validated
      ? "Published checklist JSON validated with " + publicRows + " rows. CV/ChatBot visual validation is pending."
      : "Checklist write completed, but published JSON is not visible yet. The agent will retry publish validation on the next sweep. " + publishDetail + " " + productDetail + " Recheck: " + summarizePublicChecklistValidation_(publicValidation)
    ,
    pendingVisualValidation: validated
  };
}

function runScheduledChecklistPendingValidationAction_(action, key) {
  const sport = normalize_(action && action.sport);
  const code = safeString_(action && action.code).trim();
  const targetBucket = safeString_(action && (action.targetBucket || action.bucket || action.year)).trim();
  const attempts = Number(action && action.pendingValidationAttempts || 0) + 1;

  if (!sport || !code) {
    return {
      ok: false,
      status: "needs_admin",
      error: "Pending validation is missing sport or product code.",
      executionResult: "Public JSON validation could not run.",
      validationResult: "Missing sport or product code for pending validation recheck."
    };
  }

  let publicValidation = waitForPublicChecklistProduct_(sport, code);
  let publicRows = Number(publicValidation && publicValidation.row_count || 0);
  let publicParallels = Number(publicValidation && publicValidation.parallel_count || 0);
  const expectedRows = Number(action && (action.expectedRowCount || action.expected_row_count) || 0);
  const expectedParallels = Number(action && (action.expectedParallelCount || action.expected_parallel_count) || 0);
  const publicIsShort = (expectedRows > 0 && publicRows < expectedRows) ||
    (expectedParallels > 0 && publicParallels < expectedParallels);
  let publish = null;

  if ((publicRows <= 0 || publicIsShort) && attempts <= 3) {
    publish = publishChecklistAfterImport_({
      sport: sport,
      target_bucket: targetBucket,
      year: targetBucket,
      code: code
    }, key);
    publicValidation = waitForPublicChecklistProduct_(sport, code);
    publicRows = Number(publicValidation && publicValidation.row_count || 0);
    publicParallels = Number(publicValidation && publicValidation.parallel_count || 0);
  }

  const meetsExpectedRows = expectedRows <= 0 || publicRows >= expectedRows;
  const meetsExpectedParallels = expectedParallels <= 0 || publicParallels >= expectedParallels;
  const validated = publicRows > 0 && meetsExpectedRows && meetsExpectedParallels;
  const detail = "Checked " + sport + " " + (targetBucket || "current") + " code " + code + ".";

  const exhausted = attempts >= CM_PUBLIC_VALIDATION_RETRY_LIMIT;
  const retryDetail = "Expected " + (expectedRows || "any") + " rows / " + (expectedParallels || "any") + " parallels; found " + publicRows + " rows / " + publicParallels + " parallels. " + (publish ? summarizePublishResult_(publish) + " " : "") + detail + " Recheck: " + summarizePublicChecklistValidation_(publicValidation);

  return {
    ok: !exhausted || validated,
    validated: validated,
    status: validated ? "pending_visual_validation" : exhausted ? "failed" : "pending_public_validation",
    sport: sport,
    code: code,
    targetBucket: targetBucket,
    pendingValidationAttempts: validated ? 0 : attempts,
    executionResult: validated
      ? "Pending checklist publish validation completed for " + code + "."
      : exhausted
        ? "Pending checklist publish validation failed after " + attempts + " attempts for " + code + "."
        : "Pending checklist publish validation rechecked for " + code + ".",
    validationResult: validated
      ? "Published checklist JSON validated with " + publicRows + " rows and " + publicParallels + " parallels. CV/ChatBot visual validation is pending."
      : exhausted
        ? "Agent attempted public checklist JSON validation " + attempts + " times and failed. " + retryDetail
        : "Published checklist JSON is still pending or stale after " + attempts + " check(s). " + retryDetail,
    pendingVisualValidation: validated
  };
}

function ensureChecklistPublishAfterAutoWrite_(write, product, key) {
  const firstPublish = write && write.publish ? write.publish : null;
  if (firstPublish && firstPublish.ok) {
    return {
      publish: firstPublish,
      retried: false
    };
  }

  const retryPublish = publishChecklistAfterImport_(product || {}, key);
  if (retryPublish && retryPublish.ok) {
    return {
      publish: retryPublish,
      retried: true,
      first_publish: firstPublish
    };
  }

  return {
    publish: retryPublish || firstPublish,
    retried: true,
    first_publish: firstPublish
  };
}

function waitForPublicChecklistProduct_(sport, code) {
  const attempts = [0, 1500, 3000, 6000, 10000];
  let last = null;

  for (let i = 0; i < attempts.length; i++) {
    if (attempts[i]) Utilities.sleep(attempts[i]);
    last = fetchPublishedChecklistProductCounts_(sport, code);
    if (last && last.found && Number(last.row_count || 0) > 0) return last;
  }

  return last || {
    found: false,
    row_count: 0,
    parallel_count: 0,
    error: "Product code not found in public checklist JSON yet."
  };
}

function summarizePublicChecklistValidation_(result) {
  if (!result) return "No public validation response.";
  if (result.found) {
    return "Found " + Number(result.row_count || 0) + " rows and " + Number(result.parallel_count || 0) + " parallels in " + (result.source || "published_json") + " " + (result.shard || "checklist JSON") + ".";
  }
  return result.error || "Product code not found in public checklist JSON yet.";
}

function runScheduledPrvAutoAction_(action, key) {
  const preview = previewPrvSource_({
    sourceUrl: action.sourceUrl || action.runUrl || "",
    sport: action.sport || ""
  });

  if (!preview || !preview.ok || preview.status !== "preview_ready") {
    const warning = preview && preview.warnings && preview.warnings.length
      ? preview.warnings.join(" ")
      : preview && preview.error
        ? preview.error
        : "PRV source preview is not ready for write.";
    return {
      ok: false,
      status: "known_issue",
      error: warning,
      executionResult: "PRV source preview did not produce writable rows.",
      validationResult: warning
    };
  }

  const write = executePrvSourceImport_({
    sourceUrl: action.sourceUrl || action.runUrl || "",
    sport: action.sport || "",
    key: key,previewToken:preview.preview_token,targetCode:preview.product.code
  });

  if (!write || !write.ok) {
    return {
      ok: false,
      status: "failed",
      error: write && write.error ? write.error : "PRV sheet write failed.",
      executionResult: "PRV sheet write failed.",
      validationResult: write && write.error ? write.error : "No validation proof."
    };
  }

  const product = write.product || {};
  const publish = publishPrvVaultStaticData_({
    key: key,
    code: product.code || action.code || ""
  });
  const publicValidation = validatePrvVaultProduct_({
    code: product.code || action.code || ""
  });
  const publicRows = Number(publicValidation && publicValidation.row_count || 0);
  const publishOk = !!(publish && publish.ok);
  const validated = publishOk && publicRows > 0;

  return {
    ok: true,
    validated: validated,
    status: validated ? "pending_visual_validation" : "needs_review",
    executionResult: "PRV sheet write and JSON publish completed for " + (product.code || action.code || "product") + ".",
    validationResult: validated
      ? "Public PRV JSON validated with " + publicRows + " rows. Public PRV behavior validation is pending."
      : "PRV write completed, but public JSON validation needs review. " + (publishOk ? "Publish returned ok." : "Publish did not return ok.")
    ,
    pendingVisualValidation: validated
  };
}

function runScheduledVisualAutoAction_(action, key) {
  const productName = safeString_(action && action.product).trim();
  const sport = normalize_(action && action.sport);
  const code = safeString_(action && action.code).trim();
  const startedAt = safeString_(action && action.visualStartedAt).trim();

  if (!startedAt) {
    const dispatch = dispatchVisualProductTest_({
      key: key,
      productName: productName,
      sport: sport,
      code: code
    });

    if (!dispatch || !dispatch.ok) {
      return {
        ok: false,
        status: "failed",
        error: dispatch && dispatch.error ? dispatch.error : "Visual product test dispatch failed.",
        executionResult: "CV/ChatBot visual test could not be queued.",
        validationResult: dispatch && dispatch.error ? dispatch.error : "No GitHub Actions dispatch proof."
      };
    }

    return {
      ok: true,
      status: "queued",
      visualStartedAt: dispatch.started_at || new Date().toISOString(),
      runUrl: dispatch.workflow_url || dispatch.actions_url || "",
      executionResult: "CV/ChatBot visual test queued in GitHub Actions.",
      validationResult: "Visual test is queued. Sentinel will refresh the GitHub Actions result on the next sweep."
    };
  }

  const status = getVisualProductTestStatus_({
    key: key,
    productName: productName,
    sport: sport,
    code: code,
    startedAt: startedAt
  });

  if (!status || !status.ok) {
    return {
      ok: false,
      status: "failed",
      error: status && status.error ? status.error : "Visual product status lookup failed.",
      executionResult: "CV/ChatBot visual test status could not be refreshed.",
      validationResult: status && status.error ? status.error : "No GitHub Actions status proof."
    };
  }

  const result = safeString_(status.result || status.conclusion || status.status).trim().toLowerCase();
  if (result === "passed" || status.conclusion === "success") {
    return {
      ok: true,
      validated: true,
      status: "validated",
      visualStartedAt: startedAt,
      runUrl: status.run_url || action.visualRunUrl || action.runUrl || "",
      executionResult: "CV/ChatBot visual test passed.",
      validationResult: "GitHub Actions visual test passed for " + productName + "."
    };
  }

  if (result === "failed" || status.conclusion === "failure") {
    return {
      ok: false,
      status: "failed",
      visualStartedAt: startedAt,
      runUrl: status.run_url || action.visualRunUrl || action.runUrl || "",
      executionResult: "CV/ChatBot visual test failed.",
      validationResult: "GitHub Actions visual test failed for " + productName + ". Exact checks: " + buildVisualFailureQuerySummary_(productName) + ". Review the visual report."
    };
  }

  return {
    ok: true,
    status: "running",
    visualStartedAt: startedAt,
    runUrl: status.run_url || action.visualRunUrl || action.runUrl || "",
    executionResult: "CV/ChatBot visual test is still running.",
    validationResult: status.note || "GitHub Actions has not produced a final visual result yet."
  };
}


function buildAgentRepairProof_(action, result, finalStatus) {
  const product = safeString_(action && action.product).trim() || safeString_(result && result.product).trim() || "Product";
  const status = safeString_(finalStatus).trim().toLowerCase();
  const execution = safeString_(result && result.executionResult).trim();
  const validation = safeString_(result && result.validationResult).trim();

  if (status === "validated") {
    return "Agent completed repair for " + product + ": " + (execution || "work completed") + " " + (validation || "validation passed");
  }

  if (status === "pending_visual_validation") {
    return "Agent fixed/published " + product + " and verified public JSON. Visual CV/ChatBot proof is next.";
  }

  if (status === "pending_public_validation") {
    return "Agent attempted publish validation for " + product + ". Public JSON is not final yet; retry is scheduled.";
  }

  if (status === "failed") {
    return "Agent attempted repair for " + product + " but it failed. " + (validation || execution || "A fix task was created when possible.");
  }

  return execution || validation || "Agent action recorded.";
}

function buildVisualFailureQuerySummary_(productName) {
  productName = safeString_(productName).trim();
  if (!productName) return "missing product query";
  return [
    productName,
    "Show me " + productName + " checklist",
    productName + " details"
  ].join(" | ");
}

function appendVisualFailureFixTask_(memory, action, result, now) {
  const product = safeString_(action && action.product).trim() || "Unknown product";
  const sport = safeString_(action && action.sport).trim();
  const code = safeString_(action && action.code).trim();
  const taskId = "fix_visual|" + normalize_(sport) + "|" + (code || normalize_(product));
  memory.tasks = upsertMemoryTask_(memory.tasks || [], {
    id: taskId,
    title: "Fix CV/ChatBot visual validation for " + product,
    type: "visual_validation_fix",
    status: "queued",
    priority: "high",
    product: product,
    sport: sport,
    code: code,
    source: "operator_backend",
    runUrl: result && result.runUrl || action && (action.visualRunUrl || action.runUrl) || "",
    detail: "Visual test failed. Exact checks: " + buildVisualFailureQuerySummary_(product) + ". Inspect the GitHub Actions report, fix ChatBot/CV routing or search behavior, then rerun the visual test.",
    createdAt: now,
    updatedAt: now
  });
  memory.activity_log = prependMemoryActivity_(memory.activity_log || [], {
    id: "log_" + Date.now() + "_visual_fix",
    ts: now,
    type: "fix_task",
    title: "Visual fix task created",
    detail: product + ": " + buildVisualFailureQuerySummary_(product),
    status: "queued",
    product: product,
    source: "operator_backend"
  });
}

function appendPublicValidationFixTask_(memory, action, result, now) {
  const product = safeString_(action && action.product).trim() || "Unknown product";
  const sport = safeString_(action && action.sport).trim();
  const code = safeString_(action && action.code).trim();
  const attempts = Number(result && result.pendingValidationAttempts || action && action.pendingValidationAttempts || 0);
  if (attempts < CM_PUBLIC_VALIDATION_RETRY_LIMIT) return;
  const taskId = "fix_public_validation|" + normalize_(sport) + "|" + (code || normalize_(product));
  memory.tasks = upsertMemoryTask_(memory.tasks || [], {
    id: taskId,
    title: "Fix public JSON validation for " + product,
    type: "public_validation_fix",
    status: "queued",
    priority: "high",
    product: product,
    sport: sport,
    code: code,
    source: "operator_backend",
    detail: "Agent retried public JSON validation " + attempts + " time(s) and still could not prove the product is live. Check Static Data Exporter publish, product code, shard manifest, and public JSON propagation.",
    createdAt: now,
    updatedAt: now
  });
}

function upsertMemoryTask_(tasks, task) {
  const out = Array.isArray(tasks) ? tasks.slice() : [];
  for (let i = 0; i < out.length; i++) {
    if (out[i] && out[i].id === task.id) {
      out[i] = Object.assign({}, out[i], task, { createdAt: out[i].createdAt || task.createdAt });
      return out.slice(0, 80);
    }
  }
  out.unshift(task);
  return out.slice(0, 80);
}

function patchMemoryAction_(actions, id, patch) {
  if (!id || !Array.isArray(actions)) return;
  for (let i = 0; i < actions.length; i++) {
    if (actions[i] && actions[i].id === id) {
      Object.assign(actions[i], patch || {});
      return;
    }
  }
}

function loadOrCreateAgentMemoryForSchedule_(key) {
  const loaded = loadAgentMemory_({ key: key });
  if (loaded && loaded.has_memory && loaded.memory) return loaded.memory;

  return {
    ok: true,
    app: "chasing_majors_command_center",
    schema: "agent_memory_v1",
    autonomy_mode: "approval_required",
    approvals: {},
    tasks: [],
    agent_actions: [],
    agent_run_queue: [],
    activity_log: [],
    visual_tests: {},
    known_issues: {},
    source_ignores: {},
    operator_endpoint: ""
  };
}

function buildMemorySourceIgnoreKey_(item) {
  const sport = normalize_(item && item.sport);
  const sourceUrl = normalize_(item && (item.source_url || item.url || item.sourceUrl || item.runUrl || ""));
  const product = normalize_(item && (item.matched_name || item.title || item.product || ""));
  return [sport, sourceUrl || product].filter(Boolean).join("|");
}

function isMemorySourceIgnored_(item, sourceIgnores) {
  const key = buildMemorySourceIgnoreKey_(item);
  return !!(key && sourceIgnores && sourceIgnores[key]);
}

function mergeScheduledSourceActions_(existingActions, sourceItems, now, mode) {
  const out = Array.isArray(existingActions) ? existingActions.slice() : [];
  const byId = {};
  const byDedupeKey = {};

  out.forEach(function(action) {
    if (action && action.id) byId[action.id] = action;
    const dedupeKey = buildScheduledActionDedupeKey_(action);
    if (dedupeKey && !byDedupeKey[dedupeKey]) byDedupeKey[dedupeKey] = action;
  });

  sourceItems.forEach(function(item) {
    const id = buildScheduledSourceActionId_(item);
    const dedupeKey = buildScheduledSourceDedupeKey_(item);
    const existing = byId[id] || byDedupeKey[dedupeKey];
    if (isProtectedMemoryAction_(existing)) return;
    const patch = {
      id: id,
      type: "source_import",
      source: "scheduled_" + mode,
      product: item.matched_name || item.title || "",
      sport: item.sport || "",
      code: item.matched_code || "",
      riskLevel: item.status === "missing" ? "medium" : "low",
      status: "approval_required",
      recommendedAction: item.recommended_action || "Review source item, preview import, then approve product-scoped write.",
      adminDecision: "",
      executionResult: "",
      validationResult: "",
      runUrl: "",
      sourceUrl: item.url || item.source_url || "",
      createdAt: existing && existing.createdAt ? existing.createdAt : now,
      updatedAt: now
    };

    if (existing) {
      Object.assign(existing, patch);
      byId[id] = existing;
      if (dedupeKey) byDedupeKey[dedupeKey] = existing;
    }
    else {
      byId[id] = patch;
      if (dedupeKey) byDedupeKey[dedupeKey] = patch;
      out.unshift(patch);
    }
  });

  return out.slice(0, 80);
}

function buildScheduledSourceActionId_(item) {
  return "source_watch|" + normalize_(item && item.sport || "") + "|" + normalize_(item && (item.matched_code || item.code || item.title || item.product || ""));
}

function buildScheduledSourceDedupeKey_(item) {
  return normalize_(item && (item.url || item.source_url || item.sourceUrl || item.runUrl || item.matched_code || item.code || item.title || item.product || ""));
}

function mergeScheduledPrvActions_(existingActions, sourceItems, now, mode) {
  const out = Array.isArray(existingActions) ? existingActions.slice() : [];
  const byId = {};

  out.forEach(function(action) {
    if (action && action.id) byId[action.id] = action;
  });

  sourceItems.forEach(function(item) {
    const id = "prv_watch|" + normalize_(item.sport || "") + "|" + normalize_(item.matched_code || item.title || "");
    const existing = byId[id];
    if (isProtectedMemoryAction_(existing)) return;
    const patch = {
      id: id,
      type: "prv_source_review",
      source: "scheduled_prv_" + mode,
      product: item.matched_name || item.title || "",
      sport: item.sport || "",
      code: item.matched_code || "",
      riskLevel: item.status === "missing" ? "medium" : "low",
      coverageState: item.coverage_state || "",
      status: item.status === "known_issue" ? "known_issue" : "approval_required",
      recommendedAction: item.reason || item.recommended_action || "Review SlabSquatch source, preview PRV rows, then approve product-scoped PRV write.",
      adminDecision: "",
      executionResult: item.status === "known_issue" ? "PRV source was scanned and held before auto execution." : "",
      validationResult: item.status === "known_issue" ? (item.blocked_reason || "Known PRV source issue.") : "",
      runUrl: "",
      sourceUrl: item.url || item.source_url || "",
      createdAt: existing && existing.createdAt ? existing.createdAt : now,
      updatedAt: now
    };

    if (existing) Object.assign(existing, patch);
    else {
      byId[id] = patch;
      out.unshift(patch);
    }
  });

  return out.slice(0, 80);
}

function isProtectedMemoryAction_(action) {
  const status = safeString_(action && action.status).trim().toLowerCase();
  return status === "known_issue" ||
    status === "ignored" ||
    status === "validated" ||
    status === "done" ||
    status === "blocked";
}

function prependMemoryActivity_(activityLog, entry) {
  const out = Array.isArray(activityLog) ? activityLog.slice() : [];
  out.unshift(entry);
  return out.slice(0, 80);
}

function githubApiUrl_(path) {
  return githubRepoApiUrl_(CM_VISUAL_TEST_OWNER, CM_VISUAL_TEST_REPO, path);
}

function githubRepoApiUrl_(owner, repo, path) {
  return "https://api.github.com/repos/"
    + encodeURIComponent(owner)
    + "/"
    + encodeURIComponent(repo)
    + path;
}

function githubFetch_(url, token, options) {
  const opts = options || {};
  const headers = opts.headers || {};
  headers.Authorization = "Bearer " + token;
  headers.Accept = "application/vnd.github+json";
  headers["X-GitHub-Api-Version"] = "2022-11-28";

  return UrlFetchApp.fetch(url, Object.assign({}, opts, {
    muteHttpExceptions: true,
    headers: headers
  }));
}

function ensureGitHubBranch_(branch, token) {
  const targetBranch = safeString_(branch || CM_VISUAL_TEST_BRANCH).trim();
  const branchRefUrl = githubApiUrl_("/git/ref/heads/" + encodeURIComponent(targetBranch));
  const branchRes = githubFetch_(branchRefUrl, token, { method: "get" });
  if (branchRes.getResponseCode() >= 200 && branchRes.getResponseCode() < 300) return;
  if (branchRes.getResponseCode() !== 404) {
    throw new Error("GitHub branch lookup failed with " + branchRes.getResponseCode() + ": " + branchRes.getContentText());
  }

  const mainRefUrl = githubApiUrl_("/git/ref/heads/" + encodeURIComponent(CM_VISUAL_TEST_BRANCH));
  const mainRes = githubFetch_(mainRefUrl, token, { method: "get" });
  const mainStatus = mainRes.getResponseCode();
  const mainText = mainRes.getContentText();
  if (mainStatus < 200 || mainStatus >= 300) {
    throw new Error("GitHub main branch lookup failed with " + mainStatus + ": " + mainText);
  }

  const mainData = JSON.parse(mainText || "{}");
  const sha = mainData && mainData.object && mainData.object.sha;
  if (!sha) throw new Error("Could not resolve main branch SHA for memory branch.");

  const createRes = githubFetch_(githubApiUrl_("/git/refs"), token, {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify({
      ref: "refs/heads/" + targetBranch,
      sha: sha
    })
  });
  const createStatus = createRes.getResponseCode();
  if (createStatus < 200 || createStatus >= 300) {
    throw new Error("GitHub memory branch create failed with " + createStatus + ": " + createRes.getContentText());
  }
}

function getGitHubContentFile_(path, token, branch) {
  const targetBranch = safeString_(branch || CM_VISUAL_TEST_BRANCH).trim();
  const url = githubApiUrl_("/contents/" + path + "?ref=" + encodeURIComponent(targetBranch));
  const res = githubFetch_(url, token, { method: "get" });
  const status = res.getResponseCode();
  const text = res.getContentText();

  if (status === 404) {
    return { exists: false };
  }

  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch (err) {
    data = {};
  }

  if (status < 200 || status >= 300) {
    throw new Error("GitHub content lookup failed with " + status + ": " + text);
  }

  const content = safeString_(data.content || "").replace(/\s/g, "");
  const bytes = content ? Utilities.base64Decode(content) : [];
  const decoded = bytes.length ? Utilities.newBlob(bytes).getDataAsString("UTF-8") : "";

  return {
    exists: true,
    sha: data.sha || "",
    text: decoded
  };
}

function getGitHubRepoContentText_(owner, repo, path, token, branch) {
  const targetBranch = safeString_(branch || CM_VISUAL_TEST_BRANCH).trim();
  const url = githubRepoApiUrl_(owner, repo, "/contents/" + path + "?ref=" + encodeURIComponent(targetBranch));
  const res = githubFetch_(url, token, { method: "get" });
  const status = res.getResponseCode();
  const text = res.getContentText();

  if (status < 200 || status >= 300) {
    throw new Error("GitHub content lookup failed for " + owner + "/" + repo + "/" + path + " with " + status + ": " + text);
  }

  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch (err) {
    throw new Error("GitHub content response was not JSON for " + path + ".");
  }

  const content = safeString_(data.content || "").replace(/\s/g, "");
  const bytes = content ? Utilities.base64Decode(content) : [];
  return bytes.length ? Utilities.newBlob(bytes).getDataAsString("UTF-8") : "";
}

function putGitHubContentJson_(path, obj, token, message, branch) {
  return putGitHubContentJsonAttempt_(path, obj, token, message, branch, 0);
}

function putGitHubContentJsonAttempt_(path, obj, token, message, branch, attempt) {
  const targetBranch = safeString_(branch || CM_VISUAL_TEST_BRANCH).trim();
  const existing = getGitHubContentFile_(path, token, targetBranch);
  const text = JSON.stringify(obj, null, 2);
  const payload = {
    message: message || "Update " + path,
    content: Utilities.base64Encode(Utilities.newBlob(text).getBytes()),
    branch: targetBranch
  };
  if (existing.exists && existing.sha) payload.sha = existing.sha;

  const url = githubApiUrl_("/contents/" + path);
  const res = githubFetch_(url, token, {
    method: "put",
    contentType: "application/json",
    payload: JSON.stringify(payload)
  });
  const status = res.getResponseCode();
  const body = res.getContentText();
  let data = {};
  try {
    data = body ? JSON.parse(body) : {};
  } catch (err) {
    data = { raw: body };
  }

  if (status < 200 || status >= 300) {
    if (status === 409 && attempt < 2) {
      Utilities.sleep(350 * (attempt + 1));
      return putGitHubContentJsonAttempt_(path, obj, token, message, branch, attempt + 1);
    }
    throw new Error("GitHub content save failed with " + status + ": " + body);
  }

  return {
    sha: data.content && data.content.sha ? data.content.sha : "",
    commit: data.commit && data.commit.sha ? data.commit.sha : ""
  };
}

function getScriptPropertyWithDefault_(key, fallback) {
  const value = PropertiesService.getScriptProperties().getProperty(key);
  return safeString_(value).trim() || fallback;
}

function checklistImportFingerprint_(rows, parallels) {
  const stable = value => Array.isArray(value) ? value.map(stable) : value && typeof value === "object" ? Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])])) : value;
  return hashSentinelAlertKey_(JSON.stringify(stable({rows:rows,parallels:parallels})));
}

function readChecklistImportCatalog_(product) {
  const id = getChecklistSpreadsheetId_(product.sport, product.target_bucket || product.year);
  if (!id) throw new Error("No mapped checklist source for this year.");
  return readSheetObjects_(SpreadsheetApp.openById(id).getSheetByName(CM_PRODUCTS_SHEET));
}

function resolveChecklistImportIdentity_(product, catalog) {
  const norm = value => safeString_(value).normalize("NFKC").toLowerCase().trim().replace(/\s+/g," ");
  const fields = ["sport","year","manufacturer","product"];
  const complete = fields.every(key => norm(product[key]));
  const same = row => complete && fields.every(key => norm(row[key]) === norm(product[key]));
  const exact = catalog.filter(row => row.code === product.code);
  if (exact.length > 1 || exact.length === 1 && !same(exact[0])) return {state:"uncertain",reason:"Existing checklist code has duplicate or conflicting product identity."};
  const candidates = catalog.filter(same);
  if (candidates.length > 1) return {state:"uncertain",reason:"Multiple checklist codes share this product identity. Reconcile them before importing."};
  if (exact.length) return {state:"existing",match:exact[0]};
  if (candidates.length === 1) return {state:"existing",match:candidates[0]};
  if (!complete) return {state:"uncertain",reason:"Sport, year, manufacturer and product are required to resolve checklist identity."};
  return {state:"new"};
}

function buildProductPreview_(title, sport, sourceUrl) {
  const cleanTitle = cleanProductTitle_(title);
  const yearMatch = cleanTitle.match(/\b(19|20)\d{2}(?:-\d{2})?\b/);
  const year = yearMatch ? yearMatch[0] : "";
  const targetBucket = getChecklistCanonicalBucket_(sport, year || "current");
  const manufacturer = inferManufacturer_(cleanTitle);
  const product = cleanTitle
    .replace(year, "")
    .replace(new RegExp("\\b" + sport + "\\b", "i"), "")
    .replace(new RegExp("\\b" + titleCase_(sport) + "\\b", "i"), "")
    .replace(new RegExp("\\b" + manufacturer + "\\b", "i"), "")
    .replace(/\s+/g, " ")
    .trim();

  return {
    code: buildProductCode_(cleanTitle, sport),
    display_name: cleanTitle,
    year: year,
    sport: sport,
    manufacturer: manufacturer,
    product: product,
    keywords: buildKeywordString_(cleanTitle, sport, manufacturer, product),
    source_url: sourceUrl,
    target_bucket: targetBucket
  };
}

function parseChecklistCenterArticle_(html, product) {
  const article = extractArticleHtml_(html);
  const chunks = splitArticleIntoH3Sections_(article);
  const rows = [];
  const parallels = [];
  const sections = [];
  const warnings = [];

  chunks.forEach(function(chunk) {
    const heading = cleanHeading_(chunk.heading);
    if (!heading || isNonChecklistHeading_(heading)) return;

    const subset = simplifySubsetName_(heading, product.display_name);
    const section = inferChecklistSection_(heading);
    const lines = htmlToLines_(chunk.html);
    const rowLines = lines.filter(isLikelyChecklistRow_);
    let sectionRows = rowLines.map(function(line) {
      return parseChecklistLine_(line, product, section, subset);
    }).filter(Boolean);
    if (/\bUpdate\b/i.test(subset)) {
      const nested = parseChecklistUpdateRows_(lines, product, subset);
      sectionRows = nested.rows;
      Array.prototype.push.apply(warnings, nested.warnings);
    }
    const sectionParallels = extractParallelRows_(chunk.html, product, section, subset);

    if (sectionRows.length || sectionParallels.length) {
      sections.push({
        heading: heading,
        section: section,
        subset: subset,
        rows: sectionRows.length,
        parallels: sectionParallels.length
      });
    }

    Array.prototype.push.apply(rows, sectionRows);
    Array.prototype.push.apply(parallels, sectionParallels);
  });

  if (!rows.length) warnings.push("No checklist rows were parsed from the source page.");
  if (!parallels.length) warnings.push("No parallel rows were parsed from the source page.");

  return {
    rows: rows,
    parallels: dedupeParallelRows_(parallels),
    sections: sections,
    warnings: warnings
  };
}

function parseChecklistUpdateRows_(lines, product, parentSubset) {
  const rows=[],warnings=[];let label="",serial="",declared=null;
  for (const line of lines) {
    const raw=normalizeChecklistLineText_(line),count=raw.match(/^(\d+)\s+Cards?\b/i);
    if (count) { declared=Number(count[1]); continue; }
    if (/^(?:Parallels?|Versions?|Configuration|Box Break|Release Date|Image)\b/i.test(raw)) continue;
    if (!isLikelyChecklistRow_(raw)) {
      if (!raw || raw.length>160 || /^https?:|^\d+\s+Cards?/i.test(raw)) continue;
      label=raw.replace(/\s+-\s*(?:#?\s*\/\s*\d+(?:\s+or\s+Noted)?|1\s*\/\s*1)\s*$/i,"").trim();
      serial=extractSerialTag_(raw);continue;
    }
    if (!label) { warnings.push("Update row has no named subgroup: "+raw);continue; }
    const subset=parentSubset+" — "+label,section=inferChecklistSection_(label);
    let row=parseChecklistLine_(raw,product,section,subset);
    const letterId=raw.match(/^([A-Z]{1,8})\s+(.+?)\s+-\s+(.+)$/);
    if (row && !row.card_no && letterId) row={...row,card_no:letterId[1],player:cleanPlayerName_(letterId[2]),team:cleanTeamName_(letterId[3])};
    if (!row || !row.card_no) { warnings.push("Update card identity needs review: "+raw);continue; }
    if (serial && !extractSerialTag_(raw)) row.tag=[row.tag,serial].filter(Boolean).join(", ");
    rows.push(row);
  }
  if (declared!==null && declared!==rows.length) warnings.push(parentSubset+": source states "+declared+" cards; parsed "+rows.length+". Review the source count.");
  return {rows:rows,warnings:warnings};
}

function extractArticleHtml_(html) {
  const articleMatch = safeString_(html).match(/<article[\s\S]*?<\/article>/i);
  if (articleMatch) return articleMatch[0];

  const contentMatch = safeString_(html).match(/<div[^>]+class=["'][^"']*(entry-content|post-content|content)[^"']*["'][^>]*>([\s\S]*?)<\/div>\s*<footer/i);
  if (contentMatch) return contentMatch[0];

  return safeString_(html);
}

function splitArticleIntoH3Sections_(articleHtml) {
  const parts = safeString_(articleHtml).split(/<h3[^>]*>/i);
  const out = [];

  parts.slice(1).forEach(function(part) {
    const pieces = part.split(/<\/h3>/i);
    const heading = stripHtml_(pieces.shift() || "");
    const html = pieces.join("</h3>").split(/<h3[^>]*>/i)[0];
    out.push({
      heading: heading,
      html: html
    });
  });

  return out;
}

function htmlToLines_(html) {
  return decodeEntities_(safeString_(html))
    .replace(/[\u2013\u2014]/g, " - ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, " ")
    .replace(/<img\b[^>]*>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<\/div>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .split(/\n+/)
    .map(function(line) { return line.replace(/\s+/g, " ").trim(); })
    .filter(Boolean);
}

function isLikelyChecklistRow_(line) {
  const raw = normalizeChecklistLineText_(line);
  if (!raw) return false;
  const lastPart=raw.split(/\s+-\s+/).pop();
  if (/^(?:1\s*:\s*[\d,]+(?:\s+.*)?|#?\s*\/\s*\d+(?:\s+or\s+Noted)?|1\s*\/\s*1)$/i.test(lastPart)) return false;
  if (/^(Parallels?|Versions?|Hobby|Configuration|Cards?\b|Serial Numbered|Find |Checklistcenter)/i.test(raw)) return false;
  if (/^\d+\s+Cards?\b/i.test(raw)) return false;
  if (/^[A-Z]{0,8}[-A-Z0-9]*\d[A-Z0-9-]*\s+.+\s+-\s+.+/.test(raw)) return true;
  if (/^[A-Z]{1,8}-[A-Z0-9]{1,12}\s+.+\s+-\s+.+/.test(raw)) return true;
  if (isLikelyUnnumberedPlayerTeamLine_(raw)) return true;
  return /^[^-]+\s+-\s+.+(?:#\/\d+|#\/\d+\s*or\s*less|1\/1|\*)/i.test(raw);
}

function isLikelyUnnumberedPlayerTeamLine_(line) {
  const raw = normalizeChecklistLineText_(line);
  if (!raw || raw.indexOf(" - ") === -1) return false;
  if (/^(Release Date|Price|Configuration|Box Break|Parallels?|Versions?|Cards?)\b/i.test(raw)) return false;
  if (/<|>/.test(raw)) return false;

  const pieces = raw.split(/\s+-\s+/);
  if (pieces.length !== 2) return false;

  const player = pieces[0].trim();
  const team = pieces[1].trim();
  if (!player || !team) return false;
  if (player.length < 2 || team.length < 2) return false;
  if (player.length > 80 || team.length > 90) return false;
  if (/^\d/.test(player)) return false;
  if (/^(Blue|Green|Purple|Orange|Black|Red|Gold|Silver|Bronze|Pink|Aqua|Yellow|White)\b/i.test(player)) return false;
  if (/\b#?\s*\/\s*\d+\b|1\/1/i.test(team)) return false;

  return true;
}

function parseChecklistLine_(line, product, section, subset) {
  const raw = normalizeChecklistLineText_(line);
  const numbered = raw.match(/^([A-Z]{0,8}[-A-Z0-9]*\d[A-Z0-9-]*)\s+(.+?)\s+-\s+(.+)$/)
    || raw.match(/^([A-Z]{1,8}-[A-Z0-9]{1,12})\s+(.+?)\s+-\s+(.+)$/);
  const unnumbered = numbered ? null : raw.match(/^(.+?)\s+-\s+(.+)$/);
  if (!numbered && !unnumbered) return null;

  const cardNo = numbered ? numbered[1].trim() : "";
  const player = numbered ? numbered[2] : unnumbered[1];
  const team = numbered ? numbered[3] : unnumbered[2];

  return {
    code: product.code,
    sport: product.sport,
    section: section,
    subset: subset,
    card_no: cardNo,
    player: cleanPlayerName_(player),
    team: cleanTeamName_(team),
    tag: inferRowTag_(section, subset, player, team)
  };
}

function normalizeChecklistLineText_(line) {
  return decodeEntities_(safeString_(line))
    .replace(/[\u2013\u2014]/g, " - ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractParallelRows_(html, product, section, subset) {
  const out = [];
  const text = decodeEntities_(safeString_(html)).replace(/\s+/g, " ");
  const re = /<strong>\s*(?:(?:[A-Za-z0-9' -]+)\s+)?(?:Parallels|Versions):\s*<\/strong>\s*([^<]+)/gi;
  let match;

  while ((match = re.exec(text)) !== null) {
    const list = safeString_(match[1])
      .replace(/\.$/, "")
      .split(";")
      .map(function(part) { return part.trim(); })
      .filter(Boolean);

    list.forEach(function(label) {
      out.push({
        code: product.code,
        sport: product.sport,
        applies_to_section: section,
        applies_to_subset: subset,
        parallel_name: cleanParallelName_(label),
        serial_no: extractSerialText_(label)
      });
    });
  }

  return out;
}

function cleanParallelName_(label) {
  let out = safeString_(label).trim();
  out = out.replace(/\s*\([^)]*\)\s*$/g, "").trim();
  out = out.replace(/\s*\b1\s*\/\s*1\b\s*$/i, "").trim();
  out = out.replace(/\s*#?\s*\/\s*\d+\s*$/g, "").trim();
  return out || safeString_(label).trim();
}

function dedupeParallelRows_(rows) {
  const seen = {};
  const out = [];

  rows.forEach(function(row) {
    const key = [
      row.code,
      row.applies_to_section,
      row.applies_to_subset,
      row.parallel_name,
      row.serial_no
    ].join("|");
    if (seen[key]) return;
    seen[key] = true;
    out.push(row);
  });

  return out;
}

function extractSerialText_(label) {
  const raw = safeString_(label);
  let m = raw.match(/#?\/\s*(\d+)/);
  if (m) return "/" + m[1];
  if (/1\/1/.test(raw)) return "/1";
  if (/one\s*of\s*one/i.test(raw)) return "/1";
  return "";
}

function extractPageTitle_(html) {
  const h1 = safeString_(html).match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  if (h1) return cleanProductTitle_(stripHtml_(h1[1]));

  const title = safeString_(html).match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (title) return cleanProductTitle_(stripHtml_(title[1]));

  return "";
}

function cleanProductTitle_(title) {
  return decodeEntities_(safeString_(title))
    .replace(/\s*-\s*Checklistcenter\.com\s*$/i, "")
    .replace(/\s*[-–]\s*(Baseball|Basketball|Football|Hockey|Soccer)\s*Card\s*Checklist\s*$/i, " $1")
    .replace(/\s*Card\s*Checklist\s*$/i, "")
    .replace(/\b(Baseball|Basketball|Football|Hockey|Soccer)\s+\1\b$/i, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanHeading_(heading) {
  return decodeEntities_(safeString_(heading)).replace(/\s+/g, " ").trim();
}

function isNonChecklistHeading_(heading) {
  return /configuration|box break|overview|release date/i.test(heading);
}

function simplifySubsetName_(heading, displayName) {
  let subset = safeString_(heading);
  const productBase = safeString_(displayName)
    .replace(/\b(Baseball|Basketball|Football|Hockey|Soccer)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();

  // Remove only the enclosing release prefix. Years, brands and punctuation
  // inside an update/throwback subset are part of its identity.
  const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
  for (const prefix of [safeString_(displayName), productBase].filter(Boolean).sort((a,b)=>b.length-a.length)) {
    const pattern = new RegExp("^" + escape(prefix) + "(?:\\s+[–—-]\\s*|\\s+|$)","i");
    if (pattern.test(subset)) { subset=subset.replace(pattern,""); break; }
  }
  subset = subset.replace(/^\s*[–—-]\s*/, "");
  subset = subset.replace(/\s+Set\s*$/i, "");
  subset = subset.replace(/\s+/g, " ").trim();

  return subset || heading;
}

function inferChecklistSection_(heading) {
  const h = normalize_(heading);
  if (/auto|autograph|signature|scripts|ink|endorsed|spotlight signatures/.test(h)) return "Autograph";
  if (/relic|material|memorabilia|patch|jumbo|swatch/.test(h)) return "Relic";
  if (/variation|short print|ssp|sp\b/.test(h)) return "Variation";
  if (/insert|night moves|sneaker|color blast|downtown|stained glass|features|framed|vintage/.test(h)) return "Insert";
  if (/base/.test(h)) return "Base";
  return "Insert";
}

function inferRowTag_(section, subset, player, team) {
  const rawHay = [section, subset, player, team].join(" ");
  const hay = normalize_(rawHay);
  const tags = [];
  if (/rookie| rc\b/.test(hay)) tags.push("RC");
  const serial = extractSerialTag_(rawHay);
  if (serial) tags.push(serial);
  return tags.join(", ");
}

function extractSerialTag_(value) {
  const raw = decodeEntities_(safeString_(value));
  if (/\b1\s*\/\s*1\b/i.test(raw)) return "/1";

  let m = raw.match(/#?\s*\/\s*(\d+)(?:\s*or\s*less)?/i);
  if (m) {
    return raw.match(/or\s*less/i) ? "/" + m[1] + " or less" : "/" + m[1];
  }
  return "";
}

function cleanPlayerName_(value) {
  return decodeEntities_(safeString_(value)).replace(/\s+/g, " ").trim();
}

function cleanTeamName_(value) {
  return decodeEntities_(safeString_(value))
    .replace(/\b1\s*\/\s*1\b/gi, "")
    .replace(/#?\s*\/\s*\d+(?:\s*or\s*less)?/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

function inferManufacturer_(title) {
  const raw = safeString_(title);
  if (/Topps/i.test(raw)) return "Topps";
  if (/Bowman/i.test(raw)) return "Bowman";
  if (/Panini/i.test(raw)) return "Panini";
  if (/Upper Deck/i.test(raw)) return "Upper Deck";
  if (/O-Pee-Chee|O Pee Chee/i.test(raw)) return "Upper Deck";
  return "";
}

function buildProductCode_(title, sport) {
  return normalize_(title)
    .replace(/\b(19|20)(\d{2})-(\d{2})\b/g, "$1$2_$3")
    .replace(/\s+/g, "_")
    .replace(/[^a-z0-9_]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "")
    + (normalize_(title).indexOf(normalize_(sport)) > -1 ? "" : "_" + normalize_(sport));
}

function buildKeywordString_(title, sport, manufacturer, product) {
  return [
    title,
    title + " checklist",
    title + " cards",
    title + " parallels",
    title + " autographs",
    [manufacturer, product, sport].filter(Boolean).join(" "),
    [product, sport, "checklist"].filter(Boolean).join(" ")
  ].filter(Boolean).join(", ");
}

function fetchText_(url) {
  // Some public sources (e.g. checklistcenter.com) reject non-browser User-Agents
  // with an HTTP 406, which surfaced to operators as a misleading "Timeout".
  // Send a browser-like User-Agent + Accept so those sources respond normally.
  // Safe for our own endpoints (GitHub API, app data JSON, WP JSON) which ignore UA.
  const res = UrlFetchApp.fetch(url, {
    method: "get",
    muteHttpExceptions: true,
    followRedirects: true,
    headers: {
      "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,application/json;q=0.9,*/*;q=0.8"
    }
  });

  const code = res.getResponseCode();
  if (code < 200 || code >= 300) {
    const err = new Error("Fetch failed " + code + " for " + url);
    err.statusCode = code;
    throw err;
  }

  return res.getContentText();
}

function buildMissingRecommendedAction_(title, sport) {
  return "Create approval task: inspect source checklist, import into " + titleCase_(sport) + " source sheet, publish that source, rebuild index if product is new, then retest search.";
}

function normalizeTitleFromLink_(value) {
  let title = stripHtml_(value);
  title = title.replace(/\s+/g, " ").trim();

  if (!title || title.length < 8) return "";

  title = title
    .replace(/\s*[-–]\s*Soccer Card Checklist\s*$/i, " Soccer")
    .replace(/\s*[-–]\s*Basketball Card Checklist\s*$/i, " Basketball")
    .replace(/\s*[-–]\s*Baseball Card Checklist\s*$/i, " Baseball")
    .replace(/\s*[-–]\s*Football Card Checklist\s*$/i, " Football")
    .replace(/\s*[-–]\s*Hockey Card Checklist\s*$/i, " Hockey")
    .replace(/\s*Card Checklist\s*$/i, "")
    .replace(/\s*Checklist\s*$/i, "")
    .replace(/\b(Baseball|Basketball|Football|Hockey|Soccer)\s+\1\b$/i, "$1")
    .replace(/\s+/g, " ")
    .trim();

  return title;
}

function titleFromChecklistCenterHref_(href) {
  const raw = safeString_(href).split("?")[0].replace(/\/$/, "");
  const slug = raw.split("/").pop() || "";
  if (!slug || !/card-checklist$/i.test(slug)) return "";

  return slug
    .replace(/-card-checklist$/i, "")
    .split("-")
    .filter(Boolean)
    .map(function(part) {
      if (/^\d{4}$/.test(part)) return part;
      if (/^\d{2}$/.test(part)) return part;
      if (part.toLowerCase() === "nba") return "NBA";
      if (part.toLowerCase() === "wnba") return "WNBA";
      if (part.toLowerCase() === "mls") return "MLS";
      if (part.toLowerCase() === "uefa") return "UEFA";
      if (part.toLowerCase() === "fifa") return "FIFA";
      return part.charAt(0).toUpperCase() + part.slice(1);
    })
    .join(" ")
    .replace(/\b26\b/g, "26")
    .replace(/\s+/g, " ")
    .trim();
}

function inferSport_(value) {
  const text = normalize_(value);

  const soccerSignals = [
    "soccer",
    "uefa",
    "fifa",
    "premier league",
    "champions league",
    "europa league",
    "conference league",
    "club competitions",
    "world cup",
    "road to fifa",
    "efl",
    "epl",
    "mls",
    "la liga",
    "bundesliga",
    "serie a",
    "ligue 1",
    "k league",
    "merlin",
    "fc barcelona",
    "real madrid",
    "arsenal",
    "sl benfica",
    "chelsea",
    "liverpool",
    "manchester",
    "bayern",
    "psg"
  ];

  for (let i = 0; i < soccerSignals.length; i++) {
    if (text.indexOf(soccerSignals[i]) > -1) return "soccer";
  }

  if (text.indexOf("nba") > -1 || text.indexOf("wnba") > -1 || text.indexOf("euroleague") > -1) return "basketball";
  if (text.indexOf("nfl") > -1) return "football";
  if (text.indexOf("mlb") > -1) return "baseball";
  if (text.indexOf("nhl") > -1) return "hockey";

  for (let i = 0; i < CM_ALLOWED_SPORTS.length; i++) {
    if (text.indexOf(CM_ALLOWED_SPORTS[i]) > -1) return CM_ALLOWED_SPORTS[i];
  }

  return "";
}

function getSportInferenceSelfTest_() {
  const cases = [
    { title: "2025-26 Panini's Football EFL Soccer", expected: "soccer" },
    { title: "2025 Topps Finest Football", expected: "football" },
    { title: "2025 Topps Chrome Sapphire Premier League Soccer", expected: "soccer" },
    { title: "2025 Panini Prizm Football", expected: "football" },
    { title: "2025-26 Topps UEFA Japan Edition Soccer", expected: "soccer" },
    { title: "2025-26 Donruss Road To World Cup", expected: "soccer" },
    { title: "2026 Topps Tribute Baby Analysis Baseball Cards", expected: "baseball" }
  ];
  const results = cases.map(function(testCase) {
    const actual = inferSport_(testCase.title);
    return {
      title: testCase.title,
      expected: testCase.expected,
      actual: actual,
      ok: actual === testCase.expected
    };
  });
  const failed = results.filter(function(result) {
    return !result.ok;
  });

  return {
    ok: failed.length === 0,
    passed: results.length - failed.length,
    failed_count: failed.length,
    failed: failed,
    results: results
  };
}

function isAllowedSport_(sport) {
  return CM_ALLOWED_SPORTS.indexOf(normalize_(sport)) > -1;
}

function hasBlockedTerm_(value) {
  const text = normalize_(value);
  return CM_BLOCKED_TERMS.some(function(term) {
    const normalizedTerm = normalize_(term);
    if (!normalizedTerm) return false;
    return (" " + text + " ").indexOf(" " + normalizedTerm + " ") > -1;
  });
}

function absoluteChecklistCenterUrl_(href) {
  const raw = safeString_(href).trim();
  if (!raw) return "";
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.charAt(0) === "/") return CM_CHECKLISTCENTER_HOME.replace(/\/$/, "") + raw;
  return CM_CHECKLISTCENTER_HOME + raw;
}

function stripHtml_(value) {
  return decodeEntities_(safeString_(value)
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function decodeEntities_(value) {
  return safeString_(value)
    .replace(/&amp;/g, "&")
    .replace(/&#8211;|&ndash;/g, "-")
    .replace(/&#8212;|&mdash;/g, "-")
    .replace(/&#8217;|&rsquo;/g, "'")
    .replace(/&#8220;|&ldquo;/g, "\"")
    .replace(/&#8221;|&rdquo;/g, "\"")
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&quot;/g, "\"")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, function(match, code) {
      return String.fromCharCode(Number(code));
    });
}

function normalize_(value) {
  return safeString_(value)
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^\w\s'-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function titleCase_(value) {
  return safeString_(value).replace(/\b\w/g, function(c) {
    return c.toUpperCase();
  });
}

function parseBody_(e) {
  try {
    return JSON.parse((e && e.postData && e.postData.contents) || "{}");
  } catch (err) {
    return {};
  }
}

function safeString_(value) {
  if (value === null || value === undefined) return "";
  return String(value);
}

function shallowClone_(obj) {
  const out = {};
  Object.keys(obj || {}).forEach(function(key) {
    out[key] = obj[key];
  });
  return out;
}

function json_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// Explicit transition-season sources; historical and current aliases stay intact.
const CM_UPCOMING_CHECKLIST_SOURCES = {
  "baseball": {
    "2027": "1S5hGR027EOL2oVztNrTpsBkextVs8JYk_pQcpMbgQTI"
  },
  "football": {
    "2027": "1xXN0W3bV84QZ79rwo5a8FuUwgA8mmVjzdX_YO3ujIkU"
  },
  "basketball": {
    "2026-27": "1oWXGj7UR8labT48x2jIHpDjApbySSAnsHu2V-3PgZX4",
    "2027": "1NzwBCfYp7UphIl5GgmHqHGgtX9NYIcuQrfk7933VQuA"
  },
  "hockey": {
    "2026-27": "1adQbzgv77VdkE_md_XbIUnlCaQFzas2i58p789Cz_80"
  },
  "soccer": {
    "2026-27": "1MMfGfJiEx33ijaS7X3fxxWnpXCEU8KzRSnr1Fcro92M"
  }
};
Object.keys(CM_UPCOMING_CHECKLIST_SOURCES).forEach(function(sport) {
  Object.assign(CM_CHECKLIST_SOURCE_MAP[sport], CM_UPCOMING_CHECKLIST_SOURCES[sport]);
});

/* Pipeline v2: recoverable imports and asynchronous publishing. */
let CM_IMPORT_TRANSACTION = null;

function replaceRowsByCode_(ss, sheetName, code, objects, defaultHeaders) {
  const sh = ensureSheetWithHeaders_(ss, sheetName, defaultHeaders);
  const headers = getHeaders_(sh);
  const prepared = objects.map(obj => headers.map(header => safeString_(objectValueForHeader_(obj, header))));
  validateSheetWriteRows_(prepared, headers.length, sheetName);
  snapshotImportProduct_(ss, sh, code);
  const existing = getRowNumbersByFirstColumnValue_(sh, code);
  // Write contiguous ranges, rather than two network calls for every card.
  let offset = 0;
  while (offset < Math.min(existing.length, prepared.length)) {
    let end = offset + 1;
    while (end < Math.min(existing.length, prepared.length) && existing[end] === existing[end - 1] + 1) end++;
    sh.getRange(existing[offset], 1, end - offset, headers.length).setNumberFormat("@").setValues(prepared.slice(offset, end));
    offset = end;
  }
  if (prepared.length > existing.length) {
    const start = sh.getLastRow() + 1;
    const extra = prepared.slice(existing.length);
    if (start + extra.length - 1 > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), start + extra.length - 1 - sh.getMaxRows());
    sh.getRange(start, 1, extra.length, headers.length).setNumberFormat("@").setValues(extra);
  }
  // Clearing only this product's surplus cells preserves unrelated rows/formats.
  let cursor = prepared.length;
  while (cursor < existing.length) {
    let end = cursor + 1;
    while (end < existing.length && existing[end] === existing[end - 1] + 1) end++;
    sh.getRange(existing[cursor], 1, end - cursor, headers.length).clearContent();
    cursor = end;
  }
}

function upsertProducts_(ss, code, row) {
  const sh = ensureSheetWithHeaders_(ss, CM_PRODUCTS_SHEET, Object.keys(row));
  snapshotImportProduct_(ss, sh, code);
  return upsertProductsBase_(ss, code, row);
}

function upsertPrvIndex_(ss, product) {
  const sh = ensureSheetWithHeaders_(ss, CM_PRV_INDEX_SHEET, ["code", "display_name", "keywords", "year", "sport", "manufacturer", "product", "cmURL"]);
  snapshotImportProduct_(ss, sh, product.code);
  return upsertPrvIndexBase_(ss, product);
}

function snapshotImportProduct_(ss, sh, code) {
  if (!CM_IMPORT_TRANSACTION || CM_IMPORT_TRANSACTION.restoring) return;
  if (CM_IMPORT_TRANSACTION.data.snapshots.some(s => s.sheet === sh.getName() && s.spreadsheet === ss.getId() && s.code === code)) return;
  const values = sh.getDataRange().getValues();
  CM_IMPORT_TRANSACTION.data.snapshots.push({ spreadsheet: ss.getId(), sheet: sh.getName(), code: code,
    headers: values[0] || [], rows: values.slice(1).filter(row => safeString_(row[0]).trim() === code) });
  CM_IMPORT_TRANSACTION.file.setContent(JSON.stringify(CM_IMPORT_TRANSACTION.data));
  markImportState_(ss, code, "writing");
}

function markImportState_(ss, code, stage) {
  const sheet = ensureSheetWithHeaders_(ss, "CMImportStatus", ["code", "stage", "updated_at"]);
  const rows = getRowNumbersByFirstColumnValue_(sheet, code);
  const values = [[code, stage, new Date().toISOString()]];
  if (rows.length) sheet.getRange(rows[0], 1, 1, 3).setValues(values);
  else sheet.appendRow(values[0]);
}

function restoreImportSnapshotInitial_(transaction) {
  transaction.restoring = true;
  transaction.data.snapshots.slice().reverse().forEach(snapshot => {
    const ss = SpreadsheetApp.openById(snapshot.spreadsheet);
    const sh = ss.getSheetByName(snapshot.sheet);
    if (!sh) throw new Error("Recovery sheet missing: " + snapshot.sheet);
    const objects = snapshot.rows.map(row => {
      const obj = {}; snapshot.headers.forEach((header, index) => { obj[header] = row[index]; }); return obj;
    });
    replaceRowsByCode_(ss, snapshot.sheet, snapshot.code, objects, snapshot.headers);
    markImportState_(ss, snapshot.code, "restored");
  });
  transaction.data.stage = "restored";
  transaction.file.setContent(JSON.stringify(transaction.data));
}

function runRecoverableImport_(input, kind, operation) {
  requireOperatorKey_(input && input.key);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return {ok:false, status:"import_busy", error:"Another source import is running. Wait before retrying."};
  const props = PropertiesService.getScriptProperties();
  const identity = kind + "|" + safeString_(input && (input.sourceUrl || input.url)) + "|" + safeString_(input && input.sport);
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, identity, Utilities.Charset.UTF_8).map(n => (n & 255).toString(16).padStart(2,"0")).join("");
  const property = "CM_IMPORT_RECOVERY_" + digest;
  try {
    const oldId = props.getProperty(property);
    if (oldId) {
      const file = importRecoveryDocument_(oldId);
      const data = JSON.parse(file.getBlob().getDataAsString());
      if (data.stage === "writing") {
        CM_IMPORT_TRANSACTION = {file:file, data:data};
        restoreImportSnapshot_(CM_IMPORT_TRANSACTION);
      }
    }
    const data = {stage:"writing", source: input.sourceUrl || input.url || "", started_at:new Date().toISOString(), snapshots:[]};
    const file = importRecoveryDocument_("", "Sentinel import recovery " + digest);
    file.setContent(JSON.stringify(data));
    props.setProperty(property, file.getId());
    CM_IMPORT_TRANSACTION = {file:file, data:data};
    const result = operation();
    if (data.snapshots.length) {
      const validation = result && result.validation || {};
      const expected = result && result.wrote || {};
      const exact = kind === "prv"
        ? validation.ok && Number(validation.product_rows || validation.rows || validation.row_count) === expected.rows
        : validation.ok && validation.product_rows === 1 && validation.checklist_rows === expected.rows && validation.parallel_rows === expected.parallels;
      if (!exact) throw new Error("Exact source row validation failed; restoring the prior product.");
      data.snapshots.forEach(snapshot => markImportState_(SpreadsheetApp.openById(snapshot.spreadsheet), snapshot.code, "complete"));
    }
    data.stage = "complete";
    file.setContent(JSON.stringify(data));
    result.recovery_snapshot_id = file.getId();
    return result;
  } catch (err) {
    let recovery = "No rows were changed.";
    try {
      if (CM_IMPORT_TRANSACTION && CM_IMPORT_TRANSACTION.data.snapshots.length) {
        restoreImportSnapshot_(CM_IMPORT_TRANSACTION); recovery = "The previous product rows were restored.";
      }
    } catch (restoreError) { recovery = "Recovery needs review: " + restoreError.message; }
    return {ok:false, status:"import_failed", error:String(err && err.message || err), recovery:recovery,
      recovery_snapshot_id: CM_IMPORT_TRANSACTION && CM_IMPORT_TRANSACTION.file.getId() || ""};
  } finally { CM_IMPORT_TRANSACTION = null; lock.releaseLock(); }
}

function executeSourceImport_(input) {
  const result = runRecoverableImport_(input, "checklist", () => executeSourceImportBase_(Object.assign({}, input, {publish:"0"})));
  if (result.ok && shouldPublishAfterImport_(input && input.publish)) {
    result.publish = publishChecklistAfterImport_(Object.assign({}, result.product, {async:"1"}), input.key);
    result.status = result.publish && result.publish.status || "written_needs_publish";
  }
  return result;
}

function executePrvSourceImportPipelinePrevious_(input) {
  return runRecoverableImport_(input, "prv", () => executePrvSourceImportBase_(input));
}

function publishChecklistAfterImport_(product, key) {
  const url = PropertiesService.getScriptProperties().getProperty(CM_STATIC_EXPORTER_URL_PROPERTY);
  if (!url) return {ok:false,error:"Static Data Exporter URL is not configured."};
  return postStaticExporterJson_(url, {action:"publishChecklistAfterImport", sport:product.sport,
    bucket:getPublishBucketForChecklist_(product.sport, product.target_bucket || product.year), code:product.code,
    async:product.async || "", request_id:product.request_id || "", job_id:product.job_id || "", key:key}, "Checklist publish request failed");
}

function publishImportedChecklist_(input) {
  requireOperatorKey_(input && input.key);
  const product = {sport:normalize_(input.sport), code:safeString_(input.code).trim(), target_bucket:safeString_(input.bucket || input.year).trim(),
    async:input.async || "", request_id:input.request_id || "", job_id:input.job_id || ""};
  if (!product.sport || !product.code || !product.target_bucket) return {ok:false,error:"Missing sport, bucket or product code."};
  const publish = publishChecklistAfterImport_(product, input.key);
  return {ok:!!publish.ok,status:publish.status || "needs_review",product:product,publish:publish,job:publish.job || null,
    public_pending:publish.status === "published_pages_pending",updated_at:new Date().toISOString()};
}

function importRecoveryDocumentInitial_(id, name) {
  // Use the existing Sheets authorization; recovery does not require new Drive access.
  const document = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.create(name);
  const sheet = document.getSheets()[0];
  return {getId:() => document.getId(), getBlob:() => ({getDataAsString:() => sheet.getDataRange().getValues().map(row => row[0]).join("")}),
    setContent:text => {
      const chunks = [];
      for (let start = 0; start < text.length;) {
        let end = Math.min(start + 30000, text.length);
        if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1])) end--;
        chunks.push([text.slice(start, end)]); start = end;
      }
      sheet.getDataRange().clearContent();
      if (chunks.length > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), chunks.length - sheet.getMaxRows());
      sheet.getRange(1, 1, chunks.length || 1, 1).setNumberFormat("@").setValues(chunks.length ? chunks : [[""]]);
    }};
}


function restoreImportSnapshot_(transaction) {
  transaction.restoring = true;
  const targets = {};
  transaction.data.snapshots.forEach(snapshot => { targets[snapshot.spreadsheet + "|" + snapshot.code] = snapshot; });
  Object.keys(targets).forEach(key => {
    const snapshot = targets[key];
    markImportState_(SpreadsheetApp.openById(snapshot.spreadsheet), snapshot.code, "writing");
  });
  transaction.data.snapshots.slice().reverse().forEach(snapshot => {
    const ss = SpreadsheetApp.openById(snapshot.spreadsheet);
    if (!ss.getSheetByName(snapshot.sheet)) throw new Error("Recovery sheet missing: " + snapshot.sheet);
    const objects = snapshot.rows.map(row => {
      const obj = {}; snapshot.headers.forEach((header, index) => { obj[header] = row[index]; }); return obj;
    });
    replaceRowsByCode_(ss, snapshot.sheet, snapshot.code, objects, snapshot.headers);
  });
  Object.keys(targets).forEach(key => {
    const snapshot = targets[key];
    markImportState_(SpreadsheetApp.openById(snapshot.spreadsheet), snapshot.code, "restored");
  });
  transaction.data.stage = "restored";
  transaction.file.setContent(JSON.stringify(transaction.data));
}

function importRecoveryDocument_(id, name) {
  const document = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.create(name);
  const sheet = document.getSheets()[0];
  return {getId:() => document.getId(), getBlob:() => ({getDataAsString:() => {
    const values = sheet.getDataRange().getValues();
    const marker = values.filter(row => row[1] === "complete").pop();
    if (!marker) {
      const boundary = values.findIndex(row => row[1] !== undefined && row[1] !== "");
      const legacy = values.slice(0,boundary < 0 ? values.length : boundary).map(row => row[0]).join("");
      try { if (Array.isArray(JSON.parse(legacy).snapshots)) return legacy; } catch (err) {}
      throw new Error("No complete import recovery record exists.");
    }
    const chunks = values.filter(row => row[0] === marker[0] && row[1] !== "complete").sort((a,b) => Number(a[1])-Number(b[1]));
    if (chunks.length !== Number(marker[2]) || chunks.some((row,i) => Number(row[1]) !== i)) throw new Error("Import recovery record is incomplete.");
    return chunks.map(row => row[3]).join("");
  }}),setContent:text => {
    // Append a version and commit marker. An interrupted save cannot erase the
    // previous complete recovery record.
    const version = Utilities.getUuid(), chunks = [];
    for (let start = 0; start < text.length;) {
      let end = Math.min(start + 30000, text.length);
      if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1])) end--;
      chunks.push(text.slice(start,end)); start=end;
    }
    if (!chunks.length) chunks.push("");
    const rows = chunks.map((chunk,index) => [version,String(index),String(chunks.length),chunk]);
    const startRow = sheet.getLastRow() + 1;
    if (startRow + rows.length > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), startRow + rows.length - sheet.getMaxRows());
    sheet.getRange(startRow,1,rows.length,4).setNumberFormat("@").setValues(rows);
    sheet.getRange(startRow+rows.length,1,1,4).setNumberFormat("@").setValues([[version,"complete",String(rows.length),""]]);
  }};
}

// Editor-only verification fixtures; these do not touch production source sheets.
function runSentinelImportRecoverySmokeTest() {
  const id = Utilities.getUuid(), code = "pipeline_fixture";
  const ss = SpreadsheetApp.create("Sentinel pipeline verification " + id);
  const products = ss.getSheets()[0]; products.setName("Products");
  products.getRange(1,1,2,2).setValues([["code","display_name"],[code,"Pipeline fixture"]]);
  const rows = ss.insertSheet("ChecklistRows");
  rows.getRange(1,1,5,2).setValues([["code","player"],[code,"old1"],["unrelated","KEEP"],[code,"old2"],[code,"old3"]]);
  const parallels = ss.insertSheet("Parallels");
  parallels.getRange(1,1,3,2).setValues([["code","parallel_name"],[code,"obsolete"],["unrelated","KEEP"]]);
  const input = {sourceUrl:"pipeline-fixture-"+id,sport:"baseball",key:PropertiesService.getScriptProperties().getProperty(CM_OPERATOR_KEY_PROPERTY)};
  const imported = runRecoverableImport_(input,"checklist",() => {
    upsertProducts_(ss,code,{code:code,display_name:"Pipeline fixture"});
    replaceRowsByCode_(ss,"ChecklistRows",code,[{code:code,player:"new1"}],["code","player"]);
    replaceRowsByCode_(ss,"Parallels",code,[],["code","parallel_name"]);
    return {ok:true,wrote:{rows:1,parallels:0},validation:validateWrittenProduct_(ss,code)};
  });
  if (!imported.ok) throw new Error(JSON.stringify(imported));
  const saved = JSON.parse(importRecoveryDocument_(imported.recovery_snapshot_id).getBlob().getDataAsString());
  if (saved.snapshots.length !== 3) throw new Error("Recovery snapshot did not preserve all three product tables.");
  const failed = runRecoverableImport_(Object.assign({},input,{sourceUrl:input.sourceUrl+"-rollback"}),"checklist",() => {
    replaceRowsByCode_(ss,"ChecklistRows",code,[{code:code,player:"bad1"},{code:code,player:"bad2"}],["code","player"]);
    throw new Error("Intentional recovery smoke-test failure");
  });
  const actual = validateWrittenProduct_(ss,code);
  const unrelated = countRowsByFirstColumn_(rows,"unrelated") === 1 && countRowsByFirstColumn_(parallels,"unrelated") === 1;
  if (failed.ok || actual.checklist_rows !== 1 || actual.parallel_rows !== 0 || !unrelated) throw new Error("Real Sheet rollback or unrelated-row preservation failed.");
  Logger.log(JSON.stringify({ok:true,mode:"isolated_google_sheet_fixture",source:ss.getUrl(),snapshot:imported.recovery_snapshot_id,
    exact_replacement:true,empty_parallels:true,rollback:true,unrelated_rows_preserved:true,counts:actual}));
}

function runSentinelOperatorPipelineSmokeTest() {
  const result = publishImportedChecklist_({sport:"hockey",bucket:"2026",code:"2026_upper_deck_team_canada_juniors_hockey_cards_checklist",async:"1",
    request_id:"pipeline-hockey-"+Utilities.getUuid(),key:PropertiesService.getScriptProperties().getProperty(CM_OPERATOR_KEY_PROPERTY)});
  Logger.log(JSON.stringify(result));
}

function executePrvSourceImport_(input) {
  return runRecoverableImport_(input,"prv",() => {
    const preview = previewPrvSource_(input);
    if (!preview || !preview.ok || preview.status !== "preview_ready") return {ok:false,error:"PRV source is not ready for import.",preview:preview};
    if (preview.multi_product) return {ok:false,error:"This article contains multiple products. Split and review their rows before importing.",preview:preview};
    if(!input.previewToken || input.previewToken!==preview.preview_token || input.targetCode!==preview.product.code) return {ok:false,error:"The reviewed source or product target changed. Reopen the preview before writing.",preview:preview};
    // Parse the full source again for the write; the preview response is capped.
    const html = fetchText_(input.sourceUrl || input.url);
    const rows = parseSlabSquatchPrintRunRows_(extractSubstackBodyHtml_(html),input.sourceUrl || input.url);
    if (!rows.length || rows.length !== preview.row_count || prvImportRowsFingerprint_(rows)!==preview.source_fingerprint) throw new Error("PRV source changed or could not be fully parsed. Preview it again before writing.");
    const product = preview.product, ss = SpreadsheetApp.openById(getVaultSpreadsheetId_());
    const authoritative=resolvePrvImportIdentity_(product,readPrvImportCatalog_(ss));
    if(authoritative.state==="uncertain" || authoritative.match && (authoritative.match.code!==product.code || preview.identity_state!=="existing")) throw new Error("The source Sheet already contains this product under an unreviewed identity. Resolve its existing code before importing.");
    upsertPrvIndex_(ss,product);
    replaceRowsByCode_(ss,CM_PRODUCTS_SHEET,product.code,rows.map(row => prvRowToSheetObject_(product,row)),
      ["code","display_name","keywords","year","sport","manufacturer","product","setType","setLine","printRun","serial","subSetSize","notes","cmURL"]);
    return {ok:true,status:"written_needs_publish",target_tool:"prv",product:product,source_url:input.sourceUrl || input.url,
      target_spreadsheet_id:ss.getId(),target_bucket:product.year,wrote:{index:1,rows:rows.length},validation:validateWrittenPrvProduct_(ss,product.code)};
  });
}

function publishPrvVaultStaticData_(input) {
  if (!input.async && !input.job_id) return publishPrvVaultStaticDataPipelinePrevious_(input);
  requireOperatorKey_(input && input.key);
  const url = PropertiesService.getScriptProperties().getProperty(CM_STATIC_EXPORTER_URL_PROPERTY);
  if (!url) return {ok:false,error:"Static Data Exporter URL is not configured."};
  const publish = postStaticExporterJson_(url,{action:"publishVaultStaticDataToGitHub",code:input.code,sport:input.sport || "",bucket:input.bucket || "",
    async:input.async || "",job_id:input.job_id || "",request_id:input.request_id || "",key:input.key},"PRV publish job request failed");
  return {ok:!!publish.ok,status:publish.status,publish:publish,job:publish.job || null,public_pending:publish.status === "published_pages_pending"};
}

function runSentinelPrvPipelineSmokeTest() {
  Logger.log(JSON.stringify(publishPrvVaultStaticData_({code:"2026_bowman_chrome_sapphire_baseball",sport:"baseball",bucket:"2026",async:"1",
    request_id:"pipeline-prv-"+Utilities.getUuid(),key:PropertiesService.getScriptProperties().getProperty(CM_OPERATOR_KEY_PROPERTY)})));
}
