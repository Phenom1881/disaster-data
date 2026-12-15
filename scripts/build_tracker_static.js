#!/usr/bin/env node
/* ----------------------------------------------------------------------------
   build_tracker_static.js

   Makes the Declaration Tracker read the same with or without JavaScript, and
   makes its download match what the page shows.

   1. Reads the daily ledger (archive/ops-briefings/declaration-tracker.json)
      and applies the hand corrections in tracker-requests.js, the same code
      the page runs in the browser, so the two can never count differently.
   2. Writes the corrected list to
      archive/ops-briefings/declaration-tracker-current.json, which the page
      offers as its "Request data (JSON)" download.
   3. Writes the headline figures and the list of waiting requests into
      declaration-tracker.html. The page's script replaces them when it runs,
      so readers see no change; search engines and AI tools that do not run
      scripts now see real figures instead of placeholders.

   Run from the repository root: node scripts/build_tracker_static.js
   Called every morning by "build ops pages.py". Exits nonzero on a problem
   without touching the page.
---------------------------------------------------------------------------- */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = process.cwd();
const OUT = process.env.DD_OUT || "archive";
const LEDGER = path.join(ROOT, OUT, "ops-briefings", "declaration-tracker.json");
const CURRENT = path.join(ROOT, OUT, "ops-briefings", "declaration-tracker-current.json");
const RULES = path.join(ROOT, "tracker-requests.js");
const PAGE = path.join(ROOT, "declaration-tracker.html");

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const STATE_SLUGS = {
  AL: "alabama", AK: "alaska", AS: "american-samoa", AZ: "arizona", AR: "arkansas", CA: "california",
  CO: "colorado", CT: "connecticut", DE: "delaware", DC: "washington-dc", FM: "fed-states-of-micronesia",
  FL: "florida", GA: "georgia", GU: "guam", HI: "hawaii", ID: "idaho", IL: "illinois", IN: "indiana",
  IA: "iowa", KS: "kansas", KY: "kentucky", LA: "louisiana", ME: "maine", MD: "maryland",
  MA: "massachusetts", MI: "michigan", MN: "minnesota", MS: "mississippi", MO: "missouri", MT: "montana",
  MP: "n-mariana-islands", NE: "nebraska", NV: "nevada", NH: "new-hampshire", NJ: "new-jersey",
  NM: "new-mexico", NY: "new-york", NC: "north-carolina", ND: "north-dakota", OH: "ohio", OK: "oklahoma",
  OR: "oregon", PA: "pennsylvania", PR: "puerto-rico", RI: "rhode-island", SC: "south-carolina",
  SD: "south-dakota", TN: "tennessee", TX: "texas", VI: "us-virgin-islands", UT: "utah", VT: "vermont",
  VA: "virginia", WA: "washington", WV: "west-virginia", WI: "wisconsin", WY: "wyoming"
};

/* ------------------------------------------------ helpers copied from the page */
function isIso(x) { return typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x); }
function fd(iso) { const p = (iso || "").split("-"); return isIso(iso) ? MON[+p[1] - 1] + " " + (+p[2]) + ", " + p[0] : ""; }
function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]); }
function plural(n, w, ws) { return n + " " + (n === 1 ? w : (ws || w + "s")); }
function daysBetween(a, b) { return isIso(a) && isIso(b) ? Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 864e5) : null; }
function median(a) { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); }
function nullLast(a, b, desc) {
  const an = (a == null || a === ""), bn = (b == null || b === "");
  if (an || bn) return an && bn ? 0 : (an ? 1 : -1);
  if (typeof a === "string") return desc ? b.localeCompare(a) : a.localeCompare(b);
  return desc ? b - a : a - b;
}
function byName(a, b) { return String(a.requester || "").localeCompare(String(b.requester || "")) || nullLast(a.requested, b.requested, false) || String(a.id).localeCompare(String(b.id)); }
function longest(a, b) { return nullLast(a._wait, b._wait, true) || byName(a, b); }

/* ------------------------------------------------ the page's own rules */
function loadRules() {
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(RULES, "utf8"), sandbox, { filename: "tracker-requests.js" });
  const T = sandbox.window.DDTracker;
  if (!T || typeof T.applyManual !== "function" || typeof T.isWaiting !== "function") {
    throw new Error("tracker-requests.js did not define DDTracker.applyManual and isWaiting");
  }
  return T;
}

/* Same steps as prepare() in declaration-tracker.html. */
function prepare(data, T) {
  if (!data || !Array.isArray(data.requests) || !isIso(data.as_of)) throw new Error("The ledger is incomplete.");
  const fixed = T.applyManual(data);
  const last = fixed.last_brief_with_table || "";
  const asOf = fixed.as_of;
  const rows = (fixed.requests || []).map(r => {
    const waiting = T.isWaiting(r, last);
    const decided = !waiting && r.status !== "open";
    const wait = waiting ? daysBetween(r.requested, asOf) : (typeof r.days === "number" ? r.days : null);
    return { r, _waiting: waiting, _decided: decided, _wait: wait, requester: r.requester, requested: r.requested, id: r.id };
  });
  return { fixed, rows, pending: rows.filter(x => x._waiting), decided: rows.filter(x => x._decided) };
}

function kindWords(r) {
  const base = r.type === "EM" ? "emergency declaration" : (r.type === "FM" ? "fire management declaration" : "major disaster declaration");
  return r.appeal ? base + " appeal" : base;
}

function requesterHtml(r) {
  const slug = STATE_SLUGS[r.code];
  const isState = slug && !r.tribe && r.requester;
  return isState ? '<a href="/states/' + slug + '.html">' + esc(r.requester) + "</a>" : esc(r.requester || r.code || "Unknown requester");
}

