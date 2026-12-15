/* ----------------------------------------------------------------------------
   home.js  -  the homepage ("National overview").

   Reads:
     /home-data.js      window.HOME_DATA, written by gen_state_pages.py
                        (one row per declaration, see write_home_data there)
     /lifelines.js      window.DD_LIFELINES, each state's 511 and outage links
     /geo/states.json   state outlines, Albers USA, from us-atlas
     /geo/counties/XX.json  county outlines for one state (emPOWER view only)
     /empower.json      HHS emPOWER snapshot, via /empower.js (emPOWER view only)
     /archive/ops-briefings/history.csv and declaration-tracker.json (hero cards)
   Every section keeps its plain HTML if its data fails to load.
---------------------------------------------------------------------------- */
(function () {
  "use strict";

  var H = window.HOME_DATA || null;
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  var TYPES = {
    DR: { i: 0, one: "major disaster", many: "major disasters", label: "Major disasters" },
    EM: { i: 1, one: "emergency declaration", many: "emergency declarations", label: "Emergencies" },
    FM: { i: 2, one: "fire management grant", many: "fire management grants", label: "Fire management" },
    ALL: { i: -1, one: "declaration", many: "declarations", label: "All types" }
  };
  var DECL_STEPS = [0, 1, 2, 4, 6, 10];
  var DECL_LABELS = ["0", "1", "2-3", "4-5", "6-9", "10+"];
  var DECL_COLORS = ["#e6e8e0", "#cfe5df", "#a2d3c7", "#6ab6a9", "#2f8a83", "#004c53"];
  /* Small eastern states are labeled beside the map with a leader line. */
  var CALLOUT = {
    VT: [846, 96], NH: [880, 74], MA: [950, 160], RI: [950, 182], CT: [934, 206],
    NJ: [900, 232], DE: [893, 256], MD: [893, 278], DC: [880, 300]
  };

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function num(n) { return Number(n).toLocaleString("en-US"); }
  function plural(n, one, many) { return num(n) + " " + (n === 1 ? one : many); }
  function longDate(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
    return m ? MONTHS[+m[2] - 1] + " " + (+m[3]) + ", " + m[1] : "";
  }
  function shortDate(iso, withYear) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
    return m ? MON[+m[2] - 1] + " " + (+m[3]) + (withYear ? ", " + m[1] : "") : "";
  }
  function isoOf(d) { return d.toISOString().slice(0, 10); }
  function chevron() {
    return '<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }
  function outArrow() {
    return '<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7 17L17 7M9 7h8v8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }
  function stateName(ab) { return (H && H.names[ab]) || ab; }
  function stateUrl(ab) { return H && H.slugs[ab] ? "/states/" + H.slugs[ab] + ".html" : "/states/"; }

  /* ------------------------------------------------------------ data date */
  if (H && H.asof) {
    ["asof", "foot-asof"].forEach(function (id) {
      var t = $(id);
      if (t) { t.textContent = shortDate(H.asof, true); t.setAttribute("datetime", H.asof); }
    });
  }

  /* ------------------------------------------------------------ hero cards */
  fetch("/archive/ops-briefings/history.csv", { cache: "no-cache" })
    .then(function (r) { if (!r.ok) { throw new Error(); } return r.text(); })
    .then(function (t) {
      var last = "";
      t.split("\n").slice(1).forEach(function (line) {
        var d = line.split(",")[0];
        if (/^\d{4}-\d{2}-\d{2}$/.test(d) && d > last) { last = d; }
      });
      if (last && $("brief-date")) { $("brief-date").textContent = "Latest briefing: " + longDate(last) + "."; }
    }).then(null, function () { /* keeps its default line */ });

  function trackerLine() {
    var T = window.DDTracker;
    if (!T || !$("track-line")) { return; }
    fetch("/archive/ops-briefings/declaration-tracker.json", { cache: "no-cache" })
      .then(function (r) { if (!r.ok) { throw new Error(); } return r.json(); })
      .then(function (raw) {
        if (!raw || !Array.isArray(raw.requests)) { return; }
        var d = T.applyManual(raw), last = d.last_brief_with_table || "";
        var waiting = d.requests.filter(function (r) { return r && T.isWaiting(r, last); });
        var today = Date.now(), longest = 0;
        waiting.forEach(function (r) {
          var t = Date.parse(String(r.requested || "").slice(0, 10) + "T00:00:00Z");
          if (!isNaN(t)) { longest = Math.max(longest, Math.floor((today - t) / 864e5)); }
        });
        $("track-line").textContent = waiting.length
          ? plural(waiting.length, "request", "requests") + " awaiting a decision." +
            (longest > 0 ? " The longest wait is " + plural(longest, "day", "days") + "." : "")
          : "No requests are waiting for a decision right now.";
      }).then(null, function () { /* keeps its default line */ });
  }
  if (window.DDTracker) { trackerLine(); } else { window.addEventListener("load", trackerLine); }

  /* ------------------------------------------------------------ latest list */
  var ICON = {
    "Flood": "flood", "Dam/Levee Break": "flood", "Coastal Storm": "rain",
    "Severe Storm": "storm", "Straight-Line Winds": "storm", "Tornado": "storm",
    "Hurricane": "hurricane", "Typhoon": "hurricane", "Tropical Storm": "hurricane", "Tropical Depression": "hurricane",
    "Fire": "fire", "Snowstorm": "winter", "Winter Storm": "winter", "Severe Ice Storm": "winter", "Freezing": "winter",
    "Earthquake": "quake", "Volcanic Eruption": "quake", "Tsunami": "quake", "Mud/Landslide": "quake"
  };
  var TYPE_NAME = ["Major disaster", "Emergency", "Fire management"];
  function renderLatest() {
    var box = $("latest-rows");
    if (!H || !box) { return; }
    var rows = H.rows.filter(function (r) { return r[2] !== 2; }).slice(0, 6);
    if (!rows.length) { return; }
    box.innerHTML = '<ul class="lt-list">' + rows.map(function (r) {
      var inc = H.incidents[r[3]] || "Other", code = ["DR", "EM", "FM"][r[2]];
      var ev = H.events && H.events[String(r[4])];
      var href = ev ? "/disaster.html?event=" + encodeURIComponent(ev) : stateUrl(r[1]);
      return '<li><a class="lt" href="' + esc(href) + '">' +
        '<span class="lt-ic ic-' + (ICON[inc] || "other") + '" aria-hidden="true"></span>' +
        '<span class="lt-b"><b>' + esc(stateName(r[1])) + '</b><small>' + esc(inc) + " · " + code + "-" + r[4] +
        " · " + TYPE_NAME[r[2]] + "</small></span>" +
        '<time datetime="' + r[0] + '" title="' + esc(longDate(r[0])) + '">' + shortDate(r[0]) + "</time>" +
        '<span class="lt-go" aria-hidden="true"></span></a></li>';
    }).join("") + "</ul>";
  }
  renderLatest();

  /* ------------------------------------------------------------ the map card */
  var tip = $("tip");
  function showTip(e, html) {
    if (!tip) { return; }
    tip.innerHTML = html;
    tip.style.display = "block";
    var x = e.clientX + 14, y = e.clientY + 16, w = tip.offsetWidth;
    if (x + w > window.innerWidth - 8) { x = e.clientX - w - 14; }
    tip.style.left = x + "px";
    tip.style.top = y + "px";
  }
  function hideTip() { if (tip) { tip.style.display = "none"; } }

  var S = { tab: "decl", period: "ytd", dtype: "DR", st: "", co: "", metric: "count" };
  var GEO = null, COUNTY_GEO = {}, E = null;
  var mapbox = $("mapbox");

  function loadGeo() {
    if (GEO) { return Promise.resolve(GEO); }
    return fetch("/geo/states.json").then(function (r) { if (!r.ok) { throw new Error(); } return r.json(); })
      .then(function (g) { GEO = g; return g; });
  }
  function loadCounties(ab) {
    if (COUNTY_GEO[ab]) { return Promise.resolve(COUNTY_GEO[ab]); }
    return fetch("/geo/counties/" + ab + ".json").then(function (r) { if (!r.ok) { throw new Error(); } return r.json(); })
      .then(function (g) { COUNTY_GEO[ab] = g; return g; });
  }
  function loadEmpower() {
    if (E) { return Promise.resolve(E); }
    if (!window.DDEmpower) { return Promise.reject(new Error("empower.js missing")); }
    return window.DDEmpower.load().then(function (api) { E = api; return api; });
  }

  function declBin(v) {
    var i = 0;
    for (var k = 0; k < DECL_STEPS.length; k++) { if (v >= DECL_STEPS[k]) { i = k; } }
    return i;
  }
  function periodInfo(p) {
    var asof = H.asof, y = +asof.slice(0, 4);
    if (p === "ytd") { return { from: y + "-01-01", to: asof, words: y + " to date" }; }
    if (p === "12m") {
      var d = new Date(asof + "T00:00:00Z");
      d.setUTCDate(d.getUTCDate() - 365);
      return { from: isoOf(d), to: asof, words: "the last 12 months" };
    }
    var yy = p.slice(1);
    return { from: yy + "-01-01", to: yy + "-12-31", words: yy };
  }
  function stateCounts() {
    var p = periodInfo(S.period), t = TYPES[S.dtype].i, c = {};
    H.rows.forEach(function (r) {
      if (r[0] < p.from || r[0] > p.to) { return; }
      if (t >= 0 && r[2] !== t) { return; }
      c[r[1]] = (c[r[1]] || 0) + 1;
    });
    return c;
  }

  function nationalSvg(fill, dark, label) {
    var out = ['<svg viewBox="0 0 975 610" focusable="false" aria-hidden="true">'];
    GEO.states.forEach(function (s) {
      out.push('<path class="st" data-ab="' + s.ab + '" fill="' + fill(s.ab) + '" d="' + s.d + '"/>');
    });
    GEO.states.forEach(function (s) {
      var c = CALLOUT[s.ab], txt = label ? label(s.ab) : s.ab;
      if (c) {
        out.push('<line class="lead" x1="' + s.cx + '" y1="' + s.cy + '" x2="' + (c[0] - 11) + '" y2="' + c[1] + '"/>' +
          '<text class="lbl sm" x="' + c[0] + '" y="' + c[1] + '" fill="#1d1813">' + txt + "</text>");
      } else {
        /* "sm" labels are hidden on phones, where they would collide. */
        out.push('<text class="lbl' + (s.area < 3000 ? " sm" : "") + '" x="' + s.cx + '" y="' + s.cy + '" fill="' + (dark(s.ab) ? "#ffffff" : "#1d1813") + '">' + txt + "</text>");
      }
    });
    out.push("</svg>");
    return out.join("");
  }

  function setLegend(items) {
    $("legend").innerHTML = items.map(function (it) {
      return '<li><i style="background:' + it.color + '"></i>' + esc(it.label) + "</li>";
    }).join("");
  }
  function setTable(head, rows) {
    $("map-table").innerHTML = '<div class="tscroll" tabindex="0" role="region" aria-label="Map data as a table"><table><thead><tr>' +
      head.map(function (h, i) { return '<th scope="col"' + (i ? ' class="n"' : "") + ">" + esc(h) + "</th>"; }).join("") +
      "</tr></thead><tbody>" + rows.join("") + "</tbody></table></div>";
  }
  function mapMessage(text) {
    mapbox.innerHTML = '<p class="mapmsg">' + esc(text) + "</p>";
  }

  /* ---- Declarations view */
  function drawDecl() {
    var t = TYPES[S.dtype], p = periodInfo(S.period), counts = stateCounts();
    $("map-h").textContent = "Declarations by state";
    var total = 0;
    Object.keys(counts).forEach(function (k) { total += counts[k]; });
    $("map-sub").textContent = (t.label === "All types" ? "All declarations" : t.label) + ", " + p.words +
      ": " + plural(total, t.one, t.many) + " nationwide.";
    mapbox.innerHTML = nationalSvg(
      function (ab) { return DECL_COLORS[declBin(counts[ab] || 0)]; },
      function (ab) { return declBin(counts[ab] || 0) >= 4; }
    );
    setLegend(DECL_COLORS.map(function (c, i) { return { color: c, label: DECL_LABELS[i] }; }));
    var list = Object.keys(H.names)
      .sort(function (a, b) { return (counts[b] || 0) - (counts[a] || 0) || stateName(a).localeCompare(stateName(b)); });
    setTable(["State or territory", t.label], list.map(function (ab) {
      return '<tr><th scope="row"><a href="' + stateUrl(ab) + '">' + esc(stateName(ab)) + '</a></th><td class="n">' + num(counts[ab] || 0) + "</td></tr>";
    }));
    var more = $("map-more");
    more.href = "/map.html";
    more.firstChild.nodeValue = "Explore map ";
    mapbox.onmousemove = function (e) {
      var ab = e.target && e.target.getAttribute && e.target.getAttribute("data-ab");
      if (!ab) { hideTip(); return; }
      showTip(e, "<b>" + esc(stateName(ab)) + "</b><br>" + plural(counts[ab] || 0, t.one, t.many) + ", " + esc(p.words));
    };
    mapbox.onmouseleave = hideTip;
    mapbox.onclick = function (e) {
      var ab = e.target && e.target.getAttribute && e.target.getAttribute("data-ab");
      if (ab) { location.href = stateUrl(ab); }
    };
  }

  /* ---- HHS emPOWER view */
  function lifeline(ab) { return (window.DD_LIFELINES || {})[ab] || null; }
  function linkRow(ab, extra) {
    var L = lifeline(ab), parts = [];
    if (L && L[2]) {
      parts.push('<a class="xl" href="' + esc(L[2]) + '" rel="noopener">' + svgBolt() + "Power outages" + outArrow() + "</a>");
    }
    if (L && L[1]) {
      parts.push('<a class="xl" href="' + esc(L[1]) + '" rel="noopener">' + svgRoad() + "Roads" + (L[0] ? ", " + esc(L[0]) : "") + outArrow() + "</a>");
    }
    if (extra) { parts.push(extra); }
    return parts.length ? '<p class="xlinks">' + parts.join("") + "</p>" : "";
  }
  function svgBolt() { return '<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M13 2L4 14h7l-1 8 9-12h-7z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>'; }
  function svgRoad() { return '<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8 3L5 21M16 3l3 18M12 4v3M12 11v3M12 18v2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'; }
  function shareChip(rec) {
    if (!rec || rec.rate == null) { return ""; }
    return ' <span class="chip">' + E.fmtRate(rec.rate) + " of " + E.fmtCount(rec.enrolled) + "</span>";
  }
  function metricWords() { return S.metric === "rate" ? "Share of Medicare beneficiaries" : "People"; }
  function recValue(rec) {
    if (!rec) { return "Not available"; }
    return S.metric === "rate" ? (rec.rate == null ? (E.isMasked(rec.devices) ? "Masked" : "Not available") : E.fmtRate(rec.rate)) : E.fmtCount(rec.devices);
  }
  function rankRows(list, kind) {
    return '<ul class="rank">' + list.map(function (r) {
      return '<li><button type="button" data-' + kind + '="' + esc(kind === "st" ? r.ab : r.id) + '"><span>' + esc(r.name) +
        "</span><b>" + (S.metric === "rate" ? E.fmtRate(r.rate) : E.fmtCount(r.devices) + " people") + "</b>" + chevron() + "</button></li>";
    }).join("") + "</ul>";
  }
  function top(list) {
    return list.filter(function (r) { return S.metric === "rate" ? r.rate != null : r.devices != null; })
      .sort(function (a, b) { return S.metric === "rate" ? b.rate - a.rate : b.devices - a.devices; }).slice(0, 5);
  }
  function countyDashboard(rec) {
    var idx = window.LOCALITY_INDEX || [];
    var want = String(rec.name).toLowerCase().replace(/ city$/, "").replace(/[^a-z0-9]+/g, " ").trim();
    for (var i = 0; i < idx.length; i++) {
      var r = idx[i];
      if (r[1] !== rec.ab) { continue; }
      var have = String(r[0]).toLowerCase().replace(/\(city\)/, "").replace(/[^a-z0-9]+/g, " ").trim();
      if (have === want) { return "/" + String(r[3]).replace(/^\/+/, ""); }
    }
    return "";
  }
  function empPanel() {
    var box = $("side-emp");
    var NOTE = '<p class="note">Monthly Medicare claims data. It cannot show who is without power right now.</p>';
    var LEAD = "Medicare beneficiaries with claims for electricity-dependent medical equipment, such as ventilators, oxygen concentrators and home dialysis machines.";
    if (!S.st) {
      box.innerHTML = '<p class="cap2">' + svgHeart() + "HHS emPOWER</p>" +
        '<h2 class="sideh">Plan for power outages</h2>' +
        '<p class="sub">Pick a state, then a county, to see how many Medicare beneficiaries there have claims for electricity-dependent medical equipment, such as ventilators, oxygen concentrators and home dialysis machines.</p>' +
        '<p><a class="pbtn" href="/map.html?layer=empower">Open on the full map ' + chevron() + "</a></p>" +
        "<h3>" + (S.metric === "rate" ? "Highest shares by state" : "Highest counts by state") + "</h3>" +
        rankRows(top(E.states()), "st") + NOTE;
      return;
    }
    var st = E.state(S.st);
    if (!S.co) {
      var counties = E.countiesOf(S.st);
      box.innerHTML = '<p class="cap2">' + svgHeart() + "HHS emPOWER</p>" +
        '<h2 class="sideh">' + esc(st ? st.name : stateName(S.st)) + "</h2>" +
        '<p class="big"><b>' + (st ? E.fmtCount(st.devices) : "Not available") + "</b>" + shareChip(st) + "</p>" +
        '<p class="sub">' + LEAD + "</p>" +
        (counties.length ? "<h3>" + (S.metric === "rate" ? "Highest shares" : "Highest counts") + " in " + esc(st ? st.name : S.st) + "</h3>" + rankRows(top(counties), "co") : "") +
        linkRow(S.st, '<a class="xl" href="' + stateUrl(S.st) + '">State dashboard' + chevron() + "</a>") +
        '<p><a class="pbtn" href="/map.html?layer=empower&amp;state=' + S.st + '">Open on the full map ' + chevron() + "</a></p>" + NOTE;
      return;
    }
    var c = E.county(S.co);
    if (!c) {
      box.innerHTML = '<p class="cap2">' + svgHeart() + "HHS emPOWER</p><h2 class=\"sideh\">No HHS data</h2>" +
        '<p class="sub">HHS emPOWER has no record for this area. Boundaries can differ between the HHS data and the map.</p>' + NOTE;
      return;
    }
    var dash = countyDashboard(c);
    var care = [["Oxygen services", c.oxygen], ["Home health", c.homeHealth], ["In-facility dialysis", c.dialysis], ["At-home hospice", c.hospice]];
    box.innerHTML = '<p class="cap2">' + svgHeart() + "HHS emPOWER · FIPS " + esc(c.id) + "</p>" +
      '<h2 class="sideh">' + esc(c.name) + ", " + esc(c.ab) + "</h2>" +
      '<p class="big"><b>' + E.fmtCount(c.devices) + "</b>" + shareChip(c) + "</p>" +
      '<p class="sub">' + LEAD + "</p>" +
      "<h3>Of these, also receiving</h3>" +
      '<dl class="care">' + care.map(function (k) { return "<div><dt>" + k[0] + "</dt><dd>" + E.fmtCount(k[1]) + "</dd></div>"; }).join("") + "</dl>" +
      '<p class="note">These groups overlap, so they are not added together. HHS reports counts from 1 to 11 as "1 to 11". ' +
      '<a href="' + E.hhsUrl + '" rel="noopener">How HHS defines these counts</a>.</p>' +
      linkRow(c.ab, dash ? '<a class="xl" href="' + esc(dash) + '">County dashboard' + chevron() + "</a>" : "") +
      '<p class="note">Monthly Medicare claims data. It cannot show who is without power right now.</p>';
  }
  function svgHeart() { return '<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M8 11h2l1-2 2 4 1-2h2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'; }

  function fillCountySelect() {
    var sel = $("emp-co");
    sel.innerHTML = '<option value="">' + (S.st ? "All counties" : "Choose a state first") + "</option>";
    sel.disabled = !S.st;
    if (!S.st) { return; }
    E.countiesOf(S.st).forEach(function (c) {
      var o = document.createElement("option");
      o.value = c.id; o.textContent = c.name;
      sel.appendChild(o);
    });
    sel.value = S.co || "";
  }

  function drawEmp() {
    var unit = S.metric === "rate" ? "share" : "people";
    $("map-h").textContent = "Medical power needs";
    var more = $("map-more");
    more.href = "/map.html?layer=empower" + (S.st ? "&state=" + S.st : "");
    more.firstChild.nodeValue = "Open full map ";
    $("emp-src-date").textContent = "Layer updated " + E.editedLabel;
    empPanel();
    if (!S.st) {
      $("map-sub").textContent = (S.metric === "rate" ? "Share of Medicare beneficiaries" : "Medicare beneficiaries") +
        " with claims for electricity-dependent medical equipment, by state. Choose a state for its counties.";
      mapbox.innerHTML = nationalSvg(
        function (ab) { return E.color(E.state(ab), S.metric, "state"); },
        function (ab) { var c = E.color(E.state(ab), S.metric, "state"); return E.colors.indexOf(c) >= 4; }
      );
      setLegend(E.legend(S.metric, "state"));
      setTable(["State", metricWords()], E.states().map(function (s) {
        return "<tr><th scope=\"row\">" + esc(s.name) + '</th><td class="n">' + recValue(s) + "</td></tr>";
      }));
      mapbox.onmousemove = function (e) {
        var ab = e.target && e.target.getAttribute && e.target.getAttribute("data-ab");
        if (!ab) { hideTip(); return; }
        showTip(e, "<b>" + esc(stateName(ab)) + "</b><br>" + esc(E.summary(E.state(ab))));
      };
      mapbox.onmouseleave = hideTip;
      mapbox.onclick = function (e) {
        var ab = e.target && e.target.getAttribute && e.target.getAttribute("data-ab");
        if (ab) { pickState(ab); }
      };
      return;
    }
    var st = E.state(S.st);
    $("map-sub").textContent = (S.metric === "rate" ? "Share of Medicare beneficiaries" : "Medicare beneficiaries") +
      " with claims for electricity-dependent medical equipment, by county, in " + (st ? st.name : stateName(S.st)) + "." +
      (S.co ? " The orange outline marks the chosen county." : "");
    setLegend(E.legend(S.metric, "county"));
    var counties = E.countiesOf(S.st);
    setTable(["County", metricWords()], counties.map(function (c) {
      return "<tr><th scope=\"row\">" + esc(c.name) + '</th><td class="n">' + recValue(c) + "</td></tr>";
    }));
    var hasShape = GEO.states.some(function (s) { return s.ab === S.st; });
    if (!hasShape) { mapMessage("There is no county map for " + (st ? st.name : S.st) + " here. Its numbers are in the panel and the table below."); return; }
    mapMessage("Loading the county map…");
    var want = S.st;
    loadCounties(want).then(function (g) {
      if (S.tab !== "emp" || S.st !== want) { return; }
      var b = g.box, w = b[2] - b[0], h = b[3] - b[1], pad = Math.max(w, h) * 0.03;
      var out = ['<svg viewBox="' + (b[0] - pad).toFixed(2) + " " + (b[1] - pad).toFixed(2) + " " + (w + 2 * pad).toFixed(2) + " " + (h + 2 * pad).toFixed(2) + '" focusable="false" aria-hidden="true">'];
      var chosen = null;
      g.counties.forEach(function (c) {
        var path = '<path class="co" data-fips="' + c.fips + '" fill="' + E.color(E.county(c.fips), S.metric, "county") + '" d="' + c.d + '"/>';
        if (c.fips === S.co) { chosen = c; } else { out.push(path); }
      });
      if (chosen) { out.push('<path class="co on" data-fips="' + chosen.fips + '" fill="' + E.color(E.county(chosen.fips), S.metric, "county") + '" d="' + chosen.d + '"/>'); }
      out.push("</svg>");
      mapbox.innerHTML = out.join("");
      mapbox.onmousemove = function (e) {
        var f = e.target && e.target.getAttribute && e.target.getAttribute("data-fips");
        if (!f) { hideTip(); return; }
        var rec = E.county(f), nm = rec ? rec.name : ((g.counties.filter(function (c) { return c.fips === f; })[0] || {}).name || "County");
        showTip(e, "<b>" + esc(nm) + "</b><br>" + esc(rec ? E.summary(rec) : "No HHS emPOWER data"));
      };
      mapbox.onmouseleave = hideTip;
      mapbox.onclick = function (e) {
        var f = e.target && e.target.getAttribute && e.target.getAttribute("data-fips");
        if (f) { pickCounty(f); }
      };
    }, function () { mapMessage("The county map didn't load. The numbers are in the panel and the table below."); });
  }

  function pickState(ab) {
    S.st = ab || ""; S.co = "";
    $("emp-st").value = S.st;
    fillCountySelect();
    drawEmp();
  }
  function pickCounty(fips) {
    S.co = fips || "";
    $("emp-co").value = S.co;
    drawEmp();
  }

  function draw() {
    hideTip();
    if (!H) { return; }
    loadGeo().then(function () {
      if (S.tab === "decl") { drawDecl(); return; }
      loadEmpower().then(drawEmp, function () {
        mapMessage("The HHS emPOWER data didn't load. Try again later, or use the HHS emPOWER Map.");
        $("side-emp").innerHTML = '<p class="cap2">HHS emPOWER</p><h2 class="sideh">Data unavailable</h2>' +
          '<p class="sub">The planning data couldn\'t be loaded just now. <a href="' + window.DDEmpower.HHS_URL + '" rel="noopener">Open the HHS emPOWER Map</a>.</p>';
      });
    }, function () { mapMessage("The map didn't load. The same numbers are in the table below."); if (S.tab === "decl") { drawDeclTableOnly(); } });
  }
  function drawDeclTableOnly() {
    var counts = stateCounts(), t = TYPES[S.dtype];
    setTable(["State or territory", t.label], Object.keys(H.names).sort(function (a, b) { return (counts[b] || 0) - (counts[a] || 0); }).map(function (ab) {
      return '<tr><th scope="row"><a href="' + stateUrl(ab) + '">' + esc(stateName(ab)) + '</a></th><td class="n">' + num(counts[ab] || 0) + "</td></tr>";
    }));
  }

  function setTab(tab, focus) {
    S.tab = tab;
    var tabs = [$("tab-decl"), $("tab-emp")];
    tabs.forEach(function (b) {
      var on = b.id === "tab-" + tab;
      b.setAttribute("aria-selected", on ? "true" : "false");
      b.tabIndex = on ? 0 : -1;
      if (on && focus) { b.focus(); }
    });
    $("panel-map").setAttribute("aria-labelledby", "tab-" + tab);
    $("decl-ctrls").hidden = tab !== "decl";
    $("emp-ctrls").hidden = tab !== "emp";
    $("emp-src").hidden = tab !== "emp";
    $("side-latest").hidden = tab !== "decl";
    $("side-emp").hidden = tab !== "emp";
    if (tab === "emp" && E === null && window.DDEmpower) {
      loadEmpower().then(function () {
        var sel = $("emp-st");
        if (sel.options.length <= 1) {
          E.states().forEach(function (s) {
            var o = document.createElement("option");
            o.value = s.ab; o.textContent = s.name;
            sel.appendChild(o);
          });
        }
        fillCountySelect();
      }, function () {});
    }
    draw();
  }

  function initMap() {
    if (!H || !mapbox) { return; }
    var y = +H.asof.slice(0, 4), per = $("decl-period");
    var opts = [["ytd", y + " to date"], ["12m", "Last 12 months"]];
    for (var k = 1; k <= 5; k++) { opts.push(["y" + (y - k), String(y - k)]); }
    per.innerHTML = opts.map(function (o) { return '<option value="' + o[0] + '">' + o[1] + "</option>"; }).join("");
    per.addEventListener("change", function () { S.period = per.value; draw(); });
    $("decl-type").addEventListener("change", function () { S.dtype = this.value; draw(); });
    $("emp-st").addEventListener("change", function () { pickState(this.value); });
    $("emp-co").addEventListener("change", function () { pickCounty(this.value); });
    $("emp-metric").addEventListener("change", function () { S.metric = this.value; drawEmp(); });
    $("side-emp").addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest("button") : null;
      if (!b) { return; }
      if (b.getAttribute("data-st")) { pickState(b.getAttribute("data-st")); }
      else if (b.getAttribute("data-co")) { pickCounty(b.getAttribute("data-co")); }
    });
    var tl = $("map-tabs");
    tl.addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest("[role=tab]") : null;
      if (b) { setTab(b.id.replace("tab-", "")); }
    });
    tl.addEventListener("keydown", function (e) {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft" && e.key !== "Home" && e.key !== "End") { return; }
      e.preventDefault();
      var next = e.key === "Home" ? "decl" : e.key === "End" ? "emp" : (S.tab === "decl" ? "emp" : "decl");
      setTab(next, true);
    });
    if (/[?&]layer=empower\b/.test(location.search) || location.hash === "#empower") { setTab("emp"); }
    else { draw(); }
    if (window.DDSearch) { window.DDSearch.loadIndex(); }
  }
  initMap();

  /* ------------------------------------------------------------ over time + hazards */
  function drawTime() {
    if (!H || !$("time-chart")) { return; }
    var tKey = $("time-type").value, t = TYPES[tKey], last = H.completedFY;
    var by = {}, inc = {}, total = 0;
    for (var y = 2000; y <= last; y++) { by[y] = 0; }
    H.rows.forEach(function (r) {
      if (r[5] < 2000 || r[5] > last) { return; }
      if (t.i >= 0 && r[2] !== t.i) { return; }
      by[r[5]] += 1; total += 1;
      inc[r[3]] = (inc[r[3]] || 0) + 1;
    });
    var years = Object.keys(by).map(Number), max = 1;
    years.forEach(function (yy) { max = Math.max(max, by[yy]); });
    var W = 700, Hh = 200, padB = 24, bw = W / years.length, top = 0, topYear = years[0];
    years.forEach(function (yy) { if (by[yy] > top) { top = by[yy]; topYear = yy; } });
    var bars = years.map(function (yy, i) {
      var h = by[yy] ? Math.max(2, (by[yy] / max) * (Hh - padB - 8)) : 0;
      return '<rect class="bar" x="' + (i * bw + bw * 0.14).toFixed(1) + '" y="' + (Hh - padB - h).toFixed(1) + '" width="' + (bw * 0.72).toFixed(1) +
        '" height="' + h.toFixed(1) + '" rx="2" data-y="' + yy + '"><title>FY ' + yy + ": " + plural(by[yy], t.one, t.many) + "</title></rect>";
    }).join("");
    var ticks = years.filter(function (yy) { return yy % 5 === 0; }).map(function (yy) {
      var i = years.indexOf(yy);
      return '<text class="tick" x="' + (i * bw + bw / 2).toFixed(1) + '" y="' + (Hh - 6) + '">' + yy + "</text>";
    }).join("");
    $("time-chart").innerHTML = '<svg viewBox="0 0 ' + W + " " + Hh + '" role="img" aria-label="' +
      esc((t.label === "All types" ? "All declarations" : t.label) + " by fiscal year, 2000 to " + last + ". The highest year was FY " + topYear + " with " + plural(top, t.one, t.many) + ".") +
      '"><line class="base" x1="0" x2="' + W + '" y1="' + (Hh - padB) + '" y2="' + (Hh - padB) + '"/>' + bars + ticks + "</svg>";
    $("time-sub").textContent = plural(total, t.one, t.many) + " · Fiscal years 2000 to " + last;
    $("time-table").innerHTML = '<div class="tscroll" tabindex="0" role="region" aria-label="Declarations by fiscal year"><table><thead><tr><th scope="col">Fiscal year</th><th scope="col" class="n">' +
      esc(t.label) + "</th></tr></thead><tbody>" + years.map(function (yy) {
        return '<tr><th scope="row">FY ' + yy + '</th><td class="n">' + num(by[yy]) + "</td></tr>";
      }).join("") + "</tbody></table></div>";
    var chart = $("time-chart");
    chart.onmousemove = function (e) {
      var yy = e.target && e.target.getAttribute && e.target.getAttribute("data-y");
      if (!yy) { hideTip(); return; }
      showTip(e, "<b>FY " + yy + "</b><br>" + plural(by[yy], t.one, t.many));
    };
    chart.onmouseleave = hideTip;

    var haz = Object.keys(inc).map(function (k) { return [H.incidents[k] || "Other", inc[k]]; })
      .sort(function (a, b) { return b[1] - a[1]; }).slice(0, 5);
    var hmax = haz.length ? haz[0][1] : 1;
    $("haz-sub").textContent = (t.label === "All types" ? "All declarations" : t.label) + " by incident type · FY 2000 to " + last;
    $("haz-list").innerHTML = haz.map(function (h) {
      return '<li><span class="hn">' + esc(h[0]) + '</span><span class="hb" aria-hidden="true"><i style="width:' +
        Math.max(2, Math.round(100 * h[1] / hmax)) + '%"></i></span><b>' + num(h[1]) + "</b></li>";
    }).join("");
  }
  if ($("time-type")) { $("time-type").addEventListener("change", drawTime); }
  drawTime();

  /* ------------------------------------------------------------ community search */
  if (window.DDSearch && $("comm-q") && $("comm-res")) {
    window.DDSearch.attach($("comm-q"), $("comm-res"), { status: $("comm-status"), limit: 8 });
    var cf = $("comm-form");
    if (cf) {
      cf.addEventListener("submit", function (e) {
        e.preventDefault();
        window.DDSearch.loadIndex().then(function () {
          var hit = window.DDSearch.find($("comm-q").value, 1)[0];
          if (hit) { location.href = hit.url; }
          else { $("comm-q").focus(); }
        });
      });
    }
  }
})();
