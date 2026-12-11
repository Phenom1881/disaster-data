/* ----------------------------------------------------------------------------
   live.js  -  the "Right now" band on Disaster Data locality pages.

   gen-jurisdiction-pages.py writes the band's static parts into each page
   (the county code, the state, this place's declarations) and loads this file.
   When the page opens, this fills in:
     - National Weather Service alerts for the county, from api.weather.gov,
       matched on the county's code (its FIPS code, as NWS lists it in each
       alert's SAME codes);
     - federal declaration requests still pending in the state, from the
       Declaration Tracker's own data file;
     - how long ago the last federal declaration here was, and a "this time
       of year" line built from this place's declaration history.

   Rules this file keeps, so the band stays trustworthy and Section 508
   compliant:
     - It checks when the page opens and when someone presses "Check again".
       Nothing updates by itself, so there is no moving content to pause.
     - A source that can't be reached is reported as such. A failed check
       never reads as "no alerts".
     - Every live value says when it was checked.
     - Alert levels are spelled out in words, never shown by color alone.
     - Only the one-line summary is announced to screen readers.
---------------------------------------------------------------------------- */
(function () {
  "use strict";

  var NWS_URL = "https://api.weather.gov/alerts/active?area=";
  var TRACKER_URL = "/archive/ops-briefings/declaration-tracker.json";
  var WEATHER_GOV = "https://www.weather.gov/";
  var TIMEOUT_MS = 12000;

  var MONTHS = ["January", "February", "March", "April", "May", "June", "July",
    "August", "September", "October", "November", "December"];

  /* How each FEMA incident type reads in a sentence. Anything not listed
     falls back to the type itself in lower case. */
  var INCIDENT_WORDS = {
    "Severe Storm": "severe storms",
    "Severe Storms": "severe storms",
    "Flood": "floods",
    "Hurricane": "hurricanes",
    "Tropical Storm": "tropical storms",
    "Tropical Depression": "tropical depressions",
    "Typhoon": "typhoons",
    "Coastal Storm": "coastal storms",
    "Winter Storm": "winter storms",
    "Snowstorm": "snowstorms",
    "Snow": "snowstorms",
    "Severe Ice Storm": "ice storms",
    "Freezing": "freezes",
    "Tornado": "tornadoes",
    "Straight-Line Winds": "straight-line winds",
    "Fire": "wildfires",
    "Wildfire": "wildfires",
    "Drought": "droughts",
    "Earthquake": "earthquakes",
    "Mud/Landslide": "landslides",
    "Dam/Levee Break": "dam or levee failures",
    "Tsunami": "tsunamis",
    "Volcanic Eruption": "volcanic eruptions",
    "Biological": "COVID-19",
    "Other": "other incidents"
  };

  var LEVELS = [
    { key: "warning", label: "Warning", many: "warnings",
      test: /warning|emergency|evacuation|shelter in place|civil danger/i },
    { key: "watch", label: "Watch", many: "watches", test: /watch/i },
    { key: "advisory", label: "Advisory", many: "advisories", test: /advisory|alert/i },
    { key: "statement", label: "Statement", many: "statements", test: /./ }
  ];

  /* ---------------------------------------------------------------- helpers */
  function parseJSON(text, fallback) {
    try { return JSON.parse(text); } catch (err) { return fallback; }
  }

  function getJSON(url) {
    var ctrl = typeof AbortController === "function" ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) { ctrl.abort(); } }, TIMEOUT_MS);
    var opts = { headers: { "Accept": "application/geo+json, application/json" } };
    if (ctrl) { opts.signal = ctrl.signal; }
    return fetch(url, opts).then(function (res) {
      clearTimeout(timer);
      if (!res.ok) { throw new Error("HTTP " + res.status); }
      return res.json();
    }, function (err) {
      clearTimeout(timer);
      throw err;
    });
  }

  /* "2026-01-23" as a local calendar date, so it never shifts a day. */
  function localDate(iso) {
    var p = (iso || "").split("-");
    if (p.length < 3) { return null; }
    return new Date(+p[0], +p[1] - 1, +p[2]);
  }

  function fmtDay(iso) {
    var d = localDate(iso);
    return d ? d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "";
  }

  function fmtClock(d) {
    return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  }

  function fmtWhen(iso) {
    var d = new Date(iso);
    if (isNaN(d)) { return ""; }
    return d.toLocaleString("en-US", {
      month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short"
    });
  }

  function plural(n, one, many) { return n + " " + (n === 1 ? one : many); }

  /* "Today", "12 days ago", "10 months ago", "3 years ago". The exact date
     is always shown beside it. */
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

  function link(href, text) {
    var a = el("a", null, text);
    a.href = href;
    return a;
  }

  /* NWS text arrives wrapped at about 70 characters, with blank lines between
     paragraphs. Rejoin each paragraph so it reflows to the screen. */
  function paragraphs(text) {
    return String(text || "").replace(/\r\n?/g, "\n").split(/\n\s*\n/).map(function (p) {
      return p.replace(/\s*\n\s*/g, " ").trim();
    }).filter(Boolean);
  }

  function setText(node, text) {
    while (node.firstChild) { node.removeChild(node.firstChild); }
    node.appendChild(document.createTextNode(text));
  }

  /* ---------------------------------------------------------------- one band */
  function init(sec) {
    var d = sec.dataset;
    var fips = (d.fips || "").trim();
    var codes = [fips].concat((d.altFips || "").split(/\s+/)).filter(function (c) {
      return /^\d{5}$/.test(c);
    });
    var state = (d.state || "").trim().toUpperCase();
    var stateName = d.stateName || state;
    var place = d.place || "this place";
    var noun = d.noun || "place";
    var decl = parseJSON(d.decl || "[]", []) || [];
    var latest = parseJSON(d.latest || "null", null);

    var q = function (s) { return sec.querySelector(s); };
    var statusEl = q(".ddlive-status");
    var listEl = q(".ddlive-alerts");
    var timeEl = q(".ddlive-time");
    var againBtn = q(".ddlive-again");
    var pill = q(".ddlive-pill");
    var alertTile = q('[data-tile="alerts"]');
    var reqTile = q('[data-tile="requests"]');
    var lastTile = q('[data-tile="last"]');
    var seasonEl = q(".ddlive-season");
    var busy = false;

    function tile(t, value, sub) {
      setText(t.querySelector(".ddlive-tv"), value);
      var s = t.querySelector(".ddlive-ts");
      while (s.firstChild) { s.removeChild(s.firstChild); }
      for (var i = 0; i < sub.length; i++) {
        s.appendChild(typeof sub[i] === "string" ? document.createTextNode(sub[i]) : sub[i]);
      }
    }

    function status(parts) {
      while (statusEl.firstChild) { statusEl.removeChild(statusEl.firstChild); }
      for (var i = 0; i < parts.length; i++) {
        statusEl.appendChild(typeof parts[i] === "string" ? document.createTextNode(parts[i]) : parts[i]);
      }
    }

    /* Static facts that only need today's date: last declaration, season. */
    function staticParts() {
      if (latest && latest[0]) {
        var value = ago(latest[0]) || fmtDay(latest[0]);
        var words = { DR: "Major disaster", EM: "Emergency", FM: "Fire management" }[latest[2]] || "Declaration";
        tile(lastTile, value, [words + ", ", el("span", "ddlive-id", String(latest[1]).replace(/-[A-Z]{2}$/, "")),
          ", " + fmtDay(latest[0])]);
      }

      var total = decl.length;
      var m = new Date().getMonth();
      var win = [(m + 11) % 12, m, (m + 1) % 12];
      var monthsText = MONTHS[win[0]] + ", " + MONTHS[win[1]] + " or " + MONTHS[win[2]];
      var hits = decl.filter(function (r) {
        var mm = parseInt(String(r[0]).slice(5, 7), 10) - 1;
        return win.indexOf(mm) >= 0;
      });
      var text;
      if (!total) {
        if (!latest) { seasonEl.hidden = true; return; }
        text = "All of this " + noun + "'s federal declarations so far came in the fiscal year now in progress.";
      } else if (!hits.length) {
        text = "This time of year: none of this " + noun + "'s " + plural(total, "federal declaration", "federal declarations") +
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
        var words2 = INCIDENT_WORDS[best] || best.toLowerCase();
        text = "This time of year: " + hits.length + " of this " + noun + "'s " +
          plural(total, "federal declaration", "federal declarations") + " since FY2000 came in " +
          monthsText + ", most often for " + words2 + ".";
      }
      setText(seasonEl, text);
      seasonEl.hidden = false;
    }

    /* Weather alerts for this county. */
    function alerts() {
      if (!codes.length || !state) {
        status(["Weather alerts are matched to counties, so they aren't shown on this page yet. For current warnings, go to ",
          link(WEATHER_GOV, "weather.gov"), "."]);
        tile(alertTile, "Not matched", ["National Weather Service"]);
        listEl.hidden = true;
        return Promise.resolve();
      }
      return getJSON(NWS_URL + encodeURIComponent(state)).then(function (data) {
        var now = Date.now();
        /* An answer without a feature list is treated as a failed check,
           never as "no alerts". NWS's own active list decides what is
           active; only tests and cancellations are left out. */
        if (!data || !Array.isArray(data.features)) { throw new Error("Unexpected NWS response"); }
        var live = data.features.filter(function (f) {
          var p = f && f.properties;
          return !!p && p.status === "Actual" && p.messageType !== "Cancel";
        });
        var mine = live.filter(function (f) {
          var same = (f.properties.geocode && f.properties.geocode.SAME) || [];
          for (var i = 0; i < same.length; i++) {
            if (String(same[i]).length === 6 && codes.indexOf(String(same[i]).slice(1)) >= 0) { return true; }
          }
          return false;
        });
        mine.sort(function (a, b) {
          var la = levelOf(a.properties.event).rank, lb = levelOf(b.properties.event).rank;
          if (la !== lb) { return la - lb; }
          return String(a.properties.onset || a.properties.effective || "")
            .localeCompare(String(b.properties.onset || b.properties.effective || ""));
        });

        while (listEl.firstChild) { listEl.removeChild(listEl.firstChild); }
        var tally = {};
        mine.forEach(function (f) {
          var p = f.properties;
          var lv = levelOf(p.event);
          tally[lv.label] = (tally[lv.label] || 0) + 1;
          var li = el("li", "ddlive-alert");
          li.appendChild(el("span", "ddlive-badge ddlive-lv-" + lv.key, lv.label));
          li.appendChild(el("p", "ddlive-event", p.event || "Weather alert"));
          var meta = [];
          var start = Date.parse(p.onset || "");
          if (!isNaN(start) && start > now) { meta.push("Starts " + fmtWhen(p.onset)); }
          if (p.ends) { meta.push("Until " + fmtWhen(p.ends)); }
          else if (p.expires) { meta.push("This message expires " + fmtWhen(p.expires)); }
          if (p.senderName) { meta.push("From " + p.senderName); }
          li.appendChild(el("p", "ddlive-meta", meta.join(". ") + (meta.length ? "." : "")));
          if (p.description || p.instruction) {
            var det = el("details");
            det.appendChild(el("summary", null, "Read the full alert"));
            paragraphs(p.description).concat(paragraphs(p.instruction)).forEach(function (t) {
              det.appendChild(el("p", "ddlive-text", t));
            });
            var src = el("p", "ddlive-text", "Source: ");
            src.appendChild(link(WEATHER_GOV, "National Weather Service"));
            det.appendChild(src);
            li.appendChild(det);
          }
          listEl.appendChild(li);
        });
        listEl.hidden = mine.length === 0;

        var elsewhere = live.length - mine.length;
        if (mine.length) {
          status([plural(mine.length, "active weather alert", "active weather alerts") + " for " + place + "."]);
          var parts = LEVELS.map(function (l) {
            return tally[l.label] ? plural(tally[l.label], l.label.toLowerCase(), l.many) : null;
          }).filter(Boolean);
          tile(alertTile, mine.length + " active", [parts.join(", ")]);
        } else {
          var msg = ["No active weather alerts for " + place + "."];
          if (elsewhere > 0) {
            msg.push(" " + plural(elsewhere, "alert is", "alerts are") + " active elsewhere in " + stateName + ".");
          }
          status(msg);
          tile(alertTile, "None active", ["National Weather Service"]);
        }
      }).then(null, function () {
        /* Network failure, timeout, error status or an unexpected answer.
           Placed after the success step so a problem inside it lands here
           too, instead of leaving the band stuck on "Checking". */
        while (listEl.firstChild) { listEl.removeChild(listEl.firstChild); }
        listEl.hidden = true;
        status(["Couldn't get alerts from the National Weather Service just now. For current warnings, go to ",
          link(WEATHER_GOV, "weather.gov"), "."]);
        tile(alertTile, "Couldn't check", ["National Weather Service"]);
      });
    }

    /* Federal declaration requests still waiting in this state, counted the
       way the Declaration Tracker page counts them: its daily ledger plus
       the hand corrections and waiting rule in /tracker-requests.js. */
    function requests() {
      return getJSON(TRACKER_URL).then(function (raw) {
        var T = window.DDTracker;
        if (!T || typeof T.applyManual !== "function" || typeof T.isWaiting !== "function") {
          throw new Error("Tracker rules not loaded");
        }
        if (!raw || !Array.isArray(raw.requests)) { throw new Error("Unexpected Tracker data"); }
        var data = T.applyManual(raw);
        var last = data.last_brief_with_table || "";
        var open = (data.requests || []).filter(function (r) {
          return r && r.state === state && T.isWaiting(r, last);
        });
        var asOf = data.as_of ? "as of " + fmtDay(data.as_of) + ". " : "";
        var trackerLink = link("/declaration-tracker.html", "Declaration Tracker");
        if (!open.length) {
          tile(reqTile, "None pending", [stateName + ", " + asOf, trackerLink]);
        } else {
          open.sort(function (a, b) { return String(a.requested).localeCompare(String(b.requested)); });
          var first = open[0];
          var who = first.requester && first.requester !== stateName ? first.requester + ": " : "";
          var what = who + (first.incident || "Request") + ", requested " + fmtDay(first.requested) + ". ";
          tile(reqTile, open.length + " pending", [stateName + ", " + asOf + (open.length === 1 ? what : ""), trackerLink]);
        }
      }).then(null, function () {
        tile(reqTile, "Couldn't check", [stateName + ", ", link("/declaration-tracker.html", "Declaration Tracker")]);
      });
    }

    /* The summary line is the only part announced to screen readers. It
       changes once per check, to the result, except after a button press,
       when it first says "Checking" so the press is confirmed. aria-busy is
       not used: some screen readers drop updates made while it is set. */
    function run(fromButton) {
      if (busy) { return; }
      busy = true;
      sec.setAttribute("data-state", "checking");
      setText(timeEl, "Checking now.");
      if (fromButton === true && codes.length && state) { status(["Checking the National Weather Service."]); }
      try { staticParts(); } catch (err) { seasonEl.hidden = true; }
      function done() {
        busy = false;
        sec.setAttribute("data-state", "checked");
        setText(timeEl, "Checked " + fmtClock(new Date()) + ".");
      }
      Promise.all([alerts(), requests()]).then(done, done);
    }

    pill.hidden = false;
    againBtn.hidden = false;
    againBtn.addEventListener("click", function () { run(true); });
    run(false);
  }

  function start() {
    var bands = document.querySelectorAll("section.ddlive");
    for (var i = 0; i < bands.length; i++) { init(bands[i]); }
  }

  if (document.readyState === "loading") { document.addEventListener("DOMContentLoaded", start); }
  else { start(); }
})();