function staticList(P) {
  const d = P.fixed;
  const pend = P.pending.slice().sort(longest);
  const top = pend[0];
  let lead = "As of " + esc(fd(d.as_of)) + ", this unofficial tracker lists " + plural(P.rows.length, "federal declaration request") +
    ". " + (pend.length === 0 ? "None is waiting for a decision."
      : plural(pend.length, "request is", "requests are") + " waiting for a decision.");
  if (top && top._wait != null) {
    lead += " The longest wait is " + esc(top.r.requester) + "'s " + kindWords(top.r) + ", filed " + esc(fd(top.r.requested)) +
      ", at " + plural(top._wait, "day") + ".";
  }
  const items = pend.map(x => {
    const r = x.r;
    const when = isIso(r.requested) ? "filed " + esc(fd(r.requested)) : "filing date not public";
    const wait = x._wait != null ? ", waiting " + plural(x._wait, "day") : "";
    const inc = r.incident ? ". " + esc(r.incident) : "";
    return "<li>" + requesterHtml(r) + ", " + kindWords(r) + ", " + when + wait + inc + "</li>";
  }).join("");
  return '<div class="static-list"><p>' + lead + "</p>" + (items ? '<ul class="static-pending">' + items + "</ul>" : "") +
    '<p>Decided requests, sources and the full list load with the page. The same list is in ' +
    '<a href="/archive/ops-briefings/declaration-tracker-current.json">declaration-tracker-current.json</a>.</p></div>';
}

function stats(P) {
  const d = P.fixed;
  const pend = P.pending.slice().sort(longest);
  const top = pend[0];
  const out = {};
  out["st-open"] = String(pend.length);
  out["st-open-cap"] = pend.length ? "Awaiting a decision" : "None waiting as of " + fd(d.as_of);
  if (top && top._wait != null) {
    out["st-longest"] = top._wait + "<small>" + (top._wait === 1 ? "day" : "days") + "</small>";
    out["st-longest-cap"] = esc(top.r.requester + (top.r.appeal ? " appeal" : "") + (top.r.type === "EM" ? " emergency" : ""));
  } else {
    out["st-longest"] = pend.length ? "Not known" : "None";
    out["st-longest-cap"] = pend.length ? "Filing dates not public" : "No request is waiting";
  }
  const spans = P.decided.filter(x => (x.r.status === "declared" || x.r.status === "turned_down") && typeof x.r.days === "number").map(x => x.r.days);
  const med = median(spans);
  if (med == null) { out["st-median"] = "Not yet"; out["st-median-cap"] = "No known durations"; }
  else { out["st-median"] = med + "<small>" + (med === 1 ? "day" : "days") + "</small>"; out["st-median-cap"] = plural(spans.length, "known duration"); }
  out["st-tracked"] = String(P.rows.length);
  const first = P.rows.reduce((m, x) => isIso(x.requested) && (!m || x.requested < m) ? x.requested : m, "");
  out["st-tracked-cap"] = first ? "Since " + fd(first) : "Request dates not public";
  out["asof"] = "As of " + fd(d.as_of);
  out["n-pending"] = String(P.pending.length);
  out["n-decided"] = String(P.decided.length);
  return out;
}

/* Replace the inside of the element with this id. Each target is a leaf element
   with no nested tag of the same name, so a non-greedy match to its closing tag is safe. */
function setInner(html, id, inner) {
  const re = new RegExp('(<(p|span|b)\\b[^>]*\\bid="' + id + '"[^>]*>)([\\s\\S]*?)(</\\2>)');
  if (!re.test(html)) throw new Error("declaration-tracker.html has no element with id " + id);
  return html.replace(re, (m, open, tag, old, close) => open + inner + close);
}

function setList(html, inner) {
  const marked = /<!-- static-list -->[\s\S]*?<!-- \/static-list -->/;
  const block = "<!-- static-list -->" + inner + "<!-- /static-list -->";
  if (marked.test(html)) return html.replace(marked, block);
  const loading = '<div id="list"><p class="loading" role="status">Loading the tracker&hellip;</p></div>';
  if (!html.includes(loading)) throw new Error("declaration-tracker.html: could not find the request list to fill");
  return html.replace(loading, '<div id="list">' + block + "</div>");
}

function main() {
  const T = loadRules();
  const data = JSON.parse(fs.readFileSync(LEDGER, "utf8"));
  const P = prepare(data, T);

  const current = Object.assign({}, P.fixed, {
    about_this_file: "The Declaration Tracker's request list as the page shows it: the daily ledger " +
      "(declaration-tracker.json) with the hand corrections in tracker-requests.js applied. " +
      "waiting is true for requests counted as pending; wait_days counts calendar days through as_of " +
      "for those, and filing to decision for decided ones.",
    counts: { tracked: P.rows.length, waiting: P.pending.length, decided: P.decided.length },
    requests: P.rows.map(x => Object.assign({}, x.r, { waiting: x._waiting, wait_days: x._wait }))
  });
  fs.writeFileSync(CURRENT + ".tmp", JSON.stringify(current, null, 1) + "\n");
  fs.renameSync(CURRENT + ".tmp", CURRENT);

  let html = fs.readFileSync(PAGE, "utf8");
  const s = stats(P);
  Object.keys(s).forEach(id => { html = setInner(html, id, s[id]); });
  html = setList(html, staticList(P));
  fs.writeFileSync(PAGE + ".tmp", html);
  fs.renameSync(PAGE + ".tmp", PAGE);

  console.log("Tracker static figures: " + P.rows.length + " tracked, " + P.pending.length + " waiting, as of " + P.fixed.as_of +
    "; wrote " + path.relative(ROOT, CURRENT));
}

try { main(); } catch (err) { console.error(err.message || String(err)); process.exit(1); }
