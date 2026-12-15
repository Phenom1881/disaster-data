/* ----------------------------------------------------------------------------
   nav.js  -  the one and only Disaster Data header.

   Every page on the site loads this file and defines no nav of its own.
   To change the bar everywhere, edit MAIN and EXPLORE below and redeploy this
   one file. Nothing else on the site needs to be touched, including generated
   pages.

   Add it to a page as the first thing inside <body>:
     <script src="/nav.js"></script>

   The header carries the site search ("Find a state or locality", press / to
   jump to it). The search loads /locality-index.js the first time someone
   uses it, so pages that never search never download the index. Other pages
   can reuse it: window.DDSearch.attach(input, listbox) wires any text box.

   It also adds the site's copyright line as the last thing on every page
   (see COPYRIGHT below), so the notice is the same everywhere and needs no
   change to any page generator.
---------------------------------------------------------------------------- */
(function () {
  "use strict";

  /* ---- the nav. These lists are the only thing you should need to edit. --- */
  var BRAND = "Disaster Data";
  var BRAND_HREF = "/";
  var MAIN = [
    ["Home", "/"],
    ["Daily Briefing", "/ops-briefings/"],
    ["Declaration Tracker", "/declaration-tracker.html"],
    ["Tools", "/tools/"]
  ];
  var EXPLORE = [
    ["Map", "/map.html", "Declarations, risk and medical power needs by county"],
    ["States", "/states/", "Dashboards for every state and territory"],
    ["Local", "/jurisdiction.html", "Find a county, city or tribal nation"],
    ["Compare", "/compare.html", "Put states and places side by side"],
    ["Funding", "/public-assistance-projects.html", "Public Assistance obligations"],
    ["Mitigation", "/mitigation.html", "Hazard mitigation grants"],
    ["Denials", "/denials.html", "Declaration requests that were turned down"],
    ["Resources", "/resources.html", "Where to get help after a disaster"],
    ["API", "/api.html", "The data behind the site"],
    ["About", "/about.html", "Sources, methods and contact"]
  ];
  /* -------------------------------------------------------------------------- */

  /* ---- the copyright line at the foot of every page. ----------------------- */
  var COPYRIGHT_OWNER = "DisasterData.IO";
  var COPYRIGHT_START = 2026;
  var COPYRIGHT_TEXT = "All rights reserved. The site's code, design, analysis and compiled " +
    "datasets may not be copied or reused without permission. The underlying federal and " +
    "state records are public.";
  /* -------------------------------------------------------------------------- */

  /* States and territories for search: [postal code, name, dashboard slug]. */
  var STATES = [["AL","Alabama","alabama"],["AK","Alaska","alaska"],["AS","American Samoa","american-samoa"],["AZ","Arizona","arizona"],["AR","Arkansas","arkansas"],["CA","California","california"],["CO","Colorado","colorado"],["CT","Connecticut","connecticut"],["DE","Delaware","delaware"],["FM","Fed. States of Micronesia","fed-states-of-micronesia"],["FL","Florida","florida"],["GA","Georgia","georgia"],["GU","Guam","guam"],["HI","Hawaii","hawaii"],["ID","Idaho","idaho"],["IL","Illinois","illinois"],["IN","Indiana","indiana"],["IA","Iowa","iowa"],["KS","Kansas","kansas"],["KY","Kentucky","kentucky"],["LA","Louisiana","louisiana"],["ME","Maine","maine"],["MD","Maryland","maryland"],["MA","Massachusetts","massachusetts"],["MI","Michigan","michigan"],["MN","Minnesota","minnesota"],["MS","Mississippi","mississippi"],["MO","Missouri","missouri"],["MT","Montana","montana"],["MP","N. Mariana Islands","n-mariana-islands"],["NE","Nebraska","nebraska"],["NV","Nevada","nevada"],["NH","New Hampshire","new-hampshire"],["NJ","New Jersey","new-jersey"],["NM","New Mexico","new-mexico"],["NY","New York","new-york"],["NC","North Carolina","north-carolina"],["ND","North Dakota","north-dakota"],["OH","Ohio","ohio"],["OK","Oklahoma","oklahoma"],["OR","Oregon","oregon"],["PA","Pennsylvania","pennsylvania"],["PR","Puerto Rico","puerto-rico"],["RI","Rhode Island","rhode-island"],["SC","South Carolina","south-carolina"],["SD","South Dakota","south-dakota"],["TN","Tennessee","tennessee"],["TX","Texas","texas"],["VI","U.S. Virgin Islands","us-virgin-islands"],["UT","Utah","utah"],["VT","Vermont","vermont"],["VA","Virginia","virginia"],["WA","Washington","washington"],["DC","Washington D.C.","washington-dc"],["WV","West Virginia","west-virginia"],["WI","Wisconsin","wisconsin"],["WY","Wyoming","wyoming"]];

  var FONT = "'Public Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
  var CSS = [
    "#ddnav{position:sticky;top:0;z-index:1100;box-sizing:border-box;display:flex;flex-direction:row;flex-wrap:nowrap;align-items:center;gap:clamp(14px,3vw,44px);width:100%;height:60px;margin:0;padding:0 clamp(16px,4vw,48px);background:rgba(252,250,243,.96);-webkit-backdrop-filter:saturate(140%) blur(10px);backdrop-filter:saturate(140%) blur(10px);border:0;border-bottom:1px solid #e0d8c5;font-family:" + FONT + ";color:#1d1813;}",
    "#ddnav *,#ddmenu *{box-sizing:border-box;}",
    "#ddnav .ddbrand{flex:0 0 auto;display:inline-flex;align-items:center;gap:9px;font-family:'Fraunces',Georgia,serif;font-size:21px;font-weight:600;line-height:1.2;letter-spacing:-.5px;color:#004c53;text-decoration:none;white-space:nowrap;}",
    "#ddnav .ddbrand:hover{color:#0a6b73;text-decoration:none;}",
    "#ddnav .ddlogo{display:inline-flex;width:28px;height:28px;border-radius:7px;background:#004c53;align-items:center;justify-content:center;flex:0 0 auto;}",
    "#ddnav .ddlinks{display:flex;align-items:stretch;gap:clamp(4px,1.4vw,22px);height:100%;min-width:0;}",
    "#ddnav .ddlinks>a,#ddnav .ddexbtn{position:relative;display:inline-flex;align-items:center;gap:5px;height:100%;padding:0 4px;font:500 14.5px/1.2 " + FONT + ";color:#3f4b49;text-decoration:none;white-space:nowrap;background:none;border:0;cursor:pointer;}",
    "#ddnav .ddlinks>a:hover,#ddnav .ddexbtn:hover{color:#004c53;}",
    "#ddnav .ddlinks>a[aria-current=\"page\"],#ddnav .ddexbtn.on{color:#004c53;font-weight:700;}",
    "#ddnav .ddlinks>a[aria-current=\"page\"]::after,#ddnav .ddexbtn.on::after{content:\"\";position:absolute;left:0;right:0;bottom:-1px;height:3px;background:#004c53;}",
    "#ddnav .ddexbtn svg{transition:transform .15s;}",
    "#ddnav .ddexbtn[aria-expanded=\"true\"] svg{transform:rotate(180deg);}",
    "#ddnav .ddex{position:relative;display:flex;align-items:stretch;}",
    "#ddnav .ddexmenu{position:absolute;top:calc(100% + 6px);left:-12px;min-width:300px;padding:6px;background:#fffefa;border:1px solid #e0d8c5;border-radius:12px;box-shadow:0 14px 40px rgba(29,24,19,.14);z-index:1200;}",
    "#ddnav .ddexmenu[hidden]{display:none;}",
    "#ddnav .ddexmenu a{display:block;padding:9px 12px;border-radius:8px;text-decoration:none;color:#1d1813;}",
    "#ddnav .ddexmenu a b{display:block;font-size:14.5px;font-weight:600;color:#004c53;}",
    "#ddnav .ddexmenu a span{display:block;font-size:12.5px;color:#5f574b;margin-top:1px;}",
    "#ddnav .ddexmenu a:hover,#ddnav .ddexmenu a:focus-visible{background:#eef4f1;}",
    "#ddnav .ddexmenu a[aria-current=\"page\"]{background:#e3efee;}",
    "#ddnav .ddsearch{position:relative;margin-left:auto;flex:0 1 290px;min-width:200px;}",
    "#ddnav .ddsfield{display:flex;align-items:center;gap:9px;height:40px;padding:0 10px 0 12px;background:#fff;border:1px solid #d8d0bd;border-radius:9px;color:#5f574b;}",
    "#ddnav .ddsfield:focus-within{border-color:#004c53;box-shadow:0 0 0 2px rgba(0,76,83,.25);}",
    "#ddnav .ddsfield input{flex:1;min-width:0;height:100%;border:0;outline:0;background:transparent;font:400 14px/1.2 " + FONT + ";color:#1d1813;}",
    "#ddnav .ddsfield input::placeholder{color:#6b6357;opacity:1;}",
    "#ddnav .ddsfield input::-webkit-search-cancel-button{-webkit-appearance:none;}",
    "#ddnav kbd{font:500 12px/1 " + FONT + ";color:#5f574b;border:1px solid #d8d0bd;border-radius:4px;padding:3px 6px;background:#fcfaf3;}",
    ".ddres{position:absolute;left:0;right:0;top:calc(100% + 6px);max-height:min(60vh,420px);overflow-y:auto;margin:0;padding:5px;list-style:none;background:#fffefa;border:1px solid #e0d8c5;border-radius:12px;box-shadow:0 14px 40px rgba(29,24,19,.14);z-index:1200;font-family:" + FONT + ";text-align:left;}",
    ".ddres[hidden]{display:none;}",
    ".ddres li{margin:0;}",
    ".ddres a{display:flex;align-items:center;gap:10px;min-height:44px;padding:8px 10px;border-radius:8px;text-decoration:none;color:#1d1813;}",
    ".ddres a .ddrn{display:block;font-size:14.5px;font-weight:600;color:#004c53;}",
    ".ddres a .ddrs{display:block;font-size:12.5px;color:#5f574b;margin-top:1px;}",
    ".ddres a .ddrc{margin-left:auto;font-size:12px;color:#5f574b;white-space:nowrap;}",
    ".ddres a:hover,.ddres a.on{background:#eef4f1;}",
    ".ddres .ddrempty{padding:12px;font-size:14px;color:#5f574b;}",
    "#ddnav .ddsbtn,#ddnav .ddburger{flex:0 0 auto;display:none;align-items:center;justify-content:center;width:44px;height:44px;padding:0;margin:0;background:none;border:0;border-radius:8px;cursor:pointer;color:#1d1813;}",
    "#ddnav .ddburger{flex-direction:column;gap:5px;padding:11px;}",
    "#ddnav .ddburger span{display:block;width:100%;height:2px;background:#1d1813;border-radius:2px;transition:transform .2s,opacity .2s;}",
    "#ddnav .ddburger[aria-expanded=\"true\"] span:nth-child(1){transform:translateY(7px) rotate(45deg);}",
    "#ddnav .ddburger[aria-expanded=\"true\"] span:nth-child(2){opacity:0;}",
    "#ddnav .ddburger[aria-expanded=\"true\"] span:nth-child(3){transform:translateY(-7px) rotate(-45deg);}",
    "#ddnav a:focus-visible,#ddnav button:focus-visible,#ddmenu a:focus-visible,.ddres a:focus-visible{outline:3px solid #c85c2e;outline-offset:2px;}",
    ".ddsr{position:absolute!important;width:1px!important;height:1px!important;padding:0!important;margin:-1px!important;overflow:hidden!important;clip:rect(0,0,0,0)!important;white-space:nowrap!important;border:0!important;}",
    "#ddmenu{display:none;}",
    "@media(max-width:1020px){#ddnav kbd{display:none;}#ddnav .ddsearch{flex-basis:220px;}}",
    "@media(max-width:900px){",
    "#ddnav{gap:6px;}",
    "#ddnav .ddlinks{display:none;}",
    "#ddnav .ddsbtn{display:inline-flex;margin-left:auto;}",
    "#ddnav .ddburger{display:flex;}",
    "#ddnav .ddsearch{display:none;position:absolute;left:0;right:0;top:60px;margin:0;padding:10px clamp(16px,4vw,48px) 12px;background:#fcfaf3;border-bottom:1px solid #e0d8c5;flex:none;min-width:0;}",
    "#ddnav.searching .ddsearch{display:block;}",
    "#ddnav .ddsfield{height:46px;}",
    "#ddnav .ddsfield input{font-size:16px;}",
    "#ddnav .ddres{left:clamp(16px,4vw,48px);right:clamp(16px,4vw,48px);}",
    "#ddmenu:not([hidden]){position:sticky;top:60px;z-index:1099;display:flex;flex-direction:column;gap:2px;width:100%;margin:0;padding:10px clamp(16px,4vw,48px) 16px;background:#fcfaf3;border-bottom:1px solid #e0d8c5;font-family:" + FONT + ";max-height:calc(100vh - 60px);overflow-y:auto;}",
    "#ddmenu a{display:block;font-size:15px;font-weight:500;line-height:1.3;color:#1d1813;text-decoration:none;padding:11px 12px;border-radius:8px;}",
    "#ddmenu a:hover{background:#f1ead9;text-decoration:none;}",
    "#ddmenu a[aria-current=\"page\"]{color:#004c53;background:#d7e9ea;font-weight:600;}",
    "#ddmenu .ddmh{margin:10px 12px 2px;font-size:11.5px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:#5f574b;}",
    "}",
    "#ddcopy{box-sizing:border-box;width:100%;margin:0;padding:14px clamp(16px,4vw,48px) 18px;border-top:1px solid #e0d8c5;background:#f6f1e7;font-family:" + FONT + ";font-size:12px;line-height:1.5;color:#5b5346;text-align:center;}"
  ].join("\n");

  var ICON = {
    logo: '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="4" y="13" width="4" height="7" rx="1" fill="#fff"/><rect x="10" y="9" width="4" height="11" rx="1" fill="#fff"/><rect x="16" y="5" width="4" height="15" rx="1" fill="#fff"/></svg>',
    chev: '<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    search: '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M20 20l-4-4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'
  };

  /* Normalize a path so /states/index.html, /states/ and states/ all compare
     equal, and so a link can be matched by prefix for section roots. */
  function norm(p) {
    p = (p || "").split("#")[0].split("?")[0].toLowerCase();
    p = p.replace(/index\.html$/, "");
    if (p.charAt(0) !== "/") { p = "/" + p; }
    return p === "" ? "/" : p;
  }
  function isCurrent(href, here) {
    var t = norm(href);
    return (t === here) || (t !== "/" && t.charAt(t.length - 1) === "/" && here.indexOf(t) === 0);
  }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) { n.className = cls; }
    if (text != null) { n.appendChild(document.createTextNode(text)); }
    return n;
  }

  /* ======================================================================
     Search. Matches every word typed against a place's name, postal code
     and state name, ignoring commas and other punctuation, so "Wake County,
     NC", "wake nc" and "Wake North Carolina" all find Wake County.
     ====================================================================== */
  var idxPromise = null;
  function loadIndex() {
    if (window.LOCALITY_INDEX) { return Promise.resolve(window.LOCALITY_INDEX); }
    if (idxPromise) { return idxPromise; }
    idxPromise = new Promise(function (resolve) {
      var existing = document.querySelector('script[src$="locality-index.js"]');
      function done() { resolve(window.LOCALITY_INDEX || []); }
      if (existing) {
        if (window.LOCALITY_INDEX) { done(); return; }
        existing.addEventListener("load", done);
        existing.addEventListener("error", done);
        setTimeout(done, 8000);
        return;
      }
      var s = document.createElement("script");
      s.src = "/locality-index.js";
      s.async = true;
      s.onload = done;
      s.onerror = function () { idxPromise = null; resolve([]); };
      document.head.appendChild(s);
    });
    return idxPromise;
  }
  function words(s) {
    return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, " ").replace(/\bsaint\b/g, "st").trim();
  }
  var KIND = { county: "County", city: "Independent city", tribal: "Tribal nation" };
  function find(query, limit) {
    var q = words(query);
    if (q.length < 2) { return []; }
    var parts = q.split(" ");
    var out = [];
    function every(hay) {
      for (var i = 0; i < parts.length; i++) { if ((" " + hay + " ").indexOf(" " + parts[i]) < 0) { return false; } }
      return true;
    }
    STATES.forEach(function (s) {
      var name = words(s[1]), hay = name + " " + s[0].toLowerCase() + " state";
      if (!every(hay)) { return; }
      var score = (name === q || s[0].toLowerCase() === q) ? 0 : (name.indexOf(q) === 0 ? 1 : 3);
      out.push({ score: score, w: 1e9, name: s[1], sub: "State dashboard", url: "/states/" + s[2] + ".html" });
    });
    (window.LOCALITY_INDEX || []).forEach(function (r) {
      var name = words(r[0]), ab = String(r[1] || "").toLowerCase(), st = words(r[2]);
      if (!every(name + " " + ab + " " + st)) { return; }
      var score = (name === q || name + " " + ab === q || name + " " + st === q) ? 0 : (name.indexOf(parts[0]) === 0 ? 2 : 4);
      out.push({
        score: score, w: Number(r[4]) || 0, name: r[0],
        sub: (r[2] || r[1]) + " · " + (KIND[r[5]] || "Locality"),
        count: Number(r[4]) || 0, url: "/" + String(r[3] || "").replace(/^\/+/, "")
      });
    });
    out.sort(function (a, b) { return a.score - b.score || b.w - a.w || a.name.localeCompare(b.name); });
    return out.slice(0, limit || 8);
  }

  var uid = 0;
  function attach(input, list, opts) {
    if (!input || !list || input.getAttribute("data-dd-search")) { return; }
    opts = opts || {};
    input.setAttribute("data-dd-search", "1");
    uid += 1;
    var listId = list.id || ("ddres" + uid);
    list.id = listId;
    list.className = (list.className ? list.className + " " : "") + "ddres";
    list.setAttribute("role", "listbox");
    list.hidden = true;
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-autocomplete", "list");
    input.setAttribute("aria-expanded", "false");
    input.setAttribute("aria-controls", listId);
    input.setAttribute("autocomplete", "off");
    input.setAttribute("spellcheck", "false");
    var active = -1, hits = [], status = null;
    if (opts.status) { status = opts.status; }

    function close() {
      list.hidden = true;
      input.setAttribute("aria-expanded", "false");
      input.removeAttribute("aria-activedescendant");
      active = -1;
    }
    function mark() {
      var links = list.querySelectorAll("a");
      for (var i = 0; i < links.length; i++) {
        links[i].className = i === active ? "on" : "";
        links[i].setAttribute("aria-selected", i === active ? "true" : "false");
      }
      if (active >= 0 && links[active]) {
        input.setAttribute("aria-activedescendant", links[active].id);
        if (links[active].scrollIntoView) { links[active].scrollIntoView({ block: "nearest" }); }
      } else { input.removeAttribute("aria-activedescendant"); }
    }
    function render() {
      var q = input.value;
      if (words(q).length < 2) { close(); if (status) { status.textContent = ""; } return; }
      hits = find(q, opts.limit || 8);
      while (list.firstChild) { list.removeChild(list.firstChild); }
      if (!hits.length) {
        var li0 = el("li", "ddrempty", window.LOCALITY_INDEX ? "No state or locality matches. Try the county or city name." : "Loading places…");
        li0.setAttribute("role", "presentation");
        list.appendChild(li0);
      }
      hits.forEach(function (h, i) {
        var li = el("li");
        li.setAttribute("role", "presentation");
        var a = el("a");
        a.href = h.url;
        a.id = listId + "-o" + i;
        a.setAttribute("role", "option");
        a.setAttribute("aria-selected", "false");
        a.setAttribute("tabindex", "-1");
        var txt = el("span");
        txt.appendChild(el("span", "ddrn", h.name));
        txt.appendChild(el("span", "ddrs", h.sub));
        a.appendChild(txt);
        if (h.count) { a.appendChild(el("span", "ddrc", h.count.toLocaleString("en-US") + (h.count === 1 ? " declaration" : " declarations"))); }
        li.appendChild(a);
        list.appendChild(li);
      });
      active = -1;
      list.hidden = false;
      input.setAttribute("aria-expanded", "true");
      if (status) { status.textContent = hits.length ? hits.length + (hits.length === 1 ? " result" : " results") + ". Use the arrow keys to choose." : "No results."; }
    }
    function update() {
      if (window.LOCALITY_INDEX) { render(); return; }
      render();
      loadIndex().then(render);
    }
    input.addEventListener("focus", function () { loadIndex(); });
    input.addEventListener("input", update);
    input.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown") {
        if (list.hidden) { update(); }
        e.preventDefault(); active = Math.min(active + 1, hits.length - 1); mark();
      } else if (e.key === "ArrowUp") {
        e.preventDefault(); active = Math.max(active - 1, 0); mark();
      } else if (e.key === "Enter") {
        if (!hits.length && words(input.value).length >= 2) { hits = find(input.value, 8); }
        var pick = hits[active >= 0 ? active : 0];
        if (pick) { e.preventDefault(); location.href = pick.url; }
      } else if (e.key === "Escape") {
        if (!list.hidden) { e.preventDefault(); close(); }
        else if (opts.onEscape) { opts.onEscape(); }
      }
    });
    list.addEventListener("mousedown", function (e) { e.preventDefault(); });
    input.addEventListener("blur", function () { setTimeout(close, 150); });
  }

  window.DDSearch = { find: find, attach: attach, loadIndex: loadIndex, states: STATES };

  /* ====================================================================== */
  function build() {
    if (document.getElementById("ddnav")) { return; }

    if (!document.getElementById("ddnav-css")) {
      var style = document.createElement("style");
      style.id = "ddnav-css";
      style.appendChild(document.createTextNode(CSS));
      (document.head || document.documentElement).appendChild(style);
    }

    var here = norm(location.pathname);

    function makeLink(label, href) {
      var a = el("a", null, label);
      a.setAttribute("href", href);
      if (isCurrent(href, here)) { a.setAttribute("aria-current", "page"); }
      return a;
    }

    var nav = el("nav");
    nav.id = "ddnav";
    nav.setAttribute("aria-label", "Primary");

    var brand = el("a", "ddbrand");
    brand.setAttribute("href", BRAND_HREF);
    var logo = el("span", "ddlogo");
    logo.innerHTML = ICON.logo;
    brand.appendChild(logo);
    brand.appendChild(document.createTextNode(BRAND));
    nav.appendChild(brand);

    /* Desktop links and the Explore menu */
    var links = el("div", "ddlinks");
    MAIN.forEach(function (it) { links.appendChild(makeLink(it[0], it[1])); });
    var ex = el("div", "ddex");
    var exBtn = el("button", "ddexbtn", "Explore");
    exBtn.type = "button";
    exBtn.setAttribute("aria-expanded", "false");
    exBtn.setAttribute("aria-controls", "ddexmenu");
    exBtn.insertAdjacentHTML("beforeend", ICON.chev);
    var exMenu = el("div", "ddexmenu");
    exMenu.id = "ddexmenu";
    exMenu.hidden = true;
    EXPLORE.forEach(function (it) {
      var a = el("a");
      a.href = it[1];
      a.appendChild(el("b", null, it[0]));
      a.appendChild(el("span", null, it[2]));
      if (isCurrent(it[1], here)) { a.setAttribute("aria-current", "page"); exBtn.className += " on"; }
      exMenu.appendChild(a);
    });
    function closeEx(focusBtn) {
      exMenu.hidden = true;
      exBtn.setAttribute("aria-expanded", "false");
      if (focusBtn) { exBtn.focus(); }
    }
    exBtn.addEventListener("click", function () {
      var open = exBtn.getAttribute("aria-expanded") === "true";
      exMenu.hidden = open;
      exBtn.setAttribute("aria-expanded", open ? "false" : "true");
    });
    ex.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !exMenu.hidden) { e.preventDefault(); closeEx(true); }
    });
    ex.addEventListener("focusout", function (e) {
      if (e.relatedTarget && !ex.contains(e.relatedTarget)) { closeEx(false); }
    });
    document.addEventListener("click", function (e) {
      if (!ex.contains(e.target)) { closeEx(false); }
    });
    ex.appendChild(exBtn);
    ex.appendChild(exMenu);
    links.appendChild(ex);
    nav.appendChild(links);

    /* Search */
    var sWrap = el("div", "ddsearch");
    sWrap.setAttribute("role", "search");
    var sLabel = el("label", "ddsr", "Find a state or locality");
    sLabel.setAttribute("for", "ddq");
    var sField = el("div", "ddsfield");
    sField.innerHTML = ICON.search;
    var sInput = el("input");
    sInput.id = "ddq";
    sInput.type = "search";
    sInput.placeholder = "Find a state or locality";
    sInput.setAttribute("enterkeyhint", "go");
    var kbd = el("kbd", null, "/");
    kbd.setAttribute("aria-hidden", "true");
    sField.appendChild(sInput);
    sField.appendChild(kbd);
    var sList = el("ul");
    sList.id = "ddqres";
    var sStatus = el("span", "ddsr");
    sStatus.setAttribute("role", "status");
    sWrap.appendChild(sLabel);
    sWrap.appendChild(sField);
    sWrap.appendChild(sList);
    sWrap.appendChild(sStatus);
    nav.appendChild(sWrap);

    var sBtn = el("button", "ddsbtn");
    sBtn.type = "button";
    sBtn.setAttribute("aria-label", "Search");
    sBtn.setAttribute("aria-expanded", "false");
    sBtn.innerHTML = ICON.search.replace('width="18" height="18"', 'width="22" height="22"');
    function setSearching(on) {
      if (on) { nav.className = "searching"; } else { nav.className = ""; }
      sBtn.setAttribute("aria-expanded", on ? "true" : "false");
      if (on) { setTimeout(function () { sInput.focus(); }, 0); }
    }
    sBtn.addEventListener("click", function () { setSearching(nav.className !== "searching"); });
    nav.appendChild(sBtn);

    /* Mobile menu */
    var menu = el("div");
    menu.id = "ddmenu";
    menu.setAttribute("hidden", "");
    MAIN.forEach(function (it) { menu.appendChild(makeLink(it[0], it[1])); });
    var mh = el("p", "ddmh", "Explore");
    menu.appendChild(mh);
    EXPLORE.forEach(function (it) { menu.appendChild(makeLink(it[0], it[1])); });

    var burger = el("button", "ddburger");
    burger.setAttribute("type", "button");
    burger.setAttribute("aria-label", "Menu");
    burger.setAttribute("aria-expanded", "false");
    burger.setAttribute("aria-controls", "ddmenu");
    for (var j = 0; j < 3; j++) { burger.appendChild(document.createElement("span")); }
    burger.addEventListener("click", function () {
      var open = burger.getAttribute("aria-expanded") === "true";
      burger.setAttribute("aria-expanded", open ? "false" : "true");
      if (open) { menu.setAttribute("hidden", ""); }
      else { menu.removeAttribute("hidden"); setSearching(false); }
    });
    nav.appendChild(burger);

    /* Insert at the very top of the body, wherever the script tag happens
       to sit, so the bar is always the first thing on the page. */
    var first = document.body.firstChild;
    document.body.insertBefore(menu, first);
    document.body.insertBefore(nav, menu);

    attach(sInput, sList, {
      status: sStatus,
      onEscape: function () { if (nav.className === "searching") { setSearching(false); sBtn.focus(); } }
    });

    /* Press / anywhere (outside a text field) to jump to the search. */
    document.addEventListener("keydown", function (e) {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) { return; }
      var t = e.target, tag = t && t.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (t && t.isContentEditable)) { return; }
      e.preventDefault();
      if (getComputedStyle(sBtn).display !== "none") { setSearching(true); }
      else { sInput.focus(); }
    });
  }

  /* The copyright line goes after everything else on the page, so it waits
     for the page to finish loading (this script runs at the top of <body>). */
  function addCopyright() {
    if (document.getElementById("ddcopy")) { return; }
    var year = new Date().getFullYear();
    var years = year > COPYRIGHT_START ? COPYRIGHT_START + "-" + year : String(COPYRIGHT_START);
    var p = document.createElement("p");
    p.id = "ddcopy";
    p.appendChild(document.createTextNode("© " + years + " " + COPYRIGHT_OWNER + ". " + COPYRIGHT_TEXT));
    document.body.appendChild(p);
  }

  if (document.body) { build(); }
  else { document.addEventListener("DOMContentLoaded", build); }
  if (document.readyState === "loading") { document.addEventListener("DOMContentLoaded", addCopyright); }
  else { addCopyright(); }
})();
