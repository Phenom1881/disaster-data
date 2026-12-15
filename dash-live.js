/* ----------------------------------------------------------------------------
   dash-live.js  -  the live parts of the Disaster Data dashboards.

   The region (state) and county pages are static files built each week. This
   file fills in what changes by the hour, when the page opens:
     - National Weather Service alerts (api.weather.gov), matched to counties
       on the county code NWS lists in each alert;
     - NOAA river gauges, observed and forecast flood categories
       (mapservices.weather.noaa.gov, riv_gauges), and, for a gauge someone
       opens, its hydrograph, impact statements and highest crest from the
       National Water Prediction Service (api.water.noaa.gov);
     - FEMA open shelters (gis.fema.gov, ESF#6 Shelter System), with each
       shelter's address, population and operator when opened;
     - the U.S. Drought Monitor's current map (ArcGIS Online, USDM_current);
     - Storm Prediction Center and Weather Prediction Center outlooks for the
       next 3 days (mapservices.weather.noaa.gov);
     - federal declaration requests still waiting in the state (the
       Declaration Tracker's own file, with the rules in /tracker-requests.js);
     - the live map, the "Nearby" list and the local weather office link.

   Rules this file keeps, so the dashboards stay trustworthy and Section 508
   compliant (the same rules the older live band followed):
     - It checks when the page opens and when someone presses "Check again".
       Nothing updates by itself, so there is no moving content to pause.
     - A source that can't be reached is reported as such. A failed check
       never reads as "none" or "all clear".
     - Every live value says where it came from and when it was checked.
     - Levels are spelled out in words, never shown by color alone, and the
       map has a list version with the same facts.
     - Only the one-line summary is announced to screen readers.
---------------------------------------------------------------------------- */
(function () {
  "use strict";

  var NWS_ALERTS = "https://api.weather.gov/alerts/active?area=";
  var NWS_POINTS = "https://api.weather.gov/points/";
  var TRACKER_URL = "/archive/ops-briefings/declaration-tracker.json";
  var ATLAS_URL = "https://unpkg.com/us-atlas@3/counties-10m.json";
  var GAUGES = "https://mapservices.weather.noaa.gov/eventdriven/rest/services/water/riv_gauges/MapServer/";
  var SPC = "https://mapservices.weather.noaa.gov/vector/rest/services/outlooks/SPC_wx_outlks/MapServer/";
  var ERO = "https://mapservices.weather.noaa.gov/vector/rest/services/hazards/wpc_precip_hazards/MapServer/";
  var SHELTERS = "https://gis.fema.gov/arcgis/rest/services/NSS/OpenShelters/FeatureServer/0/query";
  var DROUGHT = "https://services5.arcgis.com/0OTVzJS4K09zlixn/arcgis/rest/services/USDM_current/FeatureServer/0/query";
  var BASEMAP = "https://{s}.basemaps.cartocdn.com/light_nolabels/{z}/{x}/{y}{r}.png?key=cb1_2n1q_1_ad4306e45519c0e62979dcd7";
  var WEATHER_GOV = "https://www.weather.gov/";
  var WATER_GOV = "https://water.noaa.gov/";
  var TIMEOUT_MS = 15000;

  var SPC_LAYERS = [1, 9, 17];      /* Day 1, 2, 3 categorical outlooks */
  var ERO_LAYERS = [0, 1, 2];       /* Day 1, 2, 3 excessive rainfall */
  var SPC_WORDS = { 2: ["General thunderstorms", 0], 3: ["Marginal", 1], 4: ["Slight", 2], 5: ["Enhanced", 3], 6: ["Moderate", 4], 8: ["High", 5] };
  var ERO_WORDS = { 1: ["Marginal", 1], 2: ["Slight", 2], 3: ["Moderate", 3], 4: ["High", 4] };
  var DROUGHT_WORDS = ["Abnormally dry", "Moderate drought", "Severe drought", "Extreme drought", "Exceptional drought"];
  var GAUGE_WORDS = {
    major: "Major flood", moderate: "Moderate flood", minor: "Minor flood", action: "Action stage",
    no_flooding: "No flooding", not_defined: "No flood category set", low_threshold: "Low water",
    obs_not_current: "Data not current", out_of_service: "Out of service", fcst_not_current: "Forecast not current"
  };
  var GAUGE_RANK = { major: 4, moderate: 3, minor: 2, action: 1 };

  var MONTHS = ["January", "February", "March", "April", "May", "June", "July",
    "August", "September", "October", "November", "December"];

  var INCIDENT_WORDS = {
    "Severe Storm": "severe storms", "Severe Storms": "severe storms", "Flood": "floods",
    "Hurricane": "hurricanes", "Tropical Storm": "tropical storms", "Tropical Depression": "tropical depressions",
    "Typhoon": "typhoons", "Coastal Storm": "coastal storms", "Winter Storm": "winter storms",
    "Snowstorm": "snowstorms", "Snow": "snowstorms", "Severe Ice Storm": "ice storms", "Freezing": "freezes",
    "Tornado": "tornadoes", "Straight-Line Winds": "straight-line winds", "Fire": "wildfires",
    "Wildfire": "wildfires", "Drought": "droughts", "Earthquake": "earthquakes", "Mud/Landslide": "landslides",
    "Dam/Levee Break": "dam or levee failures", "Tsunami": "tsunamis", "Volcanic Eruption": "volcanic eruptions",
    "Biological": "COVID-19", "Other": "other incidents"
  };

  var LEVELS = [
    { key: "warning", label: "Warning", many: "warnings", test: /warning|emergency|evacuation|shelter in place|civil danger/i },
    { key: "watch", label: "Watch", many: "watches", test: /watch/i },
    { key: "advisory", label: "Advisory", many: "advisories", test: /advisory|alert/i },
    { key: "statement", label: "Statement", many: "statements", test: /./ }
  ];

  /* ---------------------------------------------------------------- helpers */
  function parseJSON(text, fallback) { try { return JSON.parse(text); } catch (err) { return fallback; } }

  function request(url, opts) {
    var ctrl = typeof AbortController === "function" ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) { ctrl.abort(); } }, TIMEOUT_MS);
    opts = opts || {};
    if (ctrl) { opts.signal = ctrl.signal; }
    return fetch(url, opts).then(function (res) {
      clearTimeout(timer);
      if (!res.ok) { throw new Error("HTTP " + res.status); }
      return res.json();
    }, function (err) { clearTimeout(timer); throw err; });
  }

  function getJSON(url) {
    return request(url, { headers: { "Accept": "application/geo+json, application/json" } });
  }

  /* An ArcGIS REST query. Big geometries go by POST (a plain form post, so
     no preflight); an answer carrying an "error" object is a failed check. */
  function ags(url, params, post) {
    var body = new URLSearchParams();
    Object.keys(params).forEach(function (k) { body.append(k, params[k]); });
    if (!body.has("f")) { body.append("f", "json"); }
    var p = post ? request(url, { method: "POST", body: body }) : request(url + "?" + body.toString());
    return p.then(function (data) {
      if (!data || data.error || !Array.isArray(data.features)) { throw new Error("Unexpected ArcGIS answer"); }
      return data.features;
    });
  }

  function localDate(iso) {
    var p = (iso || "").split("-");
    if (p.length < 3) { return null; }
    return new Date(+p[0], +p[1] - 1, +p[2]);
  }
  function fmtDay(iso) {
    var d = localDate(iso);
    return d ? d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "";
  }
  function fmtClock(d) { return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZoneName: "short" }); }
  function fmtWhen(iso) {
    var d = new Date(iso);
    if (isNaN(d)) { return ""; }
    return d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" });
  }
  function plural(n, one, many) { return n.toLocaleString("en-US") + " " + (n === 1 ? one : many); }
  function ago(iso) {
    var d = localDate(iso);
    if (!d) { return ""; }
    var now = new Date();
    var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    var days = Math.round((today - d) / 86400000);
    if (days < 0) { return fmtDay(iso); }
    if (days === 0) { return "Today"; }
    if (days < 60) { return plural(days, "day ago", "days ago"); }
    var months = (today.getFullYear() - d.getFullYear()) * 12 + (today.getMonth() - d.getMonth());
    if (today.getDate() < d.getDate()) { months--; }
    if (months < 24) { return plural(months, "month ago", "months ago"); }
    return plural(Math.floor(months / 12), "year ago", "years ago");
  }
  function levelOf(eventName) {
    for (var i = 0; i < LEVELS.length; i++) {
      if (LEVELS[i].test.test(eventName || "")) { return { rank: i, key: LEVELS[i].key, label: LEVELS[i].label }; }
    }
    return { rank: LEVELS.length - 1, key: "statement", label: "Statement" };
  }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) { n.className = cls; }
    if (text != null) { n.appendChild(document.createTextNode(text)); }
    return n;
  }
  function link(href, text) { var a = el("a", null, text); a.href = href; return a; }
  function clear(node) { while (node && node.firstChild) { node.removeChild(node.firstChild); } }
  function fill(node, parts) {
    if (!node) { return; }
    clear(node);
    (parts || []).forEach(function (p) {
      if (p == null) { return; }
      node.appendChild(typeof p === "string" ? document.createTextNode(p) : p);
    });
  }
  function paragraphs(text) {
    return String(text || "").replace(/\r\n?/g, "\n").split(/\n\s*\n/).map(function (p) {
      return p.replace(/\s*\n\s*/g, " ").trim();
    }).filter(Boolean);
  }
  function listMore(names, max) {
    if (names.length <= max) { return listText(names); }
    return names.slice(0, max).join(", ") + " and " + (names.length - max) + " more";
  }
  function listText(names) {
    if (names.length <= 1) { return names.join(""); }
    if (names.length === 2) { return names[0] + " and " + names[1]; }
    return names.slice(0, -1).join(", ") + " and " + names[names.length - 1];
  }
  function pad5(id) { return String(id).padStart ? String(id).padStart(5, "0") : ("00000" + id).slice(-5); }

  /* ---------------------------------------------------------------- gauge and shelter details
     What a river gauge or shelter opens into, on the map (a popup) and in
     the list version of the map (an entry that expands). A gauge shows the
     reading NOAA's map service already sent (stage, flow, flood stages,
     forecast high) at once. The hydrograph, impact statements and highest
     crest come from the National Water Prediction Service, fetched only
     when someone opens that gauge. */
  var NWPS = "https://api.water.noaa.gov/nwps/v1/gauges/";
  var NWPS_CACHE = {};
  var SVGNS = "http://www.w3.org/2000/svg";
  var HOUR = 3600000;
  var STAGE_KEYS = [["action", "Action", "action"], ["flood", "Minor", "minor"], ["moderate", "Moderate", "moderate"], ["major", "Major", "major"]];
  var SHELTER_TYPES = { GENPOPSHEL: "General population shelter" };

  /* A number from NOAA or FEMA, or null when it is blank or a stand-in for
     "missing" (-999, -9999). */
  function val(v) {
    if (v == null || v === "") { return null; }
    var n = +v;
    return isFinite(n) && n > -900 ? n : null;
  }
  function ft(n, unit) {
    return (Math.round(n * 100) / 100).toLocaleString("en-US", { maximumFractionDigits: 2 }) + " " + (unit || "ft");
  }
  /* NOAA's map service gives times as "2026-12-14 23:45:00", in UTC. */
  function utcStamp(s) {
    var m = /^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d)(:\d\d)?/.exec(String(s || ""));
    return m ? m[1] + "T" + m[2] + (m[3] || ":00") + "Z" : null;
  }
  function dayWhen(t) {
    var d = new Date(t);
    return isNaN(d) ? "" : d.toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" });
  }
  function shortDay(t) {
    var d = new Date(t);
    return isNaN(d) ? "" : d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
  }
  function gaugeName(a) {
    var loc = String(a.location || a.gaugelid || "").trim();
    var w = String(a.waterbody || "").trim();
    return w && loc.toLowerCase().indexOf(w.toLowerCase()) < 0 ? w + " at " + loc : loc;
  }
  function pillEl(status) {
    var rank = GAUGE_RANK[status];
    var cls = rank >= 2 ? " d-st-flood" : rank === 1 ? " d-st-action" : (status === "no_flooding" ? "" : " d-st-other");
    return el("span", "d-status-pill" + cls, GAUGE_WORDS[status] || "Unknown");
  }
  function gaugeRank(a) { return Math.max(GAUGE_RANK[a._fc] || 0, GAUGE_RANK[a.status] || 0); }
  function sortGauges(list) {
    return list.slice().sort(function (a, b) { return gaugeRank(b) - gaugeRank(a) || gaugeName(a).localeCompare(gaugeName(b)); });
  }
  function flowText(a) {
    var v = val(a.secvalue), u = String(a.secunit || "").toLowerCase();
    if (v === null || v < 0) { return ""; }
    if (u === "kcfs") { return Math.round(v * 1000).toLocaleString("en-US") + " cfs"; }
    return u === "cfs" ? Math.round(v).toLocaleString("en-US") + " cfs" : "";
  }
  /* Action, minor, moderate and major flood stages that are set for this
     gauge, from the map service, else from the gauge's own record. */
  function stagesOf(a, meta) {
    var cats = (meta && meta.flood && meta.flood.categories) || {};
    var out = [];
    STAGE_KEYS.forEach(function (k) {
      var s = val(a[k[0]]);
      if (s === null && cats[k[2]]) { s = val(cats[k[2]].stage); }
      if (s !== null) { out.push({ key: k[2], label: k[1], stage: s }); }
    });
    return out;
  }
  function defRow(dl, term, parts) {
    var w = el("div");
    w.appendChild(el("dt", null, term));
    var dd = el("dd");
    fill(dd, [].concat(parts));
    w.appendChild(dd);
    dl.appendChild(w);
  }

  /* The gauge's record and its last 30 days of readings and forecast, once
     per gauge per check. A gauge the service doesn't know (404) still
     resolves, with nothing in it. */
  function nwpsFor(lid) {
    var k = String(lid || "").toLowerCase();
    if (!k) { return Promise.reject(new Error("No gauge id")); }
    if (!NWPS_CACHE[k]) {
      var quiet = function () { return null; };
      NWPS_CACHE[k] = Promise.all([request(NWPS + k).then(null, quiet), request(NWPS + k + "/stageflow").then(null, quiet)])
        .then(function (r) { return { meta: r[0], flow: r[1] }; });
    }
    return NWPS_CACHE[k];
  }
  function seriesOf(part) {
    return ((part && part.data) || []).map(function (p) { return { t: Date.parse(p.validTime), v: val(p.primary) }; })
      .filter(function (p) { return isFinite(p.t) && p.v !== null; })
      .sort(function (x, y) { return x.t - y.t; });
  }

  function gaugeCard(a, opts) {
    opts = opts || {};
    var unit = a.units || "ft";
    var card = el("div", "d-gcard");
    if (opts.title !== false) { card.appendChild(el("p", "d-gt", gaugeName(a))); }
    var pills = el("p", "d-gpills");
    pills.appendChild(pillEl(a.status));
    if (GAUGE_RANK[a._fc] && GAUGE_RANK[a._fc] > (GAUGE_RANK[a.status] || 0)) {
      var fp = pillEl(a._fc);
      fp.insertBefore(document.createTextNode("Forecast: "), fp.firstChild);
      pills.appendChild(fp);
    }
    card.appendChild(pills);
    var dl = el("dl", "d-gdl");
    var obs = val(a.observed), when = utcStamp(a.obstime), stages = stagesOf(a);
    if (obs !== null) {
      var minor = stages.filter(function (s) { return s.key === "minor"; })[0];
      var rel = !minor ? "" : obs >= minor.stage ? ft(obs - minor.stage, unit) + " above flood stage"
        : ft(minor.stage - obs, unit) + " below flood stage";
      defRow(dl, "Now", ft(obs, unit) + (when ? ", " + fmtWhen(when) : "") + (rel ? ". " + rel + "." : ""));
    } else {
      defRow(dl, "Now", "No current reading.");
    }
    var flow = flowText(a);
    if (flow) { defRow(dl, "Flow", flow); }
    if (a._fcVal != null) { defRow(dl, "Forecast high", ft(a._fcVal, unit) + (a._fcTime ? ", " + dayWhen(a._fcTime) : "")); }
    if (stages.length) { defRow(dl, "Flood stages", stages.map(function (s) { return s.label + " " + ft(s.stage, unit); }).join(", ")); }
    card.appendChild(dl);
    var more = el("div", "d-gmore");
    more.appendChild(el("p", "d-meta", "Loading the hydrograph from NOAA."));
    card.appendChild(more);
    var foot = el("p", "d-meta", "Source: NOAA National Water Prediction Service. ");
    if (a.url) { foot.appendChild(link(a.url, "Full hydrograph at water.noaa.gov")); }
    card.appendChild(foot);
    nwpsFor(a.gaugelid).then(function (d) {
      try { gaugeMore(more, a, d, unit); } catch (err) { fill(more, [el("p", "d-meta", "Couldn't draw the hydrograph.")]); }
    }, function () {
      fill(more, [el("p", "d-meta", "Couldn't reach NOAA's forecast service just now.")]);
    });
    return card;
  }

  function gaugeMore(host, a, d, unit) {
    clear(host);
    var meta = d && d.meta, flow = d && d.flow;
    if (flow && flow.observed && flow.observed.primaryUnits) { unit = flow.observed.primaryUnits; }
    var now = Date.now();
    var obs = seriesOf(flow && flow.observed).filter(function (p) { return p.t >= now - 72 * HOUR && p.t <= now + HOUR; });
    var fc = seriesOf(flow && flow.forecast).filter(function (p) { return p.t >= now - 6 * HOUR; });
    /* A few gauges report flow, not stage; flood stages and impact
       statements are stage heights, so they are left off those. */
    var stageUnits = /^(ft|feet|m|meters?)$/i.test(unit);
    var stages = stageUnits ? stagesOf(a, meta) : [];
    if (obs.length || fc.length) {
      var fig = el("figure", "d-hydro");
      fig.appendChild(hydroSvg(obs, fc, stages, unit, now, "Hydrograph for " + gaugeName(a) + ". " + hydroSummary(obs, fc, stages, unit)));
      fig.appendChild(hydroKey(fc.length > 0));
      /* The forecast high is already listed above when the map service sent it. */
      fig.appendChild(el("figcaption", "d-meta", hydroSummary(obs, fc, stages, unit, a._fcVal != null)));
      host.appendChild(fig);
    } else {
      host.appendChild(el("p", "d-meta", meta || flow ? "No readings from the last 3 days."
        : "NOAA's forecast service has no hydrograph for this gauge."));
    }
    if (stageUnits) {
      gaugeImpacts(host, meta, obs.length ? obs[obs.length - 1].v : val(a.observed),
        fc.length ? Math.max.apply(null, fc.map(function (p) { return p.v; })) : a._fcVal, unit);
    }
    /* Crest dates come as midnight UTC, so they are shown in UTC to keep the day. */
    var hist = ((meta && meta.flood && meta.flood.crests && meta.flood.crests.historic) || []).map(function (c) {
      return { s: val(c.stage), t: Date.parse(c.occurredTime), old: !!c.olddatum, pre: c.preliminary === "P" };
    }).filter(function (c) { return c.s !== null && isFinite(c.t); });
    var current = hist.filter(function (c) { return !c.old; });
    if (current.length) { hist = current; }
    if (hist.length) {
      var top = hist.reduce(function (m, c) { return c.s > m.s ? c : m; }, hist[0]);
      host.appendChild(el("p", "d-meta", "Highest historic crest: " + ft(top.s, unit) + ", " +
        new Date(top.t).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) + (top.pre ? " (preliminary)." : ".")));
    }
  }

  function hydroSummary(obs, fc, stages, unit, skipForecast) {
    var parts = [];
    if (obs.length) {
      var last = obs[obs.length - 1], want = last.t - 24 * HOUR, prior = null;
      obs.forEach(function (p) { if (!prior || Math.abs(p.t - want) < Math.abs(prior.t - want)) { prior = p; } });
      var trend = "";
      if (prior && Math.abs(prior.t - want) < 3 * HOUR) {
        var dv = last.v - prior.v;
        trend = Math.abs(dv) < 0.1 ? ", steady over the last 24 hours" : (dv > 0 ? ", up " : ", down ") + ft(Math.round(Math.abs(dv) * 10) / 10, unit) + " in the last 24 hours";
      }
      parts.push("Latest reading " + ft(last.v, unit) + trend + ".");
    }
    if (fc.length) {
      var hi = fc.reduce(function (m, p) { return p.v > m.v ? p : m; }, fc[0]);
      if (!skipForecast) { parts.push("NOAA forecasts a high of " + ft(Math.round(hi.v * 10) / 10, unit) + ", " + dayWhen(hi.t) + "."); }
    } else {
      parts.push("NOAA has no current forecast for this gauge.");
    }
    var minor = stages.filter(function (s) { return s.key === "minor"; })[0];
    if (minor) { parts.push("Flood stage is " + ft(minor.stage, unit) + "."); }
    return parts.join(" ");
  }

  function svgEl(tag, attrs, text) {
    var n = document.createElementNS(SVGNS, tag);
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    if (text != null) { n.appendChild(document.createTextNode(text)); }
    return n;
  }
  function niceStep(span) {
    var raw = span / 3, mag = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), r = raw / mag;
    return (r <= 1 ? 1 : r <= 2 ? 2 : r <= 5 ? 5 : 10) * mag;
  }

  /* The last 3 days of readings as a solid line and NOAA's forecast as a
     dashed one, with any flood stage close enough to matter. The words
     under it carry the same facts for anyone who can't see the lines. */
  function hydroSvg(obs, fc, stages, unit, now, label) {
    var W = 320, H = 150, L = 42, R = 10, T = 14, B = 24;
    var all = obs.concat(fc);
    var t0 = all[0].t, t1 = all[0].t;
    all.forEach(function (p) { t0 = Math.min(t0, p.t); t1 = Math.max(t1, p.t); });
    if (t1 - t0 < 6 * HOUR) { t1 = t0 + 6 * HOUR; }
    var vals = all.map(function (p) { return p.v; });
    var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
    var reach = hi + Math.max(hi - lo, 2);
    var shown = stages.filter(function (s) { return s.stage <= reach && s.stage >= lo - Math.max(hi - lo, 2); });
    shown.forEach(function (s) { lo = Math.min(lo, s.stage); hi = Math.max(hi, s.stage); });
    var pad = Math.max((hi - lo) * 0.12, 0.3);
    lo -= pad; hi += pad;
    var step = niceStep(hi - lo), ticks = [];
    for (var g = Math.ceil(lo / step) * step; g <= hi; g += step) { ticks.push(g); }
    /* Room on the left for the longest stage label ("1,234.5 ft"). */
    L = Math.max(L, 10 + 7 * Math.max.apply(null, ticks.map(function (v) { return ft(v, unit).length; })));
    var X = function (t) { return L + (t - t0) / (t1 - t0) * (W - L - R); };
    var Y = function (v) { return T + (hi - v) / (hi - lo) * (H - T - B); };
    var svg = svgEl("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": label, focusable: "false", "class": "d-hsvg" });
    ticks.forEach(function (g) {
      svg.appendChild(svgEl("line", { x1: L, x2: W - R, y1: Y(g), y2: Y(g), stroke: "#e6ddcb", "stroke-width": 1 }));
      svg.appendChild(svgEl("text", { x: L - 5, y: Y(g) + 4, "text-anchor": "end", "font-size": 12, fill: "#5f574b" }, ft(g, unit)));
    });
    var day = new Date(t0); day.setHours(24, 0, 0, 0);
    var days = [];
    for (; day.getTime() <= t1; day.setDate(day.getDate() + 1)) { days.push(day.getTime()); }
    days.forEach(function (t, i) {
      svg.appendChild(svgEl("line", { x1: X(t), x2: X(t), y1: T, y2: H - B, stroke: "#efe7d6", "stroke-width": 1 }));
      if (days.length <= 7 || i % 2 === 0) {
        svg.appendChild(svgEl("text", { x: X(t), y: H - 7, "text-anchor": "middle", "font-size": 12, fill: "#5f574b" },
          new Date(t).toLocaleDateString("en-US", { weekday: "short" })));
      }
    });
    shown.forEach(function (s) {
      var c = s.key === "action" ? "#7a5410" : "#9a4119";
      svg.appendChild(svgEl("line", { x1: L, x2: W - R, y1: Y(s.stage), y2: Y(s.stage), stroke: c, "stroke-width": 1.5, "stroke-dasharray": "2 3" }));
      svg.appendChild(svgEl("text", { x: W - R - 2, y: Y(s.stage) - 4, "text-anchor": "end", "font-size": 12, "font-weight": 600, fill: c,
        stroke: "#ffffff", "stroke-width": 3, "paint-order": "stroke", "stroke-linejoin": "round" },
        (s.key === "minor" ? "Flood" : s.label) + " " + ft(s.stage, unit)));
    });
    if (now >= t0 && now <= t1) {
      svg.appendChild(svgEl("line", { x1: X(now), x2: X(now), y1: T - 2, y2: H - B, stroke: "#5f574b", "stroke-width": 1, "stroke-dasharray": "3 3" }));
      svg.appendChild(svgEl("text", { x: X(now) + 3, y: T + 8, "font-size": 12, fill: "#5f574b", stroke: "#ffffff", "stroke-width": 3, "paint-order": "stroke" }, "Now"));
    }
    var line = function (pts, color, dash) {
      if (!pts.length) { return; }
      var every = Math.max(1, Math.ceil(pts.length / 160));
      var d = pts.filter(function (p, i) { return i % every === 0 || i === pts.length - 1; })
        .map(function (p) { return X(p.t).toFixed(1) + "," + Y(p.v).toFixed(1); }).join(" ");
      var attrs = { points: d, fill: "none", stroke: color, "stroke-width": 2.5, "stroke-linejoin": "round", "stroke-linecap": "round" };
      if (dash) { attrs["stroke-dasharray"] = dash; }
      svg.appendChild(svgEl("polyline", attrs));
      if (pts.length === 1) { svg.appendChild(svgEl("circle", { cx: X(pts[0].t), cy: Y(pts[0].v), r: 3, fill: color })); }
    };
    line(obs, "#004c53");
    line(fc, "#c85c2e", "6 4");
    return svg;
  }
  function hydroKey(withForecast) {
    var ul = el("ul", "d-hkey");
    var item = function (text, color, dash) {
      var li = el("li");
      var s = svgEl("svg", { width: 22, height: 8, viewBox: "0 0 22 8", "aria-hidden": "true", focusable: "false" });
      var ln = { x1: 1, x2: 21, y1: 4, y2: 4, stroke: color, "stroke-width": 2.5 };
      if (dash) { ln["stroke-dasharray"] = dash; }
      s.appendChild(svgEl("line", ln));
      li.appendChild(s);
      li.appendChild(document.createTextNode(text));
      ul.appendChild(li);
    };
    item("Observed", "#004c53");
    if (withForecast) { item("Forecast", "#c85c2e", "6 4"); }
    item("Flood stages", "#9a4119", "2 3");
    return ul;
  }

  /* NOAA's impact statements nearest the river's level: what the level
     now means, what the forecast high would bring, and the next level up. */
  function gaugeImpacts(host, meta, now, peak, unit) {
    var list = ((meta && meta.flood && meta.flood.impacts) || []).map(function (i) {
      return { s: val(i.stage), text: String(i.statement || "").replace(/\s+/g, " ").trim() };
    }).filter(function (i) { return i.s !== null && i.text; }).sort(function (x, y) { return x.s - y.s; });
    if (!list.length) { return; }
    var picks = [];
    var below = function (v) { return list.filter(function (i) { return i.s <= v; }).pop(); };
    var atNow = now != null ? below(now) : null;
    if (atNow) { picks.push(["Reached now, " + ft(atNow.s, unit), atNow]); }
    if (peak != null && (now == null || peak > now)) {
      var atPeak = below(peak);
      if (atPeak && atPeak !== atNow) { picks.push(["Forecast to reach " + ft(atPeak.s, unit), atPeak]); }
    }
    var top = Math.max(now != null ? now : -Infinity, peak != null ? peak : -Infinity);
    var next = list.filter(function (i) { return i.s > top; })[0];
    if (next) { picks.push(["Next level up, " + ft(next.s, unit), next]); }
    if (!picks.length) { return; }
    var box = el("div", "d-imps");
    box.appendChild(el("p", "d-imph", "What these levels mean"));
    var ul = el("ul");
    picks.forEach(function (p) {
      var li = el("li");
      li.appendChild(el("strong", null, p[0] + ": "));
      var t = p[1].text;
      li.appendChild(document.createTextNode(t.length > 260 ? t.slice(0, 257).replace(/\s+\S*$/, "") + "\u2026" : t));
      ul.appendChild(li);
    });
    box.appendChild(ul);
    host.appendChild(box);
  }

  /* The short version shown in a map popup: enough to read at the marker,
     with a button to the full details under the map. */
  function gaugePop(a, more) {
    var box = el("div", "d-gcard d-gpop");
    box.appendChild(el("p", "d-gt", gaugeName(a)));
    var pills = el("p", "d-gpills");
    pills.appendChild(pillEl(a.status));
    if (GAUGE_RANK[a._fc] && GAUGE_RANK[a._fc] > (GAUGE_RANK[a.status] || 0)) {
      var fp = pillEl(a._fc);
      fp.insertBefore(document.createTextNode("Forecast: "), fp.firstChild);
      pills.appendChild(fp);
    }
    box.appendChild(pills);
    var unit = a.units || "ft", obs = val(a.observed);
    var minor = stagesOf(a).filter(function (st) { return st.key === "minor"; })[0];
    if (obs !== null) {
      box.appendChild(el("p", null, "Now " + ft(obs, unit) + (!minor ? "" : obs >= minor.stage ? ", " + ft(obs - minor.stage, unit) + " above flood stage"
        : ", " + ft(minor.stage - obs, unit) + " below flood stage") + "."));
    }
    if (a._fcVal != null) { box.appendChild(el("p", null, "Forecast high " + ft(a._fcVal, unit) + (a._fcTime ? ", " + dayWhen(a._fcTime) : "") + ".")); }
    box.appendChild(popButton("Hydrograph and details", more));
    return box;
  }
  function shelterPop(a, more) {
    var box = el("div", "d-gcard d-gpop");
    box.appendChild(el("p", "d-gt", String(a.shelter_name || "Open shelter").trim()));
    var where = [String(a.address || "").trim(), String(a.city || "").trim()].filter(Boolean).join(", ");
    if (where) { box.appendChild(el("p", null, where)); }
    var pop = val(a.total_population);
    if (pop !== null) { box.appendChild(el("p", null, plural(pop, "person", "people") + " staying.")); }
    box.appendChild(popButton("Shelter details", more));
    return box;
  }
  function popButton(text, onClick) {
    var b = el("button", "d-btn2 d-popmore", text + " below the map");
    b.type = "button";
    b.addEventListener("click", onClick);
    return b;
  }

  function yesNo(v) {
    var s = String(v == null ? "" : v).trim();
    return /^(y|yes|true|1)$/i.test(s) ? "Yes" : /^(n|no|false|0)$/i.test(s) ? "No" : "";
  }
  function shelterCard(a, opts) {
    opts = opts || {};
    var card = el("div", "d-gcard");
    if (opts.title !== false) { card.appendChild(el("p", "d-gt", String(a.shelter_name || "Open shelter").trim())); }
    var cityLine = [a.city, [a.state, a.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
    var addr = [String(a.address || "").trim(), cityLine].filter(Boolean).join(", ");
    if (addr) { card.appendChild(el("p", "d-gaddr", addr)); }
    var dl = el("dl", "d-gdl");
    var status = String(a.shelter_status || "Open").trim();
    defRow(dl, "Status", status.charAt(0).toUpperCase() + status.slice(1).toLowerCase());
    if (SHELTER_TYPES[a.subfacility_code]) { defRow(dl, "Type", SHELTER_TYPES[a.subfacility_code]); }
    var pop = val(a.total_population);
    if (pop !== null) { defRow(dl, "People staying", pop.toLocaleString("en-US")); }
    var cap = val(a.evacuation_capacity), post = val(a.post_impact_capacity);
    if (cap !== null || post !== null) {
      defRow(dl, "Capacity", [cap !== null ? cap.toLocaleString("en-US") + " during evacuation" : "",
        post !== null ? post.toLocaleString("en-US") + " after impact" : ""].filter(Boolean).join(", "));
    }
    if (a.hours_open && a.hours_close) { defRow(dl, "Hours", String(a.hours_open) + " to " + String(a.hours_close)); }
    if (a.org_name) { defRow(dl, "Run by", String(a.org_name)); }
    var ada = yesNo(a.ada_compliant), chair = yesNo(a.wheelchair_accessible);
    if (ada) { defRow(dl, "ADA compliant", ada); }
    if (chair) { defRow(dl, "Wheelchair accessible", chair); }
    card.appendChild(dl);
    card.appendChild(el("p", "d-meta", "Source: FEMA National Shelter System. Shelters open and close quickly, so check with local officials before you go."));
    return card;
  }

  /* ---------------------------------------------------------------- geometry */
  function ringContains(ring, x, y) {
    var inside = false;
    for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      var xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
      if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) { inside = !inside; }
    }
    return inside;
  }
  function polys(geom) {
    if (!geom) { return []; }
    if (geom.type === "Polygon") { return [geom.coordinates]; }
    if (geom.type === "MultiPolygon") { return geom.coordinates; }
    return [];
  }
  function contains(geom, x, y) {
    var ps = polys(geom);
    for (var i = 0; i < ps.length; i++) {
      if (ps[i].length && ringContains(ps[i][0], x, y)) {
        var hole = false;
        for (var h = 1; h < ps[i].length; h++) { if (ringContains(ps[i][h], x, y)) { hole = true; break; } }
        if (!hole) { return true; }
      }
    }
    return false;
  }
  function bbox(geoms) {
    var b = [180, 90, -180, -90];
    geoms.forEach(function (g) {
      polys(g).forEach(function (p) {
        p.forEach(function (ring) {
          ring.forEach(function (c) {
            if (c[0] < b[0]) { b[0] = c[0]; } if (c[1] < b[1]) { b[1] = c[1]; }
            if (c[0] > b[2]) { b[2] = c[0]; } if (c[1] > b[3]) { b[3] = c[1]; }
          });
        });
      });
    });
    return b;
  }
  function signedArea(ring) {
    var s = 0;
    for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) { s += (ring[j][0] * ring[i][1]) - (ring[i][0] * ring[j][1]); }
    return s / 2;
  }
  /* GeoJSON polygons as an Esri polygon: exterior rings clockwise, holes
     counter-clockwise, which is what ArcGIS reads. */
  function esriPolygon(geoms) {
    var rings = [];
    geoms.forEach(function (g) {
      polys(g).forEach(function (p) {
        p.forEach(function (ring, k) {
          var r = ring.map(function (c) { return [Math.round(c[0] * 1e5) / 1e5, Math.round(c[1] * 1e5) / 1e5]; });
          var cw = signedArea(r) < 0;
          if ((k === 0 && !cw) || (k > 0 && cw)) { r.reverse(); }
          rings.push(r);
        });
      });
    });
    return JSON.stringify({ rings: rings, spatialReference: { wkid: 4326 } });
  }
  function centerOf(geoms) {
    var b = bbox(geoms);
    var cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
    if (geoms.length === 1 && !contains(geoms[0], cx, cy)) {
      /* An odd shape: use the middle of its longest row inside the shape. */
      var best = null;
      for (var t = 1; t < 20; t++) {
        var y = b[1] + (b[3] - b[1]) * t / 20, run = 0, start = null;
        for (var s = 0; s <= 40; s++) {
          var x = b[0] + (b[2] - b[0]) * s / 40;
          if (contains(geoms[0], x, y)) { if (start === null) { start = x; } run = x - start; if (!best || run > best[2]) { best = [start + run / 2, y, run]; } }
          else { start = null; }
        }
      }
      if (best) { return [best[0], best[1]]; }
    }
    return [cx, cy];
  }

  /* ---------------------------------------------------------------- one dashboard */
  function init(sec) {
    var d = sec.dataset;
    var scope = d.scope === "state" ? "state" : "county";
    var stateAb = (d.state || "").toUpperCase();
    var stateFips = (d.stateFips || "").trim();
    var stateName = d.stateName || stateAb;
    var place = d.place || (scope === "state" ? stateName : "this place");
    var noun = d.noun || (scope === "state" ? "state" : "place");
    var fips = (d.fips || "").trim();
    var codes = [fips].concat((d.altFips || "").split(/\s+/)).filter(function (c) { return /^\d{5}$/.test(c); });
    var decl = parseJSON(d.decl || "[]", []) || [];
    var latest = parseJSON(d.latest || "null", null);

    var q = function (s) { return sec.querySelector(s); };
    var statusEl = q(".d-status"), flagEl = q(".d-flag"), timeEl = q(".d-time"), againBtn = q(".d-again"), pill = q(".d-pill");
    var alertList = q(".d-alerts"), seasonEl = q(".d-season-line"), mapEl = document.getElementById("d-map");
    var listBody = q(".d-maplist-body");
    var next = document.getElementById("next-3-days");
    var busy = false;

    var G = { all: [], target: [], names: {}, ready: false };   /* geometry */
    var M = { map: null, warn: null, gauge: null, shel: null, county: null };   /* map layers */
    var R = {};   /* latest results, for the summary line and the list */

    function rowEl(key) { return q('[data-row="' + key + '"]'); }
    function setRow(key, value, text, hot) {
      var r = rowEl(key);
      if (!r) { return; }
      var v = r.querySelector(".d-val");
      fill(v, [value]);
      v.className = "d-val" + (hot ? " d-hot" : "");
      fill(r.querySelector(".d-txt"), Array.isArray(text) ? text : [text || ""]);
    }

    /* ---------- static parts that only need today's date */
    function staticParts() {
      if (latest && latest[0]) {
        var words = { DR: "Major disaster", EM: "Emergency", FM: "Fire management" }[latest[2]] || "Declaration";
        setRow("last", ago(latest[0]) || fmtDay(latest[0]),
          [words + ", " + String(latest[1]).replace(/-[A-Z]{2}$/, "") + ", " + fmtDay(latest[0])]);
      }
      if (!seasonEl) { return; }
      var total = decl.length;
      var m = new Date().getMonth();
      var win = [(m + 11) % 12, m, (m + 1) % 12];
      var monthsText = MONTHS[win[0]] + ", " + MONTHS[win[1]] + " or " + MONTHS[win[2]];
      var hits = decl.filter(function (r) { return win.indexOf(parseInt(String(r[0]).slice(5, 7), 10) - 1) >= 0; });
      var who = scope === "state" ? "this state's" : "this " + noun + "'s";
      var text;
      if (!total) { seasonEl.hidden = true; return; }
      if (!hits.length) {
        text = "This time of year: none of " + who + " " + plural(total, "federal declaration", "federal declarations") +
          " since FY2000 came in " + monthsText + ".";
      } else {
        var count = {}, newest = {}, best = null;
        hits.forEach(function (r) {
          var t = r[3] || "Other";
          count[t] = (count[t] || 0) + 1;
          if (!newest[t] || r[0] > newest[t]) { newest[t] = r[0]; }
        });
        Object.keys(count).forEach(function (t) {
          if (!best || count[t] > count[best] || (count[t] === count[best] && newest[t] > newest[best])) { best = t; }
        });
        text = "This time of year: " + hits.length + " of " + who + " " + plural(total, "federal declaration", "federal declarations") +
          " since FY2000 came in " + monthsText + ", most often for " + (INCIDENT_WORDS[best] || best.toLowerCase()) + ".";
      }
      fill(seasonEl, [text]);
      seasonEl.hidden = false;
    }

    /* ---------- geometry and the map (built once) */
    function loadGeometry() {
      if (G.ready) { return Promise.resolve(G); }
      if (!window.topojson || !stateFips) { return Promise.reject(new Error("No map library or state code")); }
      return getJSON(ATLAS_URL).then(function (topo) {
        var feats = window.topojson.feature(topo, topo.objects.counties).features;
        var names = window.COUNTY_NAMES || {};
        var geoms = topo.objects.counties.geometries;
        var nb = window.topojson.neighbors ? window.topojson.neighbors(geoms) : null;
        var idx = {};
        feats.forEach(function (f, i) { f.properties = f.properties || {}; f.properties.fips = pad5(f.id); idx[f.properties.fips] = i; });
        G.all = feats.filter(function (f) { return f.properties.fips.slice(0, 2) === stateFips; });
        if (scope === "county") {
          var target = codes.length ? G.all.filter(function (f) { return codes.indexOf(f.properties.fips) >= 0; }) : [];
          if (!target.length && d.name) { target = matchByName(G.all, d.name, d.kind); }
          G.target = target;
          G.neighbors = [];
          if (nb && target.length) {
            var seen = {};
            target.forEach(function (t) {
              (nb[idx[t.properties.fips]] || []).forEach(function (k) {
                var f = feats[k];
                if (f && !seen[f.properties.fips] && target.indexOf(f) < 0) { seen[f.properties.fips] = 1; G.neighbors.push(f); }
              });
            });
          }
        } else {
          G.target = G.all.slice();
        }
        if (scope === "state" && window.topojson.merge) {
          /* The state's outline, merged from its counties: a small polygon
             for the outlook and drought queries, with no neighbor's land. */
          G.outline = window.topojson.merge(topo, geoms.filter(function (g) { return pad5(g.id).slice(0, 2) === stateFips; }));
        }
        G.names = names;
        G.ready = true;
        return G;
      });
    }

    var SX = ["county", "parish", "borough", "census area", "municipio", "municipality", "city and borough", "island", "district"];
    function norm(s) { return String(s || "").replace(/\s*\([^)]*\)/g, "").trim().toLowerCase(); }
    function base(v) {
      var s = norm(String(v).split(",")[0]);
      for (var i = 0; i < SX.length; i++) { if (s.slice(-(SX[i].length + 1)) === " " + SX[i]) { return s.slice(0, -(SX[i].length + 1)).trim(); } }
      return s;
    }
    function matchByName(feats, name, kind) {
      var names = window.COUNTY_NAMES || {};
      var want = base(name);
      var hits = feats.filter(function (f) { return base(names[f.properties.fips] || "") === want; });
      if (hits.length > 1) {
        hits = hits.filter(function (f) { return (kind === "city") === (+f.properties.fips.slice(2) >= 500); });
      }
      return hits;
    }
    function countyName(f) {
      var lb = (G.names && G.names[f.properties.fips]) || "";
      return lb.split(",")[0].trim() || ("County " + f.properties.fips);
    }
    /* A county shape's page, from the locality index: {url, name} with the
       site's own name for it ("Norton (city)", "Dickenson County"). An
       independent city and a county with the same base name (Roanoke) are
       told apart by the county code, as the generator does. */
    var IDX = null;
    function placeOf(f) {
      if (!IDX) {
        IDX = { county: {}, city: {} };
        (window.LOCALITY_INDEX || []).forEach(function (r) {
          if (r[1] !== stateAb) { return; }
          var kind = r[5] === "city" ? "city" : "county";
          IDX[kind][base(r[0])] = IDX[kind][base(r[0])] || { url: "/" + r[3], name: r[0] };
        });
      }
      var nm = countyName(f);
      var isCity = +f.properties.fips.slice(2) >= 500 && !/county/i.test(nm);
      var hit = (isCity ? IDX.city : IDX.county)[base(nm)] || IDX.county[base(nm)] || IDX.city[base(nm)];
      return hit || { url: null, name: nm };
    }
    function placeUrl(f) { return placeOf(f).url; }

    function buildMap() {
      if (M.map || !mapEl || !window.L || !G.ready) { return; }
      var L = window.L;
      var map = L.map(mapEl, { scrollWheelZoom: false, zoomControl: true, attributionControl: true, zoomSnap: 0.25 });
      L.tileLayer(BASEMAP, {
        maxZoom: 13,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
      }).addTo(map);
      var isTarget = function (f) { return scope === "county" && G.target.indexOf(f) >= 0; };
      M.county = L.geoJSON({ type: "FeatureCollection", features: G.all }, {
        style: function (f) {
          return isTarget(f) ? { fillColor: "#004c53", fillOpacity: 0.45, color: "#004c53", weight: 2.5 }
            : { fillColor: "#e3efee", fillOpacity: 0.35, color: "#8c8270", weight: 1 };
        },
        onEachFeature: function (f, layer) {
          var nm = countyName(f);
          layer.bindTooltip(nm, isTarget(f) ? { permanent: true, direction: "center", className: "d-maplabel" } : { sticky: true });
          var u = placeUrl(f);
          if (u && !isTarget(f)) {
            layer.on("click", function () { window.location.href = u; });
            layer.on("mouseover", function () { if (this._path) { this._path.style.cursor = "pointer"; } this.setStyle({ fillOpacity: 0.6 }); });
            layer.on("mouseout", function () { this.setStyle({ fillOpacity: 0.35 }); });
          }
        }
      }).addTo(map);
      /* Warnings show by default; river gauges and shelters wait until their
         chips are switched on. The counts and the list below the map cover
         all three either way. */
      M.warn = L.layerGroup();
      M.gauge = L.layerGroup();
      M.shel = L.layerGroup();
      var focus = scope === "county" && G.target.length ? L.geoJSON({ type: "FeatureCollection", features: G.target }) : M.county;
      map.fitBounds(focus.getBounds(), { padding: scope === "county" ? [70, 70] : [10, 10] });
      M.map = map;
      [["ly-warn", "warn"], ["ly-gauge", "gauge"], ["ly-shel", "shel"]].forEach(function (pair) {
        var box = document.getElementById(pair[0]);
        if (box ? box.checked : pair[1] === "warn") { M[pair[1]].addTo(map); }
        if (!box) { return; }
        box.addEventListener("change", function () {
          if (box.checked) { map.addLayer(M[pair[1]]); } else { map.removeLayer(M[pair[1]]); }
          if (!box.checked && pick && pick.layer === pair[1]) { hidePick(); }
        });
      });
    }

    function icon(kind, hot) {
      var svg = kind === "gauge"
        ? '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3L21 20H3Z" fill="' + (hot ? "#c85c2e" : "#004c53") + '" stroke="#1d1813" stroke-width="1.5"></path></svg>'
        : '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l10 9h-3v10H5V11H2z" fill="#004c53" stroke="#ffffff" stroke-width="1.5"></path></svg>';
      return window.L.divIcon({ html: svg, className: "d-mk", iconSize: kind === "gauge" ? [20, 20] : [22, 22], iconAnchor: kind === "gauge" ? [10, 12] : [11, 12] });
    }

    /* ---------- checks */
    function alerts() {
      if (!stateAb || (scope === "county" && !codes.length && !G.target.length)) {
        R.alerts = { failed: true, unmatched: true };
        setRow("alerts", "Not matched", ["Alerts are matched to counties, so they aren't shown on this page yet. ", link(WEATHER_GOV, "weather.gov")]);
        return Promise.resolve();
      }
      return getJSON(NWS_ALERTS + encodeURIComponent(stateAb)).then(function (data) {
        if (!data || !Array.isArray(data.features)) { throw new Error("Unexpected NWS response"); }
        var nowMs = Date.now();
        var issued = data.features.filter(function (f) {
          var p = f && f.properties;
          return !!p && p.status === "Actual" && p.messageType !== "Cancel";
        });
        /* An alert can be issued hours before its hazard begins. "In effect"
           means its onset has passed; the rest are listed as starting later
           and kept off the map and out of the counts. */
        issued.forEach(function (f) {
          var on = Date.parse(f.properties.onset || f.properties.effective || "");
          f._later = !isNaN(on) && on > nowMs;
        });
        var live = issued.filter(function (f) { return !f._later; });
        var laterAll = issued.filter(function (f) { return f._later; });
        var myCodes = codes.length ? codes : G.target.map(function (f) { return f.properties.fips; });
        var byCounty = {};
        live.forEach(function (f) {
          var same = (f.properties.geocode && f.properties.geocode.SAME) || [];
          var lv = levelOf(f.properties.event);
          f._lv = lv;
          f._fips = [];
          same.forEach(function (s) {
            s = String(s);
            if (s.length === 6 && s.slice(1, 3) === stateFips) {
              var c = s.slice(1);
              f._fips.push(c);
              if (!byCounty[c] || lv.rank < byCounty[c].rank) { byCounty[c] = lv; }
            }
          });
        });
        laterAll.forEach(function (f) {
          f._lv = levelOf(f.properties.event);
          f._fips = ((f.properties.geocode && f.properties.geocode.SAME) || []).map(String)
            .filter(function (x) { return x.length === 6 && x.slice(1, 3) === stateFips; }).map(function (x) { return x.slice(1); });
        });
        var isMine = function (f) { return f._fips.some(function (c) { return myCodes.indexOf(c) >= 0; }); };
        var mine = scope === "state" ? live : live.filter(isMine);
        var later = scope === "state" ? laterAll : laterAll.filter(isMine);
        later.sort(function (a, b) { return String(a.properties.onset || "").localeCompare(String(b.properties.onset || "")); });
        mine.sort(function (a, b) {
          if (a._lv.rank !== b._lv.rank) { return a._lv.rank - b._lv.rank; }
          return String(a.properties.onset || a.properties.effective || "").localeCompare(String(b.properties.onset || b.properties.effective || ""));
        });
        var tally = {};
        mine.forEach(function (f) { tally[f._lv.label] = (tally[f._lv.label] || 0) + 1; });
        var parts = LEVELS.map(function (l) { return tally[l.label] ? plural(tally[l.label], l.label.toLowerCase(), l.many) : null; }).filter(Boolean);
        var warnCounties = Object.keys(byCounty).filter(function (c) { return byCounty[c].key === "warning"; });
        R.alerts = { n: mine.length, warn: tally.Warning || 0, parts: parts, elsewhere: live.length - mine.length, counties: byCounty, warnCounties: warnCounties, later: later.length };
        renderAlertList(mine.concat(later));
        var laterNote = later.length ? " " + plural(later.length, "more alert has", "more alerts have") + " been issued for a hazard that starts later" +
          (later[0].properties.onset ? ", the first " + fmtWhen(later[0].properties.onset) : "") + "." : "";
        if (scope === "state") {
          var nCounties = Object.keys(byCounty).length;
          setRow("alerts", mine.length ? mine.length + " in effect" : "None in effect",
            mine.length ? [parts.join(", ") + " in effect now." + (nCounties ? " " + plural(nCounties, "county or city is", "counties or cities are") + " under at least one." : "") + laterNote]
              : ["No alerts in effect right now." + laterNote],
            tally.Warning > 0);
        } else {
          setRow("alerts", mine.length ? mine.length + " in effect" : "None in effect",
            mine.length ? [parts.join(", ") + " in effect now." + laterNote]
              : [(R.alerts.elsewhere > 0 ? plural(R.alerts.elsewhere, "alert is", "alerts are") + " in effect elsewhere in " + stateName + "." : "No alerts in effect right now.") + laterNote],
            tally.Warning > 0);
        }
        drawAlerts(live, byCounty);
      }).then(null, function () {
        R.alerts = { failed: true };
        if (alertList) { clear(alertList); alertList.hidden = true; }
        setRow("alerts", "Couldn't check", ["National Weather Service. For current warnings, go to ", link(WEATHER_GOV, "weather.gov"), "."]);
      });
    }

    function renderAlertList(items) {
      if (!alertList) { return; }
      clear(alertList);
      var now = Date.now();
      items.slice(0, 25).forEach(function (f) {
        var p = f.properties, lv = f._lv;
        var li = el("li", "d-alert d-lv-" + lv.key + (f._later ? " d-later" : ""));
        li.appendChild(el("span", "d-badge d-lv-" + lv.key, lv.label));
        if (f._later) { li.appendChild(el("span", "d-badge d-badge-later", "Not in effect yet")); }
        li.appendChild(el("p", "d-event", p.event || "Weather alert"));
        var meta = [];
        var start = Date.parse(p.onset || "");
        if (!isNaN(start) && start > now) { meta.push("Starts " + fmtWhen(p.onset)); }
        if (p.ends) { meta.push("Until " + fmtWhen(p.ends)); } else if (p.expires) { meta.push("This message expires " + fmtWhen(p.expires)); }
        if (scope === "state" && p.areaDesc) { meta.push("For " + p.areaDesc); }
        if (p.senderName) { meta.push("From " + p.senderName); }
        li.appendChild(el("p", "d-meta", meta.join(". ") + (meta.length ? "." : "")));
        if (p.description || p.instruction) {
          var det = el("details");
          det.appendChild(el("summary", null, "Read the full alert"));
          paragraphs(p.description).concat(paragraphs(p.instruction)).forEach(function (t) { det.appendChild(el("p", "d-text", t)); });
          var src = el("p", "d-text", "Source: ");
          src.appendChild(link(WEATHER_GOV, "National Weather Service"));
          det.appendChild(src);
          li.appendChild(det);
        }
        alertList.appendChild(li);
      });
      if (items.length > 25) {
        var more = el("li", "d-meta", plural(items.length - 25, "more alert", "more alerts") + " at ");
        more.appendChild(link(WEATHER_GOV, "weather.gov"));
        alertList.appendChild(more);
      }
      /* Past three alerts, the rest fold away behind one button. */
      var SHOW = 3;
      var extra = Array.prototype.slice.call(alertList.children, SHOW);
      if (Math.min(items.length, 25) > SHOW) {
        var hiddenCount = Math.min(items.length, 25) - SHOW;
        extra.forEach(function (n) { n.hidden = true; });
        var wrap = el("li", "d-amore");
        var btn = el("button", "d-btn2", "Show " + plural(hiddenCount, "more alert", "more alerts"));
        btn.type = "button";
        btn.setAttribute("aria-expanded", "false");
        btn.addEventListener("click", function () {
          var open = btn.getAttribute("aria-expanded") !== "true";
          extra.forEach(function (n) { n.hidden = !open; });
          btn.setAttribute("aria-expanded", open ? "true" : "false");
          btn.textContent = open ? "Show fewer alerts" : "Show " + plural(hiddenCount, "more alert", "more alerts");
          if (!open) { alertList.scrollIntoView({ block: "nearest" }); }
        });
        wrap.appendChild(btn);
        alertList.appendChild(wrap);
      }
      alertList.hidden = items.length === 0;
    }

    function drawAlerts(live, byCounty) {
      if (!M.map) { return; }
      var L = window.L;
      M.warn.clearLayers();
      var shade = G.all.filter(function (f) { return byCounty[f.properties.fips]; });
      if (shade.length) {
        L.geoJSON({ type: "FeatureCollection", features: shade }, {
          interactive: false,
          style: function (f) {
            var w = byCounty[f.properties.fips].key === "warning";
            return { fillColor: w ? "#e07a4f" : "#e9c46a", fillOpacity: w ? 0.45 : 0.35, color: w ? "#9a4119" : "#7a5410", weight: 2, dashArray: "6 4" };
          }
        }).addTo(M.warn);
      }
      var polysOnly = live.filter(function (f) { return f.geometry && (f.geometry.type === "Polygon" || f.geometry.type === "MultiPolygon"); });
      if (polysOnly.length) {
        L.geoJSON({ type: "FeatureCollection", features: polysOnly }, {
          interactive: false,
          style: function (f) {
            var w = f._lv && f._lv.key === "warning";
            return { fillColor: w ? "#c85c2e" : "#e9c46a", fillOpacity: 0.25, color: w ? "#9a4119" : "#7a5410", weight: 2 };
          }
        }).addTo(M.warn);
      }
    }

    function inArea(x, y) {
      for (var i = 0; i < G.target.length; i++) { if (contains(G.target[i].geometry, x, y)) { return G.target[i]; } }
      return null;
    }

    function gauges() {
      if (!G.ready || !G.target.length) { R.gauges = { failed: true }; setRow("rivers", "Couldn't check", ["County lines didn't load."]); return Promise.resolve(); }
      var b = bbox(G.target.map(function (f) { return f.geometry; }));
      var pad = scope === "county" ? 0.15 : 0;
      var params = {
        geometry: [b[0] - pad, b[1] - pad, b[2] + pad, b[3] + pad].join(","), geometryType: "esriGeometryEnvelope", inSR: "4326",
        spatialRel: "esriSpatialRelIntersects",
        outFields: "gaugelid,status,location,waterbody,obstime,url,latitude,longitude,observed,units,secvalue,secunit,action,flood,moderate,major",
        returnGeometry: "false"
      };
      return ags(GAUGES + "0/query", params).then(function (feats) {
        var list = feats.map(function (f) { return f.attributes || {}; }).filter(function (a) { return a.gaugelid && isFinite(a.latitude) && isFinite(a.longitude); });
        list.forEach(function (a) { var t = inArea(+a.longitude, +a.latitude); a._in = !!t; a._county = t ? placeOf(t).name : ""; });
        var inside = list.filter(function (a) { return a._in; });
        var near = list.filter(function (a) { return !a._in; });
        R.gauges = { inside: inside, near: near };
        var flood = inside.filter(function (a) { return GAUGE_RANK[a.status] >= 2; });
        var action = inside.filter(function (a) { return a.status === "action"; });
        if (!inside.length) {
          setRow("rivers", "No gauges here", [scope === "county" ? "NOAA has no river forecast gauges inside the county" + (near.length ? "; " + plural(near.length, "is", "are") + " nearby, listed under Next 3 Days." : ".") : "No NOAA river gauges reported in the state."]);
        } else if (flood.length) {
          flood.sort(function (a, b) { return GAUGE_RANK[b.status] - GAUGE_RANK[a.status]; });
          setRow("rivers", GAUGE_WORDS[flood[0].status], [plural(flood.length, "gauge is", "gauges are") + " in flood: " + listMore(flood.map(gaugeName), 3) + "."], true);
        } else if (action.length) {
          setRow("rivers", plural(action.length, "gauge", "gauges") + " at action stage", [plural(action.length, "gauge is", "gauges are") + " at action stage, below flood stage: " + listMore(action.map(gaugeName), 3) + "."], true);
        } else {
          setRow("rivers", "No gauges at or above action stage", [plural(inside.length, "gauge", "gauges") + " monitored. None at action or flood stage."]);
        }
        drawGauges(inside.concat(scope === "county" ? near : []));
        return forecastGauges(inside.length ? inside : near);
      }).then(null, function () {
        R.gauges = { failed: true };
        setRow("rivers", "Couldn't check", ["NOAA river gauges. See ", link(WATER_GOV, "water.noaa.gov"), "."]);
        riversList(null);
      });
    }

    /* Clicking a gauge or shelter on the map opens a short popup at the
       marker and puts the full details in a panel just under the map, where
       a hydrograph and impact statements have room on a phone too. The list
       version of the map carries the same details for keyboard users. */
    var pick = null;
    function showPick(card, label, layer) {
      if (!mapEl || !mapEl.parentNode) { return; }
      if (!pick) {
        pick = el("section", "d-pick");
        pick.setAttribute("tabindex", "-1");
        var head = el("div", "d-pickhead");
        head.appendChild(el("p", "d-pickk", "Selected on the map"));
        var x = el("button", "d-btn2 d-pickx", "Close");
        x.type = "button";
        x.addEventListener("click", function () { hidePick(); if (M.map) { M.map.closePopup(); } });
        head.appendChild(x);
        pick.appendChild(head);
        pick.body = el("div", "d-pickbody");
        pick.appendChild(pick.body);
        mapEl.parentNode.insertBefore(pick, mapEl.nextSibling);
      }
      pick.setAttribute("aria-label", "Selected on the map: " + label);
      pick.layer = layer;
      fill(pick.body, [card]);
      pick.hidden = false;
    }
    function hidePick() {
      if (pick) { pick.hidden = true; clear(pick.body); }
    }
    function toPick() {
      if (!pick || pick.hidden) { return; }
      pick.scrollIntoView({ block: "start", behavior: "smooth" });
      pick.focus({ preventScroll: true });
    }
    function selectable(mk, layer, label, popup, card) {
      /* Narrow enough to clear the zoom buttons on a phone-width map. */
      var width = Math.min(300, Math.max(180, (mapEl ? mapEl.clientWidth : 320) - 104));
      var pop = null, full = null;
      mk.bindPopup(function () { if (!pop) { pop = popup(toPick); } return pop; },
        { maxWidth: width, minWidth: width, className: "d-popup", autoPanPaddingTopLeft: [52, 12], autoPanPaddingBottomRight: [12, 12] });
      mk.on("click", function () {
        if (!full) { full = card(); }
        showPick(full, label, layer);
      });
    }

    function drawGauges(list) {
      if (!M.map) { return; }
      M.gauge.clearLayers();
      list.forEach(function (a) {
        var hot = GAUGE_RANK[a.status] >= 1;
        var mk = window.L.marker([+a.latitude, +a.longitude], { icon: icon("gauge", hot), title: gaugeName(a) + ": " + (GAUGE_WORDS[a.status] || "Unknown"), keyboard: false });
        selectable(mk, "gauge", gaugeName(a), function (more) { return gaugePop(a, more); }, function () { return gaugeCard(a); });
        mk.addTo(M.gauge);
      });
    }

    function forecastGauges(list) {
      if (!list.length) { riversList([]); return Promise.resolve(); }
      var ids = list.slice(0, 40).map(function (a) { return "'" + String(a.gaugelid).replace(/'/g, "") + "'"; });
      return ags(GAUGES + "15/query", { where: "gaugelid IN (" + ids.join(",") + ")", outFields: "gaugelid,status,forecast,fcsttime", returnGeometry: "false" })
        .then(function (feats) {
          var fc = {};
          feats.forEach(function (f) { var a = f.attributes || {}; if (a.gaugelid) { fc[a.gaugelid] = a; } });
          list.forEach(function (a) {
            var f = fc[a.gaugelid] || {};
            a._fc = f.status || "";
            a._fcVal = val(f.forecast);
            a._fcTime = a._fcVal !== null ? utcStamp(f.fcsttime) : null;
          });
          riversList(list);
        }, function () {
          list.forEach(function (a) { a._fc = null; });
          riversList(list, true);
        });
    }

    function riversList(list, forecastFailed) {
      var ul = next && next.querySelector(".d-rivers");
      if (!ul) { return; }
      clear(ul);
      if (list === null) {
        var li0 = el("li"); li0.appendChild(el("span", "d-empty", "Couldn't reach NOAA river gauges just now. "));
        li0.appendChild(link(WATER_GOV, "water.noaa.gov")); ul.appendChild(li0); return;
      }
      if (!list.length) { var li1 = el("li"); li1.appendChild(el("span", "d-empty", "No NOAA river forecast points in or near " + (scope === "county" ? "the county." : "the state."))); ul.appendChild(li1); return; }
      var sorted = list.slice().sort(function (a, b) {
        return Math.max(GAUGE_RANK[b._fc] || 0, GAUGE_RANK[b.status] || 0) - Math.max(GAUGE_RANK[a._fc] || 0, GAUGE_RANK[a.status] || 0);
      });
      var shown = scope === "state" ? sorted.filter(function (a) { return (GAUGE_RANK[a._fc] || 0) >= 1 || (GAUGE_RANK[a.status] || 0) >= 1; }).slice(0, 12) : sorted.slice(0, 8);
      if (!shown.length) {
        var li2 = el("li"); li2.appendChild(el("span", "d-empty", plural(list.length, "gauge", "gauges") + " in the state, none forecast to reach action or flood stage."));
        ul.appendChild(li2); return;
      }
      shown.forEach(function (a) {
        var li = el("li");
        var name = el("strong", null, gaugeName(a));
        li.appendChild(name);
        var right = el("span");
        right.appendChild(a._fc ? pillEl(a._fc) : el("span", "d-status-pill d-st-other", forecastFailed ? "Forecast not checked" : "No forecast"));
        li.appendChild(right);
        var stage = val(a.observed);
        var meta = el("span", "d-meta", "Now: " + (GAUGE_WORDS[a.status] || "Unknown") + (stage !== null ? ", " + ft(stage, a.units) : "") +
          (a._fcVal != null ? ". Forecast high " + ft(a._fcVal, a.units) + (a._fcTime ? ", " + shortDay(a._fcTime) : "") : "") +
          (a._in ? "" : ". Near " + (scope === "county" ? "the county" : "the state")) + (a._county && scope === "state" ? ". In " + a._county : "") + ". ");
        if (a.url) { meta.appendChild(link(a.url, "Hydrograph")); }
        li.appendChild(meta);
        ul.appendChild(li);
      });
    }

    function shelters() {
      if (!G.ready || !G.target.length) { R.shel = { failed: true }; setRow("shelters", "Couldn't check", ["County lines didn't load."]); return Promise.resolve(); }
      var b = bbox(G.target.map(function (f) { return f.geometry; }));
      /* FEMA's open shelters often leave the latitude and longitude fields
         blank and carry the location only in the geometry, so ask for it. */
      return ags(SHELTERS, {
        geometry: b.join(","), geometryType: "esriGeometryEnvelope", inSR: "4326", spatialRel: "esriSpatialRelIntersects",
        outFields: "*", returnGeometry: "true", outSR: "4326"
      }).then(function (feats) {
        var list = feats.map(function (f) {
          var a = f.attributes || {}, g = f.geometry || {};
          a._x = val(a.longitude); a._y = val(a.latitude);
          if (a._x === null || a._y === null) { a._x = val(g.x); a._y = val(g.y); }
          return a;
        }).filter(function (a) {
          var open = !a.shelter_status || /open/i.test(String(a.shelter_status));
          return open && a._x !== null && a._y !== null && inArea(a._x, a._y);
        });
        R.shel = { list: list };
        if (!list.length) {
          setRow("shelters", "No open shelters reported", ["The FEMA shelter system lists none open " + (scope === "county" ? "in the county" : "in the state") + "."]);
        } else {
          var names = list.map(function (a) { return String(a.shelter_name || "Shelter").trim() + (a.city ? " (" + String(a.city).trim() + ")" : ""); });
          setRow("shelters", plural(list.length, "open shelter", "open shelters") + " reported", [listMore(names, 3) + "."], true);
        }
        if (M.map) {
          M.shel.clearLayers();
          list.forEach(function (a) {
            var mk = window.L.marker([a._y, a._x], { icon: icon("shelter"), title: String(a.shelter_name || "Open shelter"), keyboard: false });
            selectable(mk, "shel", String(a.shelter_name || "Open shelter").trim(), function (more) { return shelterPop(a, more); }, function () { return shelterCard(a); });
            mk.addTo(M.shel);
          });
        }
      }).then(null, function () {
        R.shel = { failed: true };
        setRow("shelters", "Couldn't check", ["FEMA shelter system."]);
      });
    }

    function polygonParams(extra) {
      var shapes = scope === "state" && G.outline ? [G.outline] : G.target.map(function (f) { return f.geometry; });
      var p = { geometry: esriPolygon(shapes), geometryType: "esriGeometryPolygon", inSR: "4326",
        spatialRel: "esriSpatialRelIntersects", outFields: "*", returnGeometry: "false" };
      Object.keys(extra || {}).forEach(function (k) { p[k] = extra[k]; });
      return p;
    }

    function drought() {
      if (!G.ready || !G.target.length) { setRow("drought", "Couldn't check", ["County lines didn't load."]); return Promise.resolve(); }
      return ags(DROUGHT, polygonParams(), true).then(function (feats) {
        var top = -1, when = "";
        feats.forEach(function (f) {
          var a = f.attributes || {};
          var dm = a.DM != null ? +a.DM : (a.dm != null ? +a.dm : -1);
          if (dm > top) { top = dm; }
          var vs = a.ValidStart || a.validstart || a.ValidStartDate;
          if (vs && !when) { var dt = new Date(isFinite(vs) ? +vs : vs); if (!isNaN(dt)) { when = dt.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }); } }
        });
        var src = when ? "On the Drought Monitor map dated " + when + "." : "From the current weekly Drought Monitor map.";
        var area = scope === "county" ? "the county" : "the state";
        if (top < 0) { setRow("drought", "No drought or abnormal dryness", ["None of " + area + " is shaded on the map. " + src]); }
        else {
          setRow("drought", "D" + top + (top === 0 ? " abnormally dry" : " drought") + " in portions of " + area,
            [(DROUGHT_WORDS[top] || "Drought") + " is the highest category touching " + area + ". " + src], top >= 1);
        }
      }).then(null, function () {
        setRow("drought", "Couldn't check", ["U.S. Drought Monitor. See ", link("https://droughtmonitor.unl.edu/", "droughtmonitor.unl.edu"), "."]);
      });
    }

    function steps(n, of) {
      var s = el("span", "d-steps");
      s.setAttribute("aria-hidden", "true");
      for (var i = 0; i < of; i++) { s.appendChild(el("i", i < n ? "on" : null)); }
      return s;
    }

    function outlooks() {
      if (!next) { return Promise.resolve(); }
      var days = next.querySelectorAll(".d-day");
      if (!G.ready || !G.target.length) {
        for (var z = 0; z < days.length; z++) {
          fill(days[z].querySelector('[data-k="spc"]'), ["Couldn't check"]); fill(days[z].querySelector('[data-k="ero"]'), ["Couldn't check"]);
        }
        return Promise.resolve();
      }
      var params = polygonParams();
      function one(base, layer, words, of, cell) {
        return ags(base + layer + "/query", params, true).then(function (feats) {
          var top = 0;
          feats.forEach(function (f) { var dn = +((f.attributes || {}).dn); if (words[dn] && dn > top) { top = dn; } });
          if (!top) { fill(cell, ["None"]); return; }
          var w = words[top];
          fill(cell, [steps(w[1], of), el("span", null, w[0]), el("span", "d-meta", w[1] ? w[1] + " of " + of : "Below the scale")]);
        }, function () { fill(cell, ["Couldn't check"]); });
      }
      var jobs = [];
      for (var i = 0; i < days.length && i < 3; i++) {
        jobs.push(one(SPC, SPC_LAYERS[i], SPC_WORDS, 5, days[i].querySelector('[data-k="spc"]')));
        jobs.push(one(ERO, ERO_LAYERS[i], ERO_WORDS, 4, days[i].querySelector('[data-k="ero"]')));
      }
      return Promise.all(jobs);
    }

    function requests() {
      return getJSON(TRACKER_URL).then(function (raw) {
        var T = window.DDTracker;
        if (!T || typeof T.applyManual !== "function" || typeof T.isWaiting !== "function") { throw new Error("Tracker rules not loaded"); }
        if (!raw || !Array.isArray(raw.requests)) { throw new Error("Unexpected Tracker data"); }
        var data = T.applyManual(raw);
        var last = data.last_brief_with_table || "";
        var open = (data.requests || []).filter(function (r) { return r && r.state === stateAb && T.isWaiting(r, last); });
        var asOf = data.as_of ? "As of " + fmtDay(data.as_of) + ". " : "";
        var tl = link("/declaration-tracker.html", "Declaration Tracker");
        R.req = { n: open.length };
        if (!open.length) {
          setRow("requests", "None pending", [stateName + ". " + asOf, tl]);
        } else {
          open.sort(function (a, b) { return String(a.requested).localeCompare(String(b.requested)); });
          var first = open[0];
          var who = first.requester && first.requester !== stateName ? first.requester + ": " : "";
          var what = who + (first.incident || "Request") + ", requested " + fmtDay(first.requested) + ". ";
          setRow("requests", open.length + " pending", [stateName + ". " + asOf + (open.length === 1 ? what : ""), tl], true);
        }
      }).then(null, function () {
        R.req = { failed: true };
        setRow("requests", "Couldn't check", [stateName + ". ", link("/declaration-tracker.html", "Declaration Tracker")]);
      });
    }

    function office() {
      var a = document.querySelector("[data-nws-office]");
      if (!a || scope !== "county" || !G.target.length) { return Promise.resolve(); }
      var c = centerOf(G.target.map(function (f) { return f.geometry; }));
      return getJSON(NWS_POINTS + c[1].toFixed(4) + "," + c[0].toFixed(4)).then(function (data) {
        var cwa = data && data.properties && data.properties.cwa;
        if (!cwa) { return; }
        a.href = WEATHER_GOV + String(cwa).toLowerCase() + "/";
        var city = data.properties.relativeLocation && data.properties.relativeLocation.properties;
        fill(a, ["National Weather Service, local forecast office for " + place]);
        if (city && city.city) { a.setAttribute("data-city", city.city); }
      }).then(null, function () { /* keeps the weather.gov link */ });
    }

    function nearby() {
      var ul = document.querySelector("[data-nearby]");
      if (!ul || scope !== "county" || !G.neighbors || !G.neighbors.length) { return; }
      var items = G.neighbors.map(function (f) { return placeOf(f); })
        .sort(function (a, b) { return a.name.localeCompare(b.name); });
      var first = ul.firstChild;
      items.forEach(function (it) {
        var li = el("li");
        li.appendChild(it.url ? link(it.url, it.name) : el("span", "d-empty", it.name));
        ul.insertBefore(li, first);
      });
    }

    /* One expandable entry in the list version of the map. Its details are
       built the first time it opens. */
    function expander(summary, build) {
      var li = el("li"), det = el("details", "d-gd");
      det.appendChild(el("summary", null, summary));
      det.addEventListener("toggle", function () {
        if (det.open && !det._card) { det._card = build(); det.appendChild(det._card); }
      });
      li.appendChild(det);
      return li;
    }

    function mapList() {
      if (!listBody || R.unmatched) { return; }
      clear(listBody);
      var ul = el("ul");
      var a = R.alerts || {};
      var warnText;
      if (a.failed) { warnText = "Warnings: couldn't check the National Weather Service."; }
      else if (scope === "state") {
        var byC = a.counties || {}, keys = Object.keys(byC);
        warnText = keys.length ? "Alerts: " + listText(keys.map(function (c) {
          var f = G.all.filter(function (x) { return x.properties.fips === c; })[0];
          return (f ? placeOf(f).name : c) + " (" + byC[c].label.toLowerCase() + ")";
        }).sort()) : "Alerts: none in the state.";
      } else { warnText = a.n ? "Alerts: " + a.parts.join(", ") + " for " + place + "." : "Alerts: none for " + place + "."; }
      ul.appendChild(el("li", null, warnText));
      var g = R.gauges || {};
      if (g.failed) { ul.appendChild(el("li", null, "River gauges: couldn't check NOAA.")); }
      else {
        var gl = sortGauges((g.inside || []).concat(scope === "county" ? (g.near || []) : []));
        if (!gl.length) { ul.appendChild(el("li", null, "River gauges: none.")); }
        else {
          var gli = el("li", null, "River gauges: " + plural(gl.length, "gauge", "gauges") + ", most serious first. Open one for its readings, forecast and hydrograph.");
          var gsub = el("ul", "d-glist");
          gl.slice(0, 30).forEach(function (x) {
            var stage = val(x.observed);
            gsub.appendChild(expander(gaugeName(x) + ": " + (GAUGE_WORDS[x.status] || "Unknown").toLowerCase() +
              (stage !== null ? ", " + ft(stage, x.units) : "") + (x._in ? "" : " (nearby)"), function () { return gaugeCard(x, { title: false }); }));
          });
          if (gl.length > 30) {
            var gmore = el("li", "d-meta", plural(gl.length - 30, "more gauge is", "more gauges are") + " on ");
            gmore.appendChild(link(WATER_GOV, "water.noaa.gov"));
            gsub.appendChild(gmore);
          }
          gli.appendChild(gsub);
          ul.appendChild(gli);
        }
      }
      var s = R.shel || {};
      if (s.failed || !s.list || !s.list.length) {
        ul.appendChild(el("li", null, s.failed ? "Open shelters: couldn't check FEMA." : "Open shelters: none reported."));
      } else {
        var sli = el("li", null, "Open shelters: " + plural(s.list.length, "shelter", "shelters") + ".");
        var ssub = el("ul", "d-glist");
        s.list.forEach(function (x) {
          ssub.appendChild(expander(String(x.shelter_name || "Shelter").trim() + (x.city ? ", " + String(x.city).trim() : ""), function () { return shelterCard(x, { title: false }); }));
        });
        sli.appendChild(ssub);
        ul.appendChild(sli);
      }
      listBody.appendChild(ul);
    }

    /* A place with no county shape of its own (most tribal areas): live
       conditions are matched to counties, so say so plainly instead of
       reporting a failed check. */
    function notMatched() {
      R.unmatched = true;
      var why = "Live conditions are matched to counties. Check the county pages for the land " + place + " covers.";
      ["alerts", "rivers", "shelters", "drought"].forEach(function (k) { setRow(k, "Not matched", [why]); });
      if (next) {
        var cells = next.querySelectorAll(".d-dl dd");
        for (var i = 0; i < cells.length; i++) { fill(cells[i], ["Not matched"]); }
        riversListText(why);
      }
    }
    function riversListText(text) {
      var ul = next && next.querySelector(".d-rivers");
      if (!ul) { return; }
      clear(ul);
      var li = el("li"); li.appendChild(el("span", "d-empty", text)); ul.appendChild(li);
    }

    function summary() {
      if (R.unmatched) {
        fill(statusEl, ["Live conditions are matched to counties, so they aren't shown for " + place + ". For current warnings, go to ",
          link(WEATHER_GOV, "weather.gov"), "."]);
        if (flagEl) { flagEl.hidden = true; }
        return;
      }
      var a = R.alerts || {}, g = R.gauges || {}, s = R.shel || {};
      var parts = [];
      if (a.failed) {
        parts.push("Couldn't get alerts from the National Weather Service just now. For current warnings, go to ", link(WEATHER_GOV, "weather.gov"), ".");
      } else if (scope === "state") {
        var nc = Object.keys(a.counties || {}).length;
        var nw = (a.warnCounties || []).length;
        if (!a.n) {
          parts.push("No weather alerts in effect in " + stateName + ".");
        } else if (a.warn) {
          parts.push(plural(a.warn, "warning", "warnings") + " in effect in " + stateName +
            (nw ? ", covering " + plural(nw, "county or city", "counties and cities") : "") + ".");
          if (nc > nw) { parts.push(" " + plural(nc, "place is", "places are") + " under at least one alert."); }
        } else {
          parts.push(plural(a.n, "weather alert", "weather alerts") + " in effect in " + stateName + ", none at warning level.");
        }
      } else {
        parts.push(a.n ? plural(a.n, "weather alert", "weather alerts") + " in effect for " + place + "." : "No weather alerts in effect for " + place + ".");
      }
      if (!g.failed && g.inside) {
        var fl = g.inside.filter(function (x) { return GAUGE_RANK[x.status] >= 2; }).length;
        if (fl) { parts.push(" " + plural(fl, "river gauge is", "river gauges are") + " in flood."); }
        else if (g.inside.length) { parts.push(" Rivers are below flood stage."); }
      }
      if (!s.failed && s.list) { parts.push(s.list.length ? " " + plural(s.list.length, "shelter is", "shelters are") + " open." : " No open shelters reported."); }
      if (!a.failed && a.later) { parts.push(" " + plural(a.later, "more alert is", "more alerts are") + " issued for later and not in effect yet."); }
      fill(statusEl, parts);
      if (flagEl) { flagEl.hidden = !(a && (a.warn > 0)); }
    }

    /* ---------- the snapshot cards above the map */
    function snap(key, big, sub, hot) {
      var c = q('[data-snap="' + key + '"]');
      if (!c) { return; }
      fill(c.querySelector(".d-snapn"), [big]);
      fill(c.querySelector(".d-snaps"), [sub]);
      c.className = "d-snapc" + (hot === true ? " d-snap-hot" : hot === false ? " d-snap-ok" : "");
    }
    function snapshot() {
      var a = R.alerts || {}, g = R.gauges || {}, s = R.shel || {}, r = R.req || {};
      if (R.unmatched) { return; }
      if (a.failed) { snap("alerts", "", "Couldn't check"); }
      else {
        var nc = Object.keys(a.counties || {}).length;
        var sub = scope === "state" ? (nc ? plural(nc, "county affected", "counties affected") : "None in effect") : (a.n ? "In effect now" : "None in effect");
        if (a.later) { sub += ", " + a.later + " starting later"; }
        snap("alerts", String(a.n || 0), sub, (a.n || 0) > 0);
      }
      if (g.failed || !g.inside) { snap("rivers", "", "Couldn't check"); }
      else {
        var el2 = g.inside.filter(function (x) { return GAUGE_RANK[x.status] >= 1; }).length;
        snap("rivers", String(el2), g.inside.length ? plural(g.inside.length, "gauge monitored", "gauges monitored") : "No gauges here", el2 > 0);
      }
      if (s.failed || !s.list) { snap("shelters", "", "Couldn't check"); }
      else { snap("shelters", String(s.list.length), s.list.length ? "Reported open" : "None reported", s.list.length > 0); }
      if (r.failed || r.n == null) { snap("requests", "", "Couldn't check"); }
      else { snap("requests", String(r.n), r.n ? "Waiting on a decision" : "None pending", r.n > 0); }
    }

    function dayDates() {
      if (!next) { return; }
      var days = next.querySelectorAll(".d-day"), today = new Date();
      for (var k = 0; k < days.length; k++) {
        var dd = new Date(today.getFullYear(), today.getMonth(), today.getDate() + k);
        fill(days[k].querySelector(".d-daydate"), [dd.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })]);
      }
    }

    function run(fromButton) {
      if (busy) { return; }
      dayDates();
      busy = true;
      NWPS_CACHE = {};
      hidePick();
      fill(timeEl, ["Checking now."]);
      if (fromButton === true) { fill(statusEl, ["Checking the sources again."]); }
      try { staticParts(); } catch (err) { if (seasonEl) { seasonEl.hidden = true; } }
      function done() {
        busy = false;
        try { mapList(); summary(); snapshot(); } catch (err) { /* the rows already say what happened */ }
        var stamp = "Last checked at " + fmtClock(new Date());
        fill(timeEl, [stamp + "."]);
        var chk = q(".d-checked");
        if (chk) { fill(chk, [stamp]); }
      }
      var geo = loadGeometry().then(function () {
        try { buildMap(); } catch (err) { /* the list version still works */ }
        try { nearby(); } catch (err2) { /* static list stays */ }
      }, function () { G.ready = false; });
      var first = geo.then(function () {
        if (scope === "county" && !G.target.length) { notMatched(); return null; }
        return Promise.all([alerts(), gauges(), shelters(), drought(), outlooks(), office()]);
      });
      Promise.all([first, requests()]).then(done, done);
    }

    if (pill) { pill.hidden = false; }
    if (againBtn) {
      againBtn.hidden = false;
      againBtn.addEventListener("click", function () { run(true); });
    }
    run(false);
  }


  /* Tables that scroll sideways (or down) get keyboard access: focusable,
     a region, and a name taken from their caption or nearest heading. */
  function scrollRegions(root) {
    var boxes = (root || document).querySelectorAll(".tablewrap, .d-tscroll");
    for (var i = 0; i < boxes.length; i++) {
      var b = boxes[i];
      if (b.hasAttribute("tabindex")) { continue; }
      var cap = b.querySelector("caption");
      var name = cap ? cap.textContent : "";
      if (!name) {
        var n = b;
        while (n && !name) {
          var h = n.previousElementSibling;
          while (h && !/^H[2-5]$/.test(h.tagName)) { h = h.previousElementSibling; }
          if (h) { name = h.textContent; }
          n = n.parentElement;
        }
      }
      b.setAttribute("tabindex", "0");
      b.setAttribute("role", "region");
      b.setAttribute("aria-label", (name || "Table").trim() + ", scrolls");
    }
  }

  /* ---------------------------------------------------------------- page helpers */
  function openFor(target) {
    var n = target;
    while (n) { if (n.tagName === "DETAILS") { n.open = true; } n = n.parentElement; }
  }
  function pageHelpers() {
    scrollRegions(document);
    /* Folded sections start closed on narrow screens, open everywhere else. */
    if (window.matchMedia && window.matchMedia("(max-width: 640px)").matches) {
      var pcs = document.querySelectorAll("details[data-pc]");
      for (var i = 0; i < pcs.length; i++) { pcs[i].open = false; }
    }
    function toHash() {
      var id = decodeURIComponent((location.hash || "").slice(1));
      if (!id) { return; }
      var t = document.getElementById(id);
      if (t) { openFor(t); t.scrollIntoView(); }
    }
    window.addEventListener("hashchange", toHash);
    toHash();
    document.addEventListener("click", function (ev) {
      var a = ev.target.closest && ev.target.closest('a[href^="#"]');
      if (a) {
        var t = document.getElementById(decodeURIComponent(a.getAttribute("href").slice(1)));
        if (t) { openFor(t); }
      }
      var p = ev.target.closest && ev.target.closest("[data-print]");
      if (p) { window.print(); }
    });
    window.addEventListener("beforeprint", function () {
      var all = document.querySelectorAll("details");
      for (var i = 0; i < all.length; i++) { all[i].open = true; }
    });
  }

  function start() {
    pageHelpers();
    var secs = document.querySelectorAll("section.d-live");
    for (var i = 0; i < secs.length; i++) { init(secs[i]); }
  }

  if (document.readyState === "loading") { document.addEventListener("DOMContentLoaded", start); }
  else { start(); }
})();
