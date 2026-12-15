/* ----------------------------------------------------------------------------
   empower.js  -  HHS emPOWER "medical power needs" helpers, shared by the
   homepage map card and map.html.

   Data: /empower.json, written weekly by refresh_empower.py from the public
   HHS emPOWER ArcGIS service (layers 2 = counties, 3 = states). Each record is
     state:  [name, enrolled, devices, dialysis, oxygen, homeHealth, hospice, anyCare]
     county: [stateAb, name, enrolled, devices, dialysis, oxygen, homeHealth, hospice, anyCare]
   "devices" = Medicare beneficiaries with claims for electricity-dependent
   medical equipment. HHS masks counts of 1 to 11 as 11. Care groups overlap,
   so they are never added together, and a masked count never gets a share.

   Usage:
     DDEmpower.load().then(function (E) { E.county("37183"); E.state("NC"); ... });
---------------------------------------------------------------------------- */
(function () {
  "use strict";

  var URL_DATA = "/empower.json";
  var HHS_URL = "https://empowerprogram.hhs.gov/empowermap.html";
  var COLORS = ["#d6ebe5", "#a2d3c7", "#6ab6a9", "#328e87", "#086969", "#003d46"];
  var MISSING = "#e2ddd1";
  var STEPS = {
    county: { count: [0, 250, 500, 1000, 2500, 5000], rate: [0, 2, 4, 6, 8, 10] },
    state: { count: [0, 10000, 25000, 50000, 100000, 150000], rate: [0, 2, 4, 6, 8, 10] }
  };
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

  function isMasked(n) { return n === 11; }
  function fmtCount(n) {
    if (n == null || !isFinite(n)) { return "Not available"; }
    if (isMasked(n)) { return "1 to 11"; }
    return Number(n).toLocaleString("en-US");
  }
  function fmtRate(r) { return r == null ? "" : (r < 0.1 && r > 0 ? "<0.1" : r.toFixed(1)) + "%"; }
  function short(n) {
    if (n >= 1000) { var k = n / 1000; return (k % 1 ? k.toFixed(1) : String(k)) + "k"; }
    return String(n);
  }
  function unpack(row) {
    var enrolled = row[0], devices = row[1];
    var rate = (enrolled > 11 && devices != null && (devices === 0 || devices > 11)) ? 100 * devices / enrolled : null;
    return {
      enrolled: enrolled, devices: devices, rate: rate,
      dialysis: row[2], oxygen: row[3], homeHealth: row[4], hospice: row[5], anyCare: row[6]
    };
  }

  function api(snap) {
    if (!snap || !snap.counties || !snap.states || !/^\d{4}-\d{2}-\d{2}$/.test(snap.edited || "")) {
      throw new Error("HHS emPOWER snapshot missing or incomplete");
    }
    var p = snap.edited.split("-");
    var editedLabel = MON[+p[1] - 1] + " " + (+p[2]) + ", " + p[0];
    var editedLong = MONTHS[+p[1] - 1] + " " + (+p[2]) + ", " + p[0];

    function county(fips) {
      if (fips == null || !/^\d{1,5}$/.test(String(fips))) { return null; }
      var id = ("00000" + fips).slice(-5);
      var r = snap.counties[id];
      if (!r) { return null; }
      var o = unpack(r.slice(2));
      o.id = id; o.ab = r[0]; o.name = r[1];
      return o;
    }
    function state(ab) {
      var r = snap.states[ab];
      if (!r) { return null; }
      var o = unpack(r.slice(1));
      o.ab = ab; o.name = r[0];
      return o;
    }
    function states() {
      return Object.keys(snap.states).map(state).sort(function (a, b) { return a.name.localeCompare(b.name); });
    }
    function countiesOf(ab) {
      var out = [];
      Object.keys(snap.counties).forEach(function (k) { if (snap.counties[k][0] === ab) { out.push(county(k)); } });
      return out.sort(function (a, b) { return a.name.localeCompare(b.name); });
    }
    function value(rec, metric) {
      if (!rec) { return null; }
      return metric === "rate" ? rec.rate : rec.devices;
    }
    function color(rec, metric, level) {
      var v = value(rec, metric);
      if (v == null) { return MISSING; }
      var t = STEPS[level || "county"][metric === "rate" ? "rate" : "count"];
      var i = 0;
      for (var k = 0; k < t.length; k++) { if (v >= t[k]) { i = k; } }
      return COLORS[i];
    }
    function legend(metric, level) {
      var t = STEPS[level || "county"][metric === "rate" ? "rate" : "count"];
      var out = t.map(function (n, i) {
        var label = metric === "rate"
          ? (i === 0 ? "Under " + t[1] + "%" : n + "%+")
          : (i === 0 ? "Under " + short(t[1]) : short(n) + "+");
        return { color: COLORS[i], label: label };
      });
      out.push({ color: MISSING, label: metric === "rate" ? "Masked or not available" : "Not available" });
      return out;
    }
    function summary(rec) {
      if (!rec) { return "No HHS emPOWER data"; }
      return fmtCount(rec.devices) + " people" + (rec.rate == null ? "" : " (" + fmtRate(rec.rate) + " of " + fmtCount(rec.enrolled) + " Medicare beneficiaries)");
    }
    return {
      edited: snap.edited, editedLabel: editedLabel, editedLong: editedLong, hhsUrl: HHS_URL,
      county: county, state: state, states: states, countiesOf: countiesOf,
      value: value, color: color, legend: legend, summary: summary,
      fmtCount: fmtCount, fmtRate: fmtRate, isMasked: isMasked, colors: COLORS, missing: MISSING
    };
  }

  var pending = null;
  function load(url) {
    if (pending) { return pending; }
    pending = fetch(url || URL_DATA, { cache: "no-cache" })
      .then(function (r) { if (!r.ok) { throw new Error("HTTP " + r.status); } return r.json(); })
      .then(api)
      .then(null, function (err) { pending = null; throw err; });
    return pending;
  }

  window.DDEmpower = { load: load, api: api, HHS_URL: HHS_URL, colors: COLORS, missing: MISSING };
})();
