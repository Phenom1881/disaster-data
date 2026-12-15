/* ----------------------------------------------------------------------------
   dash-live.js  -  the live parts of the Disaster Data dashboards.

   The region (state) and county pages are static files built each week. This
   file fills in what changes by the hour, when the page opens:
     - National Weather Service alerts (api.weather.gov), matched to counties
       on the county code NWS lists in each alert;
     - NOAA river gauges, observed and forecast flood categories
       (mapservices.weather.noaa.gov, riv_gauges);
     - FEMA open shelters (gis.fema.gov, ESF#6 Shelter System);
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
    obs_not_current: "Data not current", out_of_service: "Out of service"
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
        spatialRel: "esriSpatialRelIntersects", outFields: "gaugelid,status,location,waterbody,obstime,url,latitude,longitude",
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
          setRow("rivers", "No gauges here", [scope === "county" ? "NOAA has no river forecast gauges inside the county" + (near.length ? "; " + plural(near.length, "is", "are") + " nearby, listed under Next 3 days." : ".") : "No NOAA river gauges reported in the state."]);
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

    function gaugeName(a) {
      var loc = String(a.location || a.gaugelid || "").trim();
      var w = String(a.waterbody || "").trim();
      return w && loc.toLowerCase().indexOf(w.toLowerCase()) < 0 ? w + " at " + loc : loc;
    }

    function drawGauges(list) {
      if (!M.map) { return; }
      M.gauge.clearLayers();
      list.forEach(function (a) {
        var hot = GAUGE_RANK[a.status] >= 1;
        window.L.marker([+a.latitude, +a.longitude], { icon: icon("gauge", hot), title: gaugeName(a) + ": " + (GAUGE_WORDS[a.status] || "Unknown"), keyboard: false }).addTo(M.gauge);
      });
    }

    function forecastGauges(list) {
      if (!list.length) { riversList([]); return Promise.resolve(); }
      var ids = list.slice(0, 40).map(function (a) { return "'" + String(a.gaugelid).replace(/'/g, "") + "'"; });
      return ags(GAUGES + "15/query", { where: "gaugelid IN (" + ids.join(",") + ")", outFields: "gaugelid,status", returnGeometry: "false" })
        .then(function (feats) {
          var fc = {};
          feats.forEach(function (f) { var a = f.attributes || {}; if (a.gaugelid) { fc[a.gaugelid] = a.status; } });
          list.forEach(function (a) { a._fc = fc[a.gaugelid] || ""; });
          riversList(list);
        }, function () {
          list.forEach(function (a) { a._fc = null; });
          riversList(list, true);
        });
    }

    function pillEl(status) {
      var rank = GAUGE_RANK[status];
      var cls = rank >= 2 ? " d-st-flood" : rank === 1 ? " d-st-action" : (status === "no_flooding" ? "" : " d-st-other");
      return el("span", "d-status-pill" + cls, GAUGE_WORDS[status] || "Unknown");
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
        var meta = el("span", "d-meta", "Now: " + (GAUGE_WORDS[a.status] || "Unknown") + (a._in ? "" : ". Near " + (scope === "county" ? "the county" : "the state")) + (a._county && scope === "state" ? ". In " + a._county : "") + ". ");
        if (a.url) { meta.appendChild(link(a.url, "Hydrograph")); }
        li.appendChild(meta);
        ul.appendChild(li);
      });
    }

    function shelters() {
      if (!G.ready || !G.target.length) { R.shel = { failed: true }; setRow("shelters", "Couldn't check", ["County lines didn't load."]); return Promise.resolve(); }
      var b = bbox(G.target.map(function (f) { return f.geometry; }));
      return ags(SHELTERS, {
        geometry: b.join(","), geometryType: "esriGeometryEnvelope", inSR: "4326", spatialRel: "esriSpatialRelIntersects",
        outFields: "*", returnGeometry: "false"
      }).then(function (feats) {
        var list = feats.map(function (f) { return f.attributes || {}; }).filter(function (a) {
          var x = +a.longitude, y = +a.latitude;
          var open = !a.shelter_status || /open/i.test(String(a.shelter_status));
          return open && isFinite(x) && isFinite(y) && inArea(x, y);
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
            window.L.marker([+a.latitude, +a.longitude], { icon: icon("shelter"), title: String(a.shelter_name || "Open shelter"), keyboard: false }).addTo(M.shel);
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
        var gl = (g.inside || []).concat(scope === "county" ? (g.near || []) : []);
        ul.appendChild(el("li", null, gl.length ? "River gauges: " + gl.slice(0, 30).map(function (x) {
          return gaugeName(x) + ", " + (GAUGE_WORDS[x.status] || "unknown").toLowerCase() + (x._in ? "" : " (nearby)");
        }).join("; ") + "." : "River gauges: none."));
      }
      var s = R.shel || {};
      ul.appendChild(el("li", null, s.failed ? "Open shelters: couldn't check FEMA." : (s.list && s.list.length ? "Open shelters: " + s.list.map(function (x) { return String(x.shelter_name || "Shelter").trim() + (x.city ? ", " + x.city : ""); }).join("; ") + "." : "Open shelters: none reported.")));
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
