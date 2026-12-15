/* ----------------------------------------------------------------------------
   home.js  -  the homepage ("National overview").

   Reads:
     /home-data.js      window.HOME_DATA, written by gen_state_pages.py
                        (one row per declaration, see write_home_data there)
     /geo/states.json   state outlines, Albers USA, from us-atlas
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

  var S = { period: "ytd", dtype: "DR" };
  var GEO = null;
  var mapbox = $("mapbox");

  function loadGeo() {
    if (GEO) { return Promise.resolve(GEO); }
    return fetch("/geo/states.json").then(function (r) { if (!r.ok) { throw new Error(); } return r.json(); })
      .then(function (g) { GEO = g; return g; });
  }
  function declBin(v) {
    var i = 0;
    for (var k = 0; k < DECL_STEPS.length; k++) { if (v >= DECL_STEPS[k]) { i = k; } }
    return i;
  }
  function periodInfo(p) {
    var asof = H.asof, y = +asof.slice(0, 4);
    if (p === "ytd") { return { from: y + "-01-01", to: asof, words: "calendar " + y + " to date" }; }
    if (p === "12m") {
      var d = new Date(asof + "T00:00:00Z");
      d.setUTCDate(d.getUTCDate() - 365);
      return { from: isoOf(d), to: asof, words: "the last 12 months" };
    }
    var yy = p.slice(1);
    return { from: yy + "-01-01", to: yy + "-12-31", words: "calendar " + yy };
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

  function nationalSvg(fill, dark) {
    var out = ['<svg viewBox="0 0 975 610" focusable="false" aria-hidden="true">'];
    GEO.states.forEach(function (s) {
      out.push('<path class="st" data-ab="' + s.ab + '" fill="' + fill(s.ab) + '" d="' + s.d + '"/>');
    });
    GEO.states.forEach(function (s) {
      var c = CALLOUT[s.ab];
      if (c) {
        out.push('<line class="lead" x1="' + s.cx + '" y1="' + s.cy + '" x2="' + (c[0] - 11) + '" y2="' + c[1] + '"/>' +
          '<text class="lbl sm" x="' + c[0] + '" y="' + c[1] + '" fill="#1d1813">' + s.ab + "</text>");
      } else {
        /* "sm" labels are hidden on phones, where they would collide. */
        out.push('<text class="lbl' + (s.area < 3000 ? " sm" : "") + '" x="' + s.cx + '" y="' + s.cy + '" fill="' + (dark(s.ab) ? "#ffffff" : "#1d1813") + '">' + s.ab + "</text>");
      }
    });
    out.push("</svg>");
    return out.join("");
  }
  function setTable(head, rows) {
    $("map-table").innerHTML = '<div class="tscroll" tabindex="0" role="region" aria-label="Map data as a table"><table><thead><tr>' +
      head.map(function (h, i) { return '<th scope="col"' + (i ? ' class="n"' : "") + ">" + esc(h) + "</th>"; }).join("") +
      "</tr></thead><tbody>" + rows.join("") + "</tbody></table></div>";
  }
  function stateRows(counts) {
    return Object.keys(H.names)
      .sort(function (a, b) { return (counts[b] || 0) - (counts[a] || 0) || stateName(a).localeCompare(stateName(b)); })
      .map(function (ab) {
        return '<tr><th scope="row"><a href="' + stateUrl(ab) + '">' + esc(stateName(ab)) + '</a></th><td class="n">' + num(counts[ab] || 0) + "</td></tr>";
      });
  }

  function drawMap() {
    hideTip();
    if (!H || !mapbox) { return; }
    var t = TYPES[S.dtype], p = periodInfo(S.period), counts = stateCounts(), total = 0;
    Object.keys(counts).forEach(function (k) { total += counts[k]; });
    $("map-sub").textContent = (t.label === "All types" ? "All declarations" : t.label) + ", " + p.words +
      ": " + plural(total, t.one, t.many) + " nationwide.";
    setTable(["State or territory", t.label], stateRows(counts));
    loadGeo().then(function () {
      mapbox.innerHTML = nationalSvg(
        function (ab) { return DECL_COLORS[declBin(counts[ab] || 0)]; },
        function (ab) { return declBin(counts[ab] || 0) >= 4; }
      );
    }, function () {
      mapbox.innerHTML = '<p class="mapmsg">The map didn\'t load. The same numbers are in the table below.</p>';
    });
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

  function initMap() {
    if (!H || !mapbox) { return; }
    $("legend").innerHTML = DECL_COLORS.map(function (c, i) {
      return '<li><i style="background:' + c + '"></i>' + DECL_LABELS[i] + "</li>";
    }).join("");
    var y = +H.asof.slice(0, 4), per = $("decl-period");
    var opts = [["ytd", "Calendar " + y + " to date"], ["12m", "Last 12 months"]];
    for (var k = 1; k <= 5; k++) { opts.push(["y" + (y - k), String(y - k)]); }
    per.innerHTML = opts.map(function (o) { return '<option value="' + o[0] + '">' + o[1] + "</option>"; }).join("");
    per.addEventListener("change", function () { S.period = per.value; drawMap(); });
    $("decl-type").addEventListener("change", function () { S.dtype = this.value; drawMap(); });
    drawMap();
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
