/* ----------------------------------------------------------------------------
   storm.js  -  the storm level of the Disaster Data dashboards
   (disaster.html?event=<event id>&state=<two-letter code>).

   One storm, one state at a time: where recovery stands, the dates from the
   incident to the first federal money, the money county by county, and the
   other states the same event touched. Everything comes from the site's own
   weekly files, so this page always agrees with the county pages:
     events.json                    the event and its declarations
     data/decl-index/<ST>.json      dates, programs and designated counties
     pa-timing.json                 Public Assistance by county and declaration
     ia-timing.json                 households helped (Individual Assistance)
     hm-timing.json                 Hazard Mitigation Grant Program money

   Section 508: every chart has the same numbers in a table or list, the map
   has a county picker and a list, nothing is said by color alone, and the
   only live announcement is the page's own status line.
---------------------------------------------------------------------------- */
(function () {
  "use strict";

  var ATLAS_URL = "https://unpkg.com/us-atlas@3/counties-10m.json";
  var BASEMAP = "https://{s}.basemaps.cartocdn.com/light_nolabels/{z}/{x}/{y}{r}.png?key=cb1_2n1q_1_ad4306e45519c0e62979dcd7";
  var STATES = {AL:"Alabama",AK:"Alaska",AZ:"Arizona",AR:"Arkansas",CA:"California",CO:"Colorado",CT:"Connecticut",DE:"Delaware",FL:"Florida",GA:"Georgia",HI:"Hawaii",ID:"Idaho",IL:"Illinois",IN:"Indiana",IA:"Iowa",KS:"Kansas",KY:"Kentucky",LA:"Louisiana",ME:"Maine",MD:"Maryland",MA:"Massachusetts",MI:"Michigan",MN:"Minnesota",MS:"Mississippi",MO:"Missouri",MT:"Montana",NE:"Nebraska",NV:"Nevada",NH:"New Hampshire",NJ:"New Jersey",NM:"New Mexico",NY:"New York",NC:"North Carolina",ND:"North Dakota",OH:"Ohio",OK:"Oklahoma",OR:"Oregon",PA:"Pennsylvania",RI:"Rhode Island",SC:"South Carolina",SD:"South Dakota",TN:"Tennessee",TX:"Texas",UT:"Utah",VT:"Vermont",VA:"Virginia",WA:"Washington",WV:"West Virginia",WI:"Wisconsin",WY:"Wyoming",DC:"District of Columbia",PR:"Puerto Rico",VI:"U.S. Virgin Islands",GU:"Guam",AS:"American Samoa",MP:"Northern Mariana Islands",FM:"Federated States of Micronesia",MH:"Marshall Islands",PW:"Palau"};
  var STATE_FIPS = {AL:"01",AK:"02",AZ:"04",AR:"05",CA:"06",CO:"08",CT:"09",DE:"10",DC:"11",FL:"12",GA:"13",HI:"15",ID:"16",IL:"17",IN:"18",IA:"19",KS:"20",KY:"21",LA:"22",ME:"23",MD:"24",MA:"25",MI:"26",MN:"27",MS:"28",MO:"29",MT:"30",NE:"31",NV:"32",NH:"33",NJ:"34",NM:"35",NY:"36",NC:"37",ND:"38",OH:"39",OK:"40",OR:"41",PA:"42",RI:"44",SC:"45",SD:"46",TN:"47",TX:"48",UT:"49",VT:"50",VA:"51",WA:"53",WV:"54",WI:"55",WY:"56",AS:"60",GU:"66",MP:"69",PR:"72",VI:"78"};
  var TYPE_LONG = { DR: "Major disaster", EM: "Emergency", FM: "Fire management" };
  var PROGRAMS = { PA: "Public Assistance", IA: "Individual Assistance", IH: "Individuals and Households", HM: "Hazard mitigation" };
  var CAT_WORDS = { A: "Debris removal", B: "Emergency protective measures", C: "Roads and bridges", D: "Water control facilities",
    E: "Buildings and equipment", F: "Utilities", G: "Parks and recreation", Z: "Management costs" };
  var MONEY_BINS = [[0, "None on file", null], [1, "Under $250K", "#d6e8e5"], [250000, "$250K to $2M", "#8cc3bc"], [2000000, "$2M to $10M", "#1e7470"], [10000000, "$10M or more", "#00393f"]];
  var HH_BINS = [[0, "None on file", null], [1, "Under 150", "#d6e8e5"], [150, "150 to 499", "#8cc3bc"], [500, "500 to 999", "#1e7470"], [1000, "1,000 or more", "#00393f"]];

  var GUIDES = null; /* tools/library/catalog.json: which FEMA guide edition covers which declaration dates */
  var app = document.getElementById("app");
  var statusLine = document.getElementById("storm-status");

  /* ---------------------------------------------------------------- helpers */
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function num(n) { return (+n || 0).toLocaleString("en-US"); }
  /* Book-title capitals for a heading, the same rules as title_case() in
     dd_dash.py: small words (a, an, the, and, but, or, nor, for, as, at, by,
     in, of, off, on, per, to, via, vs.) stay lowercase unless they open or
     close the title; words with capitals past their first letter (FEMA,
     DeKalb) are kept; an all-capitals name is lowered first. */
  var TC_MINOR = { a: 1, an: 1, the: 1, and: 1, but: 1, or: 1, nor: 1, "for": 1, as: 1, at: 1, by: 1, "in": 1, of: 1, off: 1, on: 1, per: 1, to: 1, via: 1, vs: 1, "vs.": 1, "v.": 1 };
  var TC_KEEP = { "covid-19": "COVID-19", covid: "COVID", czu: "CZU", "u.s.": "U.S.", fema: "FEMA", ii: "II", iii: "III", iv: "IV", dc: "DC", "d.c.": "D.C." };
  function titleCase(text) {
    text = String(text == null ? "" : text).trim();
    if (!text) { return text; }
    var caps = text === text.toUpperCase() && text !== text.toLowerCase() && (/\s/.test(text) || text.length > 4);
    var parts = text.split(/(\s+)/);
    var idx = [];
    parts.forEach(function (p, i) { if (p && !/^\s+$/.test(p)) { idx.push(i); } });
    var start = true;
    idx.forEach(function (i, n) {
      var m = /^([(\["'\u201c\u2018]*)(.*?)([)\]"'\u201d\u2019.,;:!?]*)$/.exec(parts[i]);
      var lead = m[1], core = m[2], trail = m[3];
      if (!core) { start = start || /[:|\u2014?!]$/.test(parts[i]); return; }
      if (caps) { core = TC_KEEP[core.toLowerCase()] || core.toLowerCase(); }
      var pieces = core.split(/([\-\/])/), last = n === idx.length - 1;
      parts[i] = lead + pieces.map(function (pc, k) {
        if (pc === "-" || pc === "/" || !pc) { return pc; }
        if (/[A-Z]/.test(pc.slice(1)) || !/^[A-Za-z]/.test(pc)) { return pc; }
        if (TC_MINOR[pc.toLowerCase()] && !((start && k === 0) || (last && k === pieces.length - 1))) { return pc.toLowerCase(); }
        return pc.charAt(0).toUpperCase() + pc.slice(1);
      }).join("") + trail;
      start = /[:|\u2014?!]$/.test(trail) || parts[i] === "\u2014" || parts[i] === "|";
    });
    return parts.join("");
  }
  function money(n, full) {
    n = +n || 0;
    if (full) { return "$" + Math.round(n).toLocaleString("en-US"); }
    if (n >= 1e9) { return "$" + (n / 1e9).toFixed(1) + "B"; }
    if (n >= 1e6) { return "$" + (n / 1e6).toFixed(1) + "M"; }
    if (n >= 1e4) { return "$" + Math.round(n / 1e3) + "K"; }
    return "$" + Math.round(n).toLocaleString("en-US");
  }
  function plural(n, one, many) { return num(n) + " " + (n === 1 ? one : (many || one + "s")); }
  function qp(k) { try { return new URLSearchParams(location.search).get(k); } catch (e) { return null; } }
  function day(iso) { var p = String(iso || "").slice(0, 10).split("-"); return p.length === 3 ? new Date(+p[0], +p[1] - 1, +p[2]) : null; }
  function fmt(iso, opt) { var d = day(iso); return d ? d.toLocaleDateString("en-US", opt || { month: "short", day: "numeric", year: "numeric" }) : ""; }
  function daysBetween(a, b) { var x = day(a), y = day(b); return x && y ? Math.round((y - x) / 864e5) : null; }
  function slugify(v) {
    v = String(v || "").toLowerCase().replace(/&/g, "and").replace(/[.,]/g, "");
    v = v.replace(/[^\w\s\/-]/g, "").replace(/[\s\/]+/g, "-").replace(/^-+|-+$/g, "");
    return v.replace(/-+/g, "-");
  }
  function getJSON(url) {
    return fetch(url, { cache: "no-cache" }).then(function (r) { if (!r.ok) { throw new Error("HTTP " + r.status); } return r.json(); });
  }
  function say(text) { if (statusLine) { statusLine.textContent = text; } }
  function listMore(names, max) {
    if (names.length <= max) { return listText(names); }
    return names.slice(0, max).join(", ") + " and " + (names.length - max) + " more";
  }
  function listText(names) {
    if (names.length <= 1) { return names.join(""); }
    if (names.length === 2) { return names[0] + " and " + names[1]; }
    return names.slice(0, -1).join(", ") + " and " + names[names.length - 1];
  }

  /* County names in the money files come in three spellings ("Roanoke,
     City of", "Roanoke (County)", "Roanoke (city)" or just "Roanoke"). Each
     is turned into (base name, kind) and matched to a county code through the
     state's own list of jurisdictions in its declaration index. */
  var SUFFIX = /\s+(county|parish|borough|census area|municipio|municipality|city and borough|island|district)$/i;
  function parseKey(key) {
    var k = String(key || "").trim(), kind = null, m;
    if ((m = k.match(/^(.*),\s*city of$/i))) { return [m[1].trim().toLowerCase(), "city"]; }
    if ((m = k.match(/^(.*)\((city|county|parish|borough|municipio|municipality|census area)\)\s*$/i))) {
      return [m[1].trim().toLowerCase(), m[2].toLowerCase() === "city" ? "city" : "county"];
    }
    if (SUFFIX.test(k)) { return [k.replace(SUFFIX, "").trim().toLowerCase(), "county"]; }
    if (/\s+city$/i.test(k)) { return [k.replace(/\s+city$/i, "").trim().toLowerCase(), "city"]; }
    return [k.toLowerCase(), kind];
  }
  function resolver(jurisdictions) {
    var by = {};
    (jurisdictions || []).forEach(function (j) {
      var kind = /city/i.test(j.type || "") ? "city" : "county";
      by[baseName(j) + "|" + kind] = j;
    });
    return function (keys) {
      /* keys: every key in one file for this state; returns {key: jurisdiction} */
      var parsed = {}, explicit = {};
      keys.forEach(function (k) { var p = parseKey(k); parsed[k] = p; if (p[1]) { explicit[p[0] + "|" + p[1]] = 1; } });
      var out = {};
      keys.forEach(function (k) {
        var p = parsed[k], j = null;
        if (p[1]) { j = by[p[0] + "|" + p[1]]; }
        else {
          /* a bare name: if the file also spells out one kind, this is the other */
          if (explicit[p[0] + "|county"]) { j = by[p[0] + "|city"]; }
          else if (explicit[p[0] + "|city"]) { j = by[p[0] + "|county"]; }
          else { j = by[p[0] + "|county"] || by[p[0] + "|city"]; }
        }
        if (j) { out[k] = j; }
      });
      return out;
    };
  }
  /* A jurisdiction's name without its county word. Since OpenFEMA's rename
     on 2026-12-12 an index can carry "Albemarle County" where it used to
     carry "Albemarle", with "County" as the type either way. City names are
     left whole ("Carson City"). */
  function baseName(j) {
    var n = String(j.name || "").trim();
    if (!/city/i.test(j.type || "")) { n = n.replace(SUFFIX, ""); }
    return n.trim().toLowerCase();
  }
  function displayName(j) {
    if (/city/i.test(j.type || "")) { return j.name + " (city)"; }
    return SUFFIX.test(j.name || "") ? j.name : j.name + " " + (j.type || "County");
  }
  var LINKS = null;
  function placeLink(st, j) {
    if (!LINKS) {
      LINKS = {};
      (window.LOCALITY_INDEX || []).forEach(function (r) { LINKS[r[1] + "|" + String(r[0]).toLowerCase()] = "/" + r[3]; });
    }
    return LINKS[st + "|" + displayName(j).toLowerCase()] || null;
  }

  /* ---------------------------------------------------------------- data */
  var EVENTS = [];
  function findEvent(id) { for (var i = 0; i < EVENTS.length; i++) { if (String(EVENTS[i].id) === String(id)) { return EVENTS[i]; } } return null; }

  function start() {
    say("Loading the storm record.");
    getJSON("/events.json").then(function (ev) {
      EVENTS = Array.isArray(ev) ? ev : [];
      var id = qp("event");
      var e = id ? findEvent(id) : null;
      if (e) { return profile(e); }
      picker(!!id);
    }).then(null, function () {
      app.innerHTML = '<p class="d-empty">The storm record couldn\'t be loaded just now. Please try again, or open a county or state dashboard.</p>';
      say("The storm record couldn't be loaded.");
    });
  }

  function profile(ev) {
    var states = (ev.states || []).filter(function (s) { return STATES[s]; });
    var want = (qp("state") || "").toUpperCase();
    return Promise.all([
      getJSON("/pa-timing.json").then(null, function () { return null; }),
      getJSON("/ia-timing.json").then(null, function () { return null; }),
      getJSON("/hm-timing.json").then(null, function () { return null; }),
      getJSON("/tools/library/catalog.json").then(null, function () { return null; })
    ]).then(function (res) {
      var PT = res[0], IAT = res[1], HMT = res[2];
      GUIDES = res[3] && res[3].guides ? res[3] : null;
      var dn = {};
      (ev.dns || []).forEach(function (d) { dn[String(d)] = 1; });
      /* money by state, to pick the default state and rank the others */
      var paByState = {};
      states.forEach(function (st) {
        var tot = 0, c = (PT && PT[st]) || {};
        Object.keys(c).forEach(function (k) { Object.keys(c[k] || {}).forEach(function (d) { if (dn[d]) { tot += +((c[k][d] || [])[3] || 0); } }); });
        paByState[st] = tot;
      });
      var st = states.indexOf(want) >= 0 ? want : states.slice().sort(function (a, b) { return paByState[b] - paByState[a] || a.localeCompare(b); })[0];
      if (!st) { app.innerHTML = '<p class="d-empty">This event has no state record to show.</p>'; return; }
      return getJSON("/data/decl-index/" + st + ".json").then(function (idx) {
        render(ev, st, states, paByState, idx, PT, IAT, HMT, dn);
      }, function () {
        app.innerHTML = '<p class="d-empty">The declaration record for ' + esc(STATES[st]) + ' couldn\'t be loaded just now.</p>';
      });
    });
  }

  function collect(st, idx, PT, IAT, HMT, dn) {
    var juris = (idx && idx.jurisdictions) || [];
    var resolve = resolver(juris);
    var byFips = {};
    function rec(j) {
      if (!byFips[j.fips]) { byFips[j.fips] = { j: j, pa: 0, first: null, last: null, cats: {}, reg: 0, app: 0, ihp: 0, hm: 0, hmn: 0, designated: false, decls: [] }; }
      return byFips[j.fips];
    }
    var statewide = 0;
    var p = (PT && PT[st]) || {};
    var pm = resolve(Object.keys(p));
    Object.keys(p).forEach(function (k) {
      Object.keys(p[k] || {}).forEach(function (d) {
        if (!dn[d]) { return; }
        var a = p[k][d] || [];
        if (!pm[k]) { statewide += +a[3] || 0; return; }
        var r = rec(pm[k]);
        r.pa += +a[3] || 0;
        if (a[1] && (!r.first || a[1] < r.first)) { r.first = a[1]; r.firstDecl = d; }
        if (a[2] && (!r.last || a[2] > r.last)) { r.last = a[2]; }
        var cat = String(a[4] || "").charAt(0);
        if (cat) { r.cats[cat] = (r.cats[cat] || 0) + (+a[3] || 0); }
      });
    });
    var ia = (IAT && IAT[st]) || {};
    var im = resolve(Object.keys(ia));
    Object.keys(ia).forEach(function (k) {
      Object.keys(ia[k] || {}).forEach(function (d) {
        if (!dn[d] || !im[k]) { return; }
        var a = ia[k][d] || [], r = rec(im[k]);
        r.reg += +a[0] || 0; r.app += +a[1] || 0; r.ihp += +a[2] || 0;
      });
    });
    var hm = (HMT && HMT[st]) || {};
    var hmm = resolve(Object.keys(hm));
    Object.keys(hm).forEach(function (k) {
      Object.keys(hm[k] || {}).forEach(function (d) {
        if (!dn[d] || !hmm[k]) { return; }
        var a = hm[k][d] || [], r = rec(hmm[k]);
        r.hm += +a[0] || 0; r.hmn += +a[1] || 0;
      });
    });
    var decls = ((idx && idx.declarations) || []).filter(function (d) { return dn[String(d.number)]; });
    var jByFips = {};
    juris.forEach(function (j) { jByFips[j.fips] = j; });
    decls.forEach(function (d) {
      (d.fips || []).forEach(function (f) {
        var j = jByFips[f];
        if (!j) { return; }
        var r = rec(j);
        r.decls.push(d.id);
        if (d.type === "DR") { r.designated = true; }
      });
    });
    return { byFips: byFips, decls: decls.sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); }), statewide: statewide };
  }

  /* ---------------------------------------------------------------- render */
  function render(ev, st, states, paByState, idx, PT, IAT, HMT, dn) {
    var C = collect(st, idx, PT, IAT, HMT, dn);
    var rows = Object.keys(C.byFips).map(function (f) { return C.byFips[f]; });
    var drs = C.decls.filter(function (d) { return d.type === "DR"; });
    var main = drs[0] || C.decls[0] || null;
    var declared = main ? main.date : null;
    var stateName = STATES[st];
    var paTotal = rows.reduce(function (s, r) { return s + r.pa; }, 0) + C.statewide;
    var paRows = rows.filter(function (r) { return r.pa > 0; }).sort(function (a, b) { return b.pa - a.pa; });
    var hh = rows.reduce(function (s, r) { return s + r.app; }, 0);
    var ihp = rows.reduce(function (s, r) { return s + r.ihp; }, 0);
    var reg = rows.reduce(function (s, r) { return s + r.reg; }, 0);
    var hmTotal = rows.reduce(function (s, r) { return s + r.hm; }, 0);
    var designated = rows.filter(function (r) { return r.designated; });
    var waiting = designated.filter(function (r) { return !(r.pa > 0); });
    var firsts = rows.filter(function (r) { return r.first; }).sort(function (a, b) { return a.first.localeCompare(b.first); });
    var lastObl = rows.reduce(function (m, r) { return r.last && (!m || r.last > m.last) ? r : m; }, null);
    var name = titleCase(ev.n || (main ? main.title : "Disaster"));
    document.title = "Disaster Data | " + name + " in " + stateName;

    var h = [];
    /* top */
    var mainLabel = main ? TYPE_LONG[main.type] + " " + main.id + "-" + st : "";
    h.push('<nav class="d-crumbs" aria-label="Breadcrumb"><ol><li><a href="/">Disaster Data</a></li><li aria-hidden="true">/</li>' +
      '<li><a href="/disaster.html">Disasters</a></li><li aria-hidden="true">/</li><li aria-current="page">' + esc(name) + ' in ' + esc(stateName) + '</li></ol></nav>');
    var topPlace = paRows[0] || designated[0] || null;
    var topLink = topPlace ? placeLink(st, topPlace.j) : null;
    h.push('<nav aria-label="Dashboard level"><ul class="d-levels">' +
      '<li><a class="d-lv" href="/states/' + slugify(stateName) + '.html">' + ICON.grid + '<b>Region</b><span>' + esc(stateName) + '</span></a></li>' +
      (topLink ? '<li><a class="d-lv" href="' + esc(topLink) + '">' + ICON.pin + '<b>County</b><span>' + esc(displayName(topPlace.j)) + '</span></a></li>'
        : '<li><span class="d-lv d-none">' + ICON.pin + '<b>County</b><span>Pick one below</span></span></li>') +
      '<li><span class="d-lv" aria-current="page">' + ICON.waves + '<b>Storm</b><span>' + esc(name) + '</span></span></li></ul></nav>');
    var lede = main
      ? esc(mainLabel) + ", declared " + esc(fmt(main.date)) + " for " + plural(designated.length, "county or city", "counties and cities") + " in " + esc(stateName) + "." +
        (main.begin ? " Incident period " + esc(fmt(main.begin)) + (main.end ? " to " + esc(fmt(main.end)) : ", still open") + "." : "")
      : "Declarations for this event in " + esc(stateName) + ".";
    h.push('<div class="d-title"><div class="d-title-main"><span class="d-kind">Storm</span><h1 class="d-h1">' + esc(name) + ' in ' + esc(stateName) + '</h1>' +
      '<p class="d-lede">' + lede + '</p></div><div class="d-actions">' +
      '<button type="button" class="d-btn" data-print>' + ICON.print + 'Print a briefing</button>' +
      '<a class="d-btn2" href="#cite">Cite</a><a class="d-btn2" href="#funding">Download data</a><a class="d-btn2" href="/about.html#api">API</a></div></div>');
    if (states.length > 1) {
      h.push('<nav aria-label="Other states in this event"><p class="d-meta" style="margin-bottom:6px">' + esc(name) + ' in ' + plural(states.length, "state") + '</p><ul class="d-nearby">' +
        states.slice().sort(function (a, b) { return STATES[a].localeCompare(STATES[b]); }).map(function (s2) {
          return s2 === st ? '<li><span class="d-lv" aria-current="page" style="min-height:44px">' + esc(STATES[s2]) + '</span></li>'
            : '<li><a href="/disaster.html?event=' + encodeURIComponent(ev.id) + '&amp;state=' + s2 + '">' + esc(STATES[s2]) + (paByState[s2] ? ', ' + money(paByState[s2]) : '') + '</a></li>';
        }).join("") + '</ul></nav>');
    }

    /* status */
    var banner;
    if (paTotal > 0) {
      banner = money(paTotal) + " in Public Assistance is committed in " + stateName + (paRows.length ? " across " + plural(paRows.length, "county or city", "counties and cities") : "") + "." +
        (waiting.length ? " " + plural(waiting.length, "designated place has", "designated places have") + " none on file yet." : "");
    } else if (main) {
      banner = "No Public Assistance is on file yet for " + stateName + ". It usually starts weeks to months after a declaration.";
    } else {
      banner = "No federal money is on file for this event in " + stateName + ".";
    }
    var statusRows = [];
    statusRows.push(row("decl", "Declarations", "FEMA", C.decls.length ? C.decls.map(function (d) { return d.id; }).join(" and ") : "None", C.decls.map(function (d) {
      return TYPE_LONG[d.type] + " " + d.id + ", " + fmt(d.date) + (d.programs && d.programs.length ? " (" + d.programs.map(function (p) { return PROGRAMS[p] || p; }).join(", ") + ")" : "");
    }).join(". ") + "."));
    statusRows.push(row("money", "Public Assistance", "OpenFEMA", paTotal ? money(paTotal) + " committed" : "None yet",
      lastObl && lastObl.last ? "Latest obligation " + fmt(lastObl.last) + ", " + displayName(lastObl.j) + "." + (C.statewide ? " Includes " + money(C.statewide) + " to statewide applicants." : "") : "Obligations post weeks to months after a declaration."));
    statusRows.push(row("people", "Individual Assistance", "OpenFEMA", ihp ? money(ihp) + " approved" : (reg ? "None approved" : "None on file"),
      reg ? "For " + plural(hh, "household") + ", from " + plural(reg, "registration") + "." : "Only where FEMA designated Individual Assistance."));
    if (firsts.length && declared) {
      var f0 = firsts[0], dd0 = daysBetween(declared, f0.first);
      var close = firsts.slice(1).filter(function (r) { return daysBetween(f0.first, r.first) <= 14; }).map(function (r) { return displayName(r.j); });
      statusRows.push(row("clock", "First money", "OpenFEMA", dd0 != null ? "Day " + num(dd0) : fmt(f0.first),
        displayName(f0.j) + ", " + fmt(f0.first) + "." + (close.length ? " " + listText(close.slice(0, 2)) + " followed within two weeks." : "")));
    }
    if (paRows.length > 1 && paTotal > 0) {
      var share = Math.round(paRows[0].pa * 100 / paTotal);
      statusRows.push(row("share", "Biggest share", "OpenFEMA", share + "% in " + displayName(paRows[0].j), money(paRows[0].pa) + " of " + money(paTotal) + "."));
    }
    if (designated.length) {
      statusRows.push(row("wait", "Still waiting", "OpenFEMA", waiting.length ? plural(waiting.length, "place") : "None",
        waiting.length ? listMore(waiting.map(function (r) { return displayName(r.j); }), 4) + ": designated, with no Public Assistance on file yet."
          : "Every designated county or city has Public Assistance on file.", waiting.length > 0));
    }
    statusRows.push(row("mitig", "Hazard mitigation", "OpenFEMA", hmTotal ? money(hmTotal) : "None on file",
      hmTotal ? "Hazard Mitigation Grant Program money tied to this event, by county." : "Mitigation grants often post a year or more after the disaster."));

    h.push('<section class="d-sec" aria-labelledby="now-h"><div class="d-shead"><div class="d-hrow"><h2 id="now-h" class="d-h2">Where Recovery Stands</h2>' +
      '<span class="d-tag d-tag-real">OpenFEMA data</span></div><p class="d-meta">Rebuilt weekly from OpenFEMA. Obligated money is committed to the state and may not be paid out yet.</p></div>' +
      '<div class="d-banner"><p class="d-status">' + esc(banner) + '</p></div>' +
      '<div class="d-gnow"><div class="d-card d-mapcard"><div class="d-shead"><h3 class="d-h3">Counties and Cities</h3><span class="d-meta">Select a measure and a place</span></div>' +
      '<fieldset class="d-layers"><legend>Shade by</legend><div class="d-seg">' +
      '<input type="radio" class="d-rad" name="shade" id="sh-money" value="money" checked><label class="d-rchip" for="sh-money">Money committed</label>' +
      '<input type="radio" class="d-rad" name="shade" id="sh-hh" value="hh"><label class="d-rchip" for="sh-hh">Households approved</label></div></fieldset>' +
      '<div class="d-map" id="s-map" role="region" aria-label="Map of the counties and cities in ' + esc(stateName) + ', shaded by the selected measure. The same numbers are in the funding table below."></div>' +
      '<ul class="d-key" id="s-key" aria-label="Map key"></ul>' +
      '<div class="d-search"><label for="s-pick" class="d-lab" style="font-weight:600;color:#1d1813">County or city</label>' +
      '<select id="s-pick" style="min-height:44px;min-width:240px;border:1px solid #5f574b;border-radius:10px;background:#fff;font:16px \'Public Sans\',system-ui,sans-serif;padding:0 10px">' +
      rows.slice().sort(function (a, b) { return displayName(a.j).localeCompare(displayName(b.j)); }).map(function (r) {
        return '<option value="' + esc(r.j.fips) + '"' + (topPlace && r === topPlace ? " selected" : "") + '>' + esc(displayName(r.j)) + '</option>';
      }).join("") + '</select></div><div id="s-detail"></div></div>' +
      '<div class="d-card"><div class="d-shead"><h3 class="d-h3">Recovery Status</h3><span class="d-meta">' + plural(statusRows.length, "measure") + '</span></div><ul class="d-rows">' + statusRows.join("") + '</ul></div></div></section>');

    var gs = guidesSection(main, C.decls);
    if (gs) { h.push(gs); }

    /* timeline */
    var tl = [];
    if (main && main.begin) { tl.push(["waves", "", main.begin, "Incident period begins", main.end ? "Runs " + fmt(main.begin) + " to " + fmt(main.end) + "." : "The incident period is still open."]); }
    C.decls.forEach(function (d) {
      tl.push([d.type === "DR" ? "flag" : "shield", "", d.date, (TYPE_LONG[d.type] || "Declaration") + " " + d.id,
        plural((d.fips || []).length, "county or city", "counties and cities") + " designated" + (d.programs && d.programs.length ? ", with " + d.programs.map(function (p) { return PROGRAMS[p] || p; }).join(", ") : "") + "."]);
    });
    if (firsts.length) { tl.push(["money", "d-money", firsts[0].first, "First federal money", displayName(firsts[0].j) + " received the first Public Assistance obligation in " + stateName + "."]); }
    if (lastObl && lastObl.last && (!firsts.length || lastObl.last !== firsts[0].first)) { tl.push(["clock", "", lastObl.last, "Latest obligation on file", displayName(lastObl.j) + ". " + money(paTotal) + " committed in " + stateName + " so far."]); }
    tl.sort(function (a, b) { return String(a[2]).localeCompare(String(b[2])); });
    h.push('<section class="d-sec" aria-labelledby="tl-h"><div class="d-shead"><h2 id="tl-h" class="d-h2">From Incident to Money</h2><p class="d-meta">Dates from FEMA and OpenFEMA</p></div>' +
      '<div class="d-card"><ol class="d-tl">' + tl.map(function (t) {
        var dd = declared ? daysBetween(declared, t[2]) : null;
        var rel = dd == null ? "" : dd === 0 ? "Declaration day" : dd > 0 ? "Day " + num(dd) : Math.abs(dd) + (Math.abs(dd) === 1 ? " day before" : " days before");
        return '<li class="d-tli"><div class="d-td"><p style="margin:0;font-weight:700;letter-spacing:.5px">' + esc(fmt(t[2], { month: "short", day: "numeric" }).toUpperCase()) + '</p><p class="d-meta">' + esc(day(t[2]) ? day(t[2]).getFullYear() : "") + (rel ? ", " + esc(rel) : "") + '</p></div>' +
          '<span class="d-tnode ' + t[1] + '">' + ICON[t[0]] + '</span><div style="min-width:0"><p class="d-tdate">' + esc(fmt(t[2])) + (rel ? " / " + esc(rel) : "") + '</p>' +
          '<p style="margin:0;font-weight:700;font-size:18px">' + esc(t[3]) + '</p><p class="d-txt" style="color:#5f574b">' + esc(t[4]) + '</p></div></li>';
      }).join("") + '</ol></div></section>');

    /* money */
    var mx = paRows.length ? paRows[0].pa : 1;
    var pab = paRows.slice(0, 15).map(function (r) { return [displayName(r.j), money(r.pa), r.pa * 100 / mx]; });
    var hhRows = rows.filter(function (r) { return r.reg > 0; }).sort(function (a, b) { return b.reg - a.reg; });
    var hmx = hhRows.length ? hhRows[0].reg : 1;
    var hhb = hhRows.slice(0, 15).map(function (r) { return [displayName(r.j), num(r.reg), r.reg * 100 / hmx]; });
    var tableRows = rows.slice().sort(function (a, b) {
      if (!!a.first !== !!b.first) { return a.first ? -1 : 1; }
      if (a.first && b.first && a.first !== b.first) { return a.first.localeCompare(b.first); }
      return displayName(a.j).localeCompare(displayName(b.j));
    });
    var gantt = ganttSvg(firsts, declared);
    h.push('<details class="d-sx" id="money" open><summary class="d-sum"><h2 class="d-h2">Recovery Money</h2><span class="d-sub">' +
      esc(money(paTotal) + " in Public Assistance" + (ihp ? ", " + money(ihp) + " to households" : "") + (hmTotal ? " and " + money(hmTotal) + " for mitigation" : "")) +
      '</span><span class="d-chev">' + ICON.chev + '</span></summary><div class="d-sxb">' +
      '<div class="d-g2"><div class="d-card" style="display:flex;flex-direction:column;gap:10px"><h3 class="d-h3">Public Assistance by County</h3>' +
      (pab.length ? bars(pab, "Public Assistance by county") : '<p class="d-empty">None on file yet.</p>') +
      (paRows.length > 15 ? '<p class="d-meta">The top 15 of ' + num(paRows.length) + '. Every place is in the table below.</p>' : '') + '</div>' +
      '<div class="d-card" style="display:flex;flex-direction:column;gap:10px"><h3 class="d-h3">Households Who Applied for Help</h3>' +
      (hhb.length ? bars(hhb, "Individual Assistance registrations by county", "#2f6f9f") : '<p class="d-empty">No Individual Assistance registrations on file for this event in ' + esc(stateName) + '.</p>') + '</div></div>' +
      (gantt ? '<div class="d-card" style="display:flex;flex-direction:column;gap:10px"><h3 class="d-h3">When the Money Started</h3>' +
        '<p class="d-meta">Days from the declaration to each place\'s first obligation (the dot), with the bar running to the latest obligation on file.</p>' + gantt + '</div>' : '') +
      '<div class="d-card" id="funding"><div class="d-shead"><h3 class="d-h3">Funding by County or City</h3>' +
      '<button type="button" class="d-btn2" id="s-csv">Download CSV</button></div>' +
      '<div class="d-tscroll" style="margin-top:8px"><table class="d-t" style="min-width:860px"><caption class="d-sr">Funding by County or City for ' + esc(name) + ' in ' + esc(stateName) + '</caption><thead><tr>' +
      '<th scope="col" style="width:18%">County or city</th><th scope="col" style="width:12%">First money</th><th scope="col" class="d-r" style="width:7%">Days</th>' +
      '<th scope="col" style="width:12%">Latest obligation</th><th scope="col" class="d-r" style="width:13%">Public Assistance</th>' +
      '<th scope="col" style="width:14%">Top category</th><th scope="col" class="d-r" style="width:11%">Households approved</th><th scope="col" class="d-r" style="width:13%">Individual Assistance</th></tr></thead><tbody>' +
      tableRows.map(function (r) {
        var link = placeLink(st, r.j), dd = r.first && declared ? daysBetween(declared, r.first) : null;
        var cat = Object.keys(r.cats).sort(function (a, b) { return r.cats[b] - r.cats[a]; })[0];
        return '<tr data-f="' + esc(r.j.fips) + '"><th scope="row">' + (link ? '<a href="' + esc(link) + '">' + esc(displayName(r.j)) + '</a>' : esc(displayName(r.j))) + '</th>' +
          '<td>' + (r.first ? esc(fmt(r.first)) : (r.designated ? "None yet" : "<br>")) + '</td><td class="d-r">' + (dd != null ? num(dd) : "<br>") + '</td>' +
          '<td>' + (r.last ? esc(fmt(r.last)) : "<br>") + '</td><td class="d-r">' + (r.pa ? money(r.pa, true) : "$0") + '</td>' +
          '<td>' + (cat ? esc(CAT_WORDS[cat] || cat) : "<br>") + '</td><td class="d-r">' + (r.reg ? num(r.app) : "<br>") + '</td><td class="d-r">' + (r.ihp ? money(r.ihp, true) : "<br>") + '</td></tr>';
      }).join("") + '</tbody><tfoot><tr><th scope="row">All places' + (C.statewide ? ", plus statewide" : "") + '</th><td><br></td><td><br></td><td><br></td>' +
      '<td class="d-r">' + money(paTotal, true) + '</td><td><br></td><td class="d-r">' + num(hh) + '</td><td class="d-r">' + money(ihp, true) + '</td></tr></tfoot></table></div>' +
      '<p class="d-meta" style="margin-top:8px">Public Assistance is the federal share obligated, from OpenFEMA\'s grant award activity. Individual Assistance is the Individuals and Households Program from OpenFEMA\'s Housing Assistance data. A place shows "None yet" when it is designated for a major disaster but has no obligation on file.</p></div>' +
      '</div></details>');

    /* sources */
    h.push('<details class="d-sx" id="sources" open data-pc="1"><summary class="d-sum"><h2 class="d-h2">Data and Sources</h2><span class="d-sub">OpenFEMA, rebuilt weekly</span><span class="d-chev">' + ICON.chev + '</span></summary><div class="d-sxb">' +
      '<div class="d-tscroll"><table class="d-t" style="min-width:560px"><caption class="d-sr">Data Sources for This Page</caption><thead><tr><th scope="col" style="width:38%">Source</th><th scope="col" style="width:38%">What it adds</th><th scope="col" style="width:24%">How often</th></tr></thead><tbody>' +
      '<tr><th scope="row">OpenFEMA Disaster Declarations Summaries</th><td>Declarations, incident periods, programs and designated places</td><td>Weekly</td></tr>' +
      '<tr><th scope="row">OpenFEMA Public Assistance award activities</th><td>Obligations by county and date</td><td>Weekly</td></tr>' +
      '<tr><th scope="row">OpenFEMA Housing Assistance (owners and renters)</th><td>Registrations, approvals and dollars</td><td>Weekly</td></tr>' +
      '<tr><th scope="row">OpenFEMA Hazard Mitigation Assistance projects</th><td>Hazard Mitigation Grant Program money</td><td>Weekly</td></tr>' +
      '</tbody></table></div>' +
      '<section class="d-card" id="cite" aria-labelledby="cite-h" style="display:flex;flex-direction:column;gap:8px"><h3 id="cite-h" class="d-h3">Cite This Page</h3>' +
      '<p class="d-txt">Disaster Data. (' + new Date().getFullYear() + '). <i>' + esc(name) + ' in ' + esc(stateName) + ': declarations and federal aid</i>. DisasterData.IO. ' +
      esc(location.origin + "/disaster.html?event=" + encodeURIComponent(ev.id) + "&state=" + st) + '</p><p class="d-meta">Accessed ' + esc(new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })) +
      '. Uses OpenFEMA data but is not endorsed by or affiliated with FEMA.</p></section></div></details>');

    app.innerHTML = h.join("");
    if (window.matchMedia && window.matchMedia("(max-width: 640px)").matches) {
      var pcs = app.querySelectorAll("details[data-pc]");
      for (var k = 0; k < pcs.length; k++) { pcs[k].open = false; }
    }
    say(banner);
    scrollRegions(app);
    wire(st, rows, paTotal, declared);
  }

  var ICON = (function () {
    function s(p) { return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + p + '</svg>'; }
    return {
      grid: s('<rect x="4" y="4" width="7" height="7" rx="1.5"></rect><rect x="13" y="4" width="7" height="7" rx="1.5"></rect><rect x="4" y="13" width="7" height="7" rx="1.5"></rect><rect x="13" y="13" width="7" height="7" rx="1.5"></rect>'),
      pin: s('<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"></path><circle cx="12" cy="9.5" r="2.5"></circle>'),
      waves: s('<path d="M3 9c2 0 2-2 4.5-2S10 9 12 9s2-2 4.5-2S19 9 21 9M3 15c2 0 2-2 4.5-2s2.5 2 4.5 2 2-2 4.5-2 2.5 2 4.5 2"></path>'),
      flag: s('<path d="M5 21V4M5 4h11l-2 4 2 4H5"></path>'),
      shield: s('<path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z"></path>'),
      money: s('<rect x="3" y="6" width="18" height="12" rx="2"></rect><circle cx="12" cy="12" r="2.5"></circle>'),
      clock: s('<circle cx="12" cy="12" r="9"></circle><path d="M12 7.5V12l3 2"></path>'),
      print: s('<path d="M7 9V4h10v5M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2"></path><rect x="7" y="14" width="10" height="6" rx="1"></rect>'),
      chev: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#1d1813" stroke-width="2" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M6 9l6 6 6-6"></path></svg>'
    };
  })();

  var ROWICON = {
    decl: '<rect x="6" y="6" width="12" height="12" transform="rotate(45 12 12)" fill="#c85c2e"></rect>',
    money: '<rect x="3" y="3" width="18" height="18" rx="4" fill="#004c53"></rect><path d="M14.6 9.2c-.4-.8-1.4-1.4-2.6-1.4-1.5 0-2.5.8-2.5 1.9s1 1.7 2.5 2 2.5.9 2.5 2-1 2-2.5 2c-1.2 0-2.2-.6-2.6-1.5M12 6.5v11" fill="none" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round"></path>',
    people: '<circle cx="9" cy="8" r="3.5" fill="#2f6f9f"></circle><path d="M2.5 20c.6-3.6 3.2-6 6.5-6s5.9 2.4 6.5 6z" fill="#2f6f9f"></path><circle cx="17" cy="9" r="2.6" fill="#8cc3bc"></circle><path d="M15.5 13.6c3 .2 5.3 2.6 5.8 6.4h-4.6" fill="#8cc3bc"></path>',
    clock: '<circle cx="12" cy="12" r="9" fill="#ffffff" stroke="#004c53" stroke-width="2"></circle><path d="M12 7.5V12l3 2" stroke="#004c53" stroke-width="2" stroke-linecap="round" fill="none"></path>',
    share: '<circle cx="12" cy="12" r="9" fill="#e3efee"></circle><path d="M12 3a9 9 0 0 1 8.2 5.3L12 12z" fill="#004c53"></path>',
    wait: '<circle cx="12" cy="12" r="9" fill="none" stroke="#9a4119" stroke-width="2" stroke-dasharray="3 3"></circle><path d="M12 8v5" stroke="#9a4119" stroke-width="2.2" stroke-linecap="round"></path><circle cx="12" cy="16.5" r="1.3" fill="#9a4119"></circle>',
    mitig: '<path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z" fill="#e3efee" stroke="#004c53" stroke-width="1.8"></path><path d="M8.5 12l2.5 2.5 4.5-5" fill="none" stroke="#004c53" stroke-width="2" stroke-linecap="round"></path>'
  };

  /* Which FEMA program and policy guide edition applies, by declaration date.
     Base editions only; the catalog lives in /tools/library/catalog.json. */
  function guidesSection(main, decls) {
    if (!GUIDES || !main || !main.date) { return ""; }
    var date = String(main.date).slice(0, 10), have = {};
    /* Fire management declarations follow the FMAG guide, even though FEMA lists PA as their program. */
    decls.forEach(function (d) { if (d.type === "FM") { have.FM = 1; return; } (d.programs || []).forEach(function (p) { have[p === "IH" ? "IA" : p] = 1; }); });
    var items = ["PA", "IA", "HM", "FM"].filter(function (code) { return have[code] && GUIDES.programs[code]; }).map(function (code) {
      var prog = GUIDES.programs[code], g = null;
      GUIDES.guides.forEach(function (x) { if (x.program === code && !x.superseded && date >= x.from && (!x.to || date <= x.to)) { g = x; } });
      var title, text, href, cta, ext;
      if (g) {
        title = g.title; text = g.covers + (g.note ? " " + g.note : "");
        href = g.file ? "/tools/library/" + g.file : g.url; ext = !g.file;
        cta = g.file ? "Open the PDF" : "Open on FEMA.gov";
      } else {
        title = prog.before.label; text = prog.before.text; href = prog.before.url; ext = true; cta = href ? "Open on FEMA.gov" : "";
      }
      return '<li class="d-row"><svg class="d-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + ROWICON.decl + '</svg><div class="d-rb">' +
        '<div class="d-rt"><span class="d-lab">' + esc(prog.name) + '</span><span class="d-meta">FEMA</span></div>' +
        '<p class="d-val">' + esc(title) + '</p><p class="d-txt">' + esc(text) + (href ? ' <a href="' + esc(href) + '"' + (ext ? ' rel="noopener"' : '') + '>' + esc(cta) + '</a>' : '') + '</p></div></li>';
    });
    if (!items.length) { return ""; }
    return '<section class="d-sec" aria-labelledby="guides-h"><div class="d-shead"><div class="d-hrow"><h2 id="guides-h" class="d-h2">Policy Guides That Apply</h2>' +
      '<span class="d-tag d-tag-real">FEMA guides</span></div><p class="d-meta">Based on the declaration date, ' + esc(fmt(date)) +
      '. Supplemental policies, disaster-specific waivers and award terms can also apply.</p></div>' +
      '<div class="d-card"><ul class="d-rows">' + items.join("") + '</ul><p class="d-meta" style="margin-top:8px">Every edition, with the dates each covers, is in the <a href="/tools/library/">FEMA Policy Guide Library</a>.</p></div></section>';
  }
  function row(icon, label, src, value, text, hot) {
    return '<li class="d-row"><svg class="d-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + ROWICON[icon] + '</svg><div class="d-rb"><div class="d-rt"><span class="d-lab">' + esc(label) + '</span><span class="d-meta">' + esc(src) + '</span></div>' +
      '<p class="d-val' + (hot ? ' d-hot' : '') + '">' + esc(value) + '</p><p class="d-txt">' + esc(text) + '</p></div></li>';
  }
  function bars(items, aria, color) {
    return '<ul class="d-bars" aria-label="' + esc(aria) + '">' + items.map(function (it) {
      return '<li><span class="d-bl"><span>' + esc(it[0]) + '</span><strong class="d-num">' + esc(it[1]) + '</strong></span><span class="d-bb" aria-hidden="true" style="width:' + Math.max(1, Math.min(100, Math.round(it[2]))) + '%' + (color ? ';background:' + color : '') + '"></span></li>';
    }).join("") + '</ul>';
  }
  function ganttSvg(firsts, declared) {
    if (!firsts.length || !declared) { return ""; }
    var list = firsts.slice(0, 20);
    var end = list.reduce(function (m, r) { return r.last && r.last > m ? r.last : m; }, declared);
    var span = Math.max(daysBetween(declared, end) || 1, 30);
    var W = 640, x0 = 210, x1 = W - 14, rowh = 28, top = 30, H = top + list.length * rowh + 8;
    var X = function (iso) { return x0 + Math.max(0, daysBetween(declared, iso)) / span * (x1 - x0); };
    var o = ['<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc("Days from the declaration to each place's first and latest obligation. " + list.map(function (r) { return displayName(r.j) + ", first on day " + daysBetween(declared, r.first); }).join("; ") + ".") + '" style="display:block;width:100%;max-width:760px;height:auto" font-family="Public Sans, Arial, sans-serif">'];
    for (var y = 0; y <= 4; y++) {
      var dd = Math.round(span * y / 4), x = x0 + (x1 - x0) * y / 4;
      o.push('<line x1="' + x + '" y1="' + (top - 8) + '" x2="' + x + '" y2="' + (H - 4) + '" stroke="#e6ddcb"></line><text x="' + x + '" y="' + (top - 14) + '" font-size="12" fill="#5f574b" text-anchor="' + (y === 4 ? "end" : "middle") + '">Day ' + num(dd) + '</text>');
    }
    list.forEach(function (r, i) {
      var cy = top + i * rowh + rowh / 2, a = X(r.first), b = r.last ? X(r.last) : a;
      o.push('<text x="' + (x0 - 46) + '" y="' + (cy + 4) + '" font-size="13" fill="#1d1813" text-anchor="end">' + esc(displayName(r.j)) + '</text>');
      o.push('<text x="' + (x0 - 8) + '" y="' + (cy + 4) + '" font-size="13" font-weight="700" fill="#1d1813" text-anchor="end">' + num(daysBetween(declared, r.first)) + '</text>');
      o.push('<rect x="' + a.toFixed(1) + '" y="' + (cy - 5) + '" width="' + Math.max(b - a, 3).toFixed(1) + '" height="10" rx="3" fill="#8cc3bc"></rect>');
      o.push('<circle cx="' + a.toFixed(1) + '" cy="' + cy + '" r="5.5" fill="#004c53" stroke="#fcfaf3" stroke-width="1.5"></circle>');
    });
    o.push('</svg>');
    return o.join("");
  }

  /* ---------------------------------------------------------------- interaction */
  function wire(st, rows, paTotal, declared) {
    var byFips = {};
    rows.forEach(function (r) { byFips[r.j.fips] = r; });
    var pick = document.getElementById("s-pick"), detail = document.getElementById("s-detail"), key = document.getElementById("s-key");
    var mode = "money";
    var layer = null, map = null;

    function measure(r) { return r ? (mode === "money" ? r.pa : r.app) : 0; }
    function drawKey() {
      var bins = mode === "money" ? MONEY_BINS : HH_BINS;
      key.innerHTML = bins.map(function (b) {
        return '<li><span class="d-sw" style="background:' + (b[2] || "#f3eee3") + '"></span>' + esc(b[1]) + '</li>';
      }).join("") + '<li><span class="d-sw" style="background:#fcfaf3;border:3px solid #1d1813"></span>Selected</li>';
    }
    function showDetail(f) {
      var r = byFips[f];
      if (!r) { detail.innerHTML = ""; return; }
      var link = placeLink(st, r.j), dd = r.first && declared ? daysBetween(declared, r.first) : null;
      var kv = [["Public Assistance", r.pa ? money(r.pa, true) : (r.designated ? "None yet" : "None")],
        ["First obligation", r.first ? fmt(r.first) + (dd != null ? ", day " + num(dd) : "") : "None yet"],
        ["Latest obligation", r.last ? fmt(r.last) : "None"],
        ["Individual Assistance", r.ihp ? money(r.ihp, true) + " for " + plural(r.app, "household") : (r.reg ? "None approved, " + plural(r.reg, "registration") : "None on file")],
        ["Hazard mitigation", r.hm ? money(r.hm, true) : "None on file"]];
      detail.innerHTML = '<section class="d-card" aria-label="' + esc(displayName(r.j)) + '" style="display:flex;flex-direction:column;gap:10px;margin-top:12px;background:#fff">' +
        '<p class="d-lab" style="font-weight:700;letter-spacing:1px;text-transform:uppercase;color:#004c53;margin:0">' + esc(displayName(r.j)) + '</p>' +
        '<span class="d-big">' + (r.pa ? money(r.pa) : "$0") + '</span><dl class="d-kv">' + kv.map(function (p) { return '<div><dt>' + esc(p[0]) + '</dt><dd>' + esc(p[1]) + '</dd></div>'; }).join("") + '</dl>' +
        (link ? '<a class="d-btn" href="' + esc(link) + '">Open the county dashboard</a>' : '') + '</section>';
      var trs = document.querySelectorAll("#funding tr[data-f]");
      for (var i = 0; i < trs.length; i++) { trs[i].className = trs[i].getAttribute("data-f") === f ? "d-sel" : ""; }
      if (layer) { layer.setStyle(style); }
    }
    function style(feat) {
      var r = byFips[feat.properties.fips], v = measure(r), bins = mode === "money" ? MONEY_BINS : HH_BINS;
      var b = v > 0 ? bins.filter(function (x) { return v >= x[0] && x[0] > 0; }).pop() : null;
      var sel = pick && pick.value === feat.properties.fips;
      return { fillColor: b ? b[2] : "#f3eee3", fillOpacity: b ? 0.9 : 0.6, color: sel ? "#1d1813" : (r && r.designated ? "#5f574b" : "#d9cfbb"), weight: sel ? 3.5 : (r && r.designated ? 1.5 : 0.8) };
    }
    if (pick) {
      pick.addEventListener("change", function () { showDetail(pick.value); });
      showDetail(pick.value);
    }
    var radios = document.querySelectorAll('input[name="shade"]');
    for (var i = 0; i < radios.length; i++) {
      radios[i].addEventListener("change", function (ev) { mode = ev.target.value; drawKey(); if (layer) { layer.setStyle(style); } });
    }
    drawKey();
    var csv = document.getElementById("s-csv");
    if (csv) {
      csv.addEventListener("click", function () {
        var lines = [["County or city", "First money", "Days", "Latest obligation", "Public Assistance", "Households approved", "Individual Assistance"]];
        rows.forEach(function (r) {
          lines.push([displayName(r.j), r.first || "", r.first && declared ? daysBetween(declared, r.first) : "", r.last || "", Math.round(r.pa), r.app || 0, Math.round(r.ihp)]);
        });
        var text = lines.map(function (l) { return l.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(","); }).join("\r\n");
        var blob = new Blob([text], { type: "text/csv" }), a = document.createElement("a");
        a.href = URL.createObjectURL(blob); a.download = "storm-" + st.toLowerCase() + "-funding.csv";
        document.body.appendChild(a); a.click(); a.remove();
      });
    }
    /* the map, if the map library loaded */
    var el = document.getElementById("s-map");
    if (!el || !window.L || !window.topojson || !STATE_FIPS[st]) { if (el) { el.innerHTML = '<p class="d-empty" style="padding:16px">The map couldn\'t load. Every number is in the table below.</p>'; } return; }
    getJSON(ATLAS_URL).then(function (topo) {
      var L = window.L, sf = STATE_FIPS[st];
      var feats = window.topojson.feature(topo, topo.objects.counties).features.filter(function (f) {
        f.properties = f.properties || {}; f.properties.fips = String(f.id).padStart(5, "0"); return f.properties.fips.slice(0, 2) === sf;
      });
      map = L.map(el, { scrollWheelZoom: false, zoomSnap: 0.25 });
      L.tileLayer(BASEMAP, { maxZoom: 13, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>' }).addTo(map);
      layer = L.geoJSON({ type: "FeatureCollection", features: feats }, {
        style: style,
        onEachFeature: function (f, ly) {
          var r = byFips[f.properties.fips];
          var nm = r ? displayName(r.j) : ((window.COUNTY_NAMES || {})[f.properties.fips] || "").split(",")[0];
          ly.bindTooltip(nm + (r ? ": " + (r.pa ? money(r.pa) + " committed" : "no Public Assistance on file") : ""), { sticky: true });
          if (r) { ly.on("click", function () { pick.value = f.properties.fips; showDetail(pick.value); }); }
        }
      }).addTo(map);
      map.fitBounds(layer.getBounds(), { padding: [10, 10] });
    }).then(null, function () {
      el.innerHTML = '<p class="d-empty" style="padding:16px">The map couldn\'t load. Every number is in the table below.</p>';
    });
  }

  /* ---------------------------------------------------------------- picker */
  function picker(missing) {
    var recent = EVENTS.filter(function (e) { return e.t === "DR"; }).sort(function (a, b) { return (b.y || 0) - (a.y || 0) || String(b.id).localeCompare(String(a.id)); }).slice(0, 24);
    app.innerHTML = '<nav class="d-crumbs" aria-label="Breadcrumb"><ol><li><a href="/">Disaster Data</a></li><li aria-hidden="true">/</li><li aria-current="page">Disasters</li></ol></nav>' +
      '<div class="d-title"><div class="d-title-main"><span class="d-kind">Storm</span><h1 class="d-h1">Storm Dashboards</h1>' +
      '<p class="d-lede">' + (missing ? "That event isn't in the current record. " : "") + 'Find a disaster by name, year, state or hazard. Each one opens a dashboard of its declarations and federal money, state by state.</p></div></div>' +
      '<section class="d-sec" aria-labelledby="find-h"><h2 id="find-h" class="d-h2">Find a Disaster</h2><div class="d-search"><label for="s-find" class="d-sr">Search disasters</label>' +
      '<input id="s-find" type="search" placeholder="Helene, 2024, Virginia, flood" autocomplete="off"></div><p class="d-meta" id="s-count" aria-live="polite"></p><ul class="d-links" id="s-results"></ul></section>';
    var input = document.getElementById("s-find"), list = document.getElementById("s-results"), count = document.getElementById("s-count");
    function item(e) {
      var where = (e.states || []).filter(function (s) { return STATES[s]; }).map(function (s) { return STATES[s]; });
      return '<li><a href="/disaster.html?event=' + encodeURIComponent(e.id) + '">' + esc(e.n || e.id) + ' <span class="d-meta" style="font-weight:400;margin-left:8px">' +
        esc((e.y || "") + (where.length ? ", " + (where.length > 3 ? plural(where.length, "state") : where.join(", ")) : "")) + '</span></a></li>';
    }
    function show(q) {
      q = String(q || "").trim().toLowerCase();
      var hits = !q ? recent : EVENTS.filter(function (e) {
        var hay = [e.n, e.y, e.it, (e.states || []).join(" "), (e.states || []).map(function (s) { return STATES[s] || ""; }).join(" ")].join(" ").toLowerCase();
        return q.split(/\s+/).every(function (w) { return hay.indexOf(w) >= 0; });
      }).sort(function (a, b) { return (b.y || 0) - (a.y || 0); }).slice(0, 50);
      list.innerHTML = hits.map(item).join("");
      count.textContent = q ? plural(hits.length, "match", "matches") + (hits.length === 50 ? ", showing the first 50" : "") + "." : "The most recent major disasters.";
    }
    input.addEventListener("input", function () { show(input.value); });
    show("");
    say(missing ? "That event isn't in the current record. Search for a disaster." : "Search for a disaster.");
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

  /* folded sections, printing and in-page links, as on the other dashboards */
  function helpers() {
    document.addEventListener("click", function (ev) {
      var p = ev.target.closest && ev.target.closest("[data-print]");
      if (p) { var all = document.querySelectorAll("details"); for (var i = 0; i < all.length; i++) { all[i].open = true; } window.print(); }
      var a = ev.target.closest && ev.target.closest('a[href^="#"]');
      if (a) { var t = document.getElementById(a.getAttribute("href").slice(1)); var n = t; while (n) { if (n.tagName === "DETAILS") { n.open = true; } n = n.parentElement; } }
    });
    window.addEventListener("beforeprint", function () { var all = document.querySelectorAll("details"); for (var i = 0; i < all.length; i++) { all[i].open = true; } });
  }

  helpers();
  if (document.readyState === "loading") { document.addEventListener("DOMContentLoaded", start); } else { start(); }
})();
