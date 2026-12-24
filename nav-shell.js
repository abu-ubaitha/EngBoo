/*
 * EngBoo app shell: builds the top header (logo, streak, notification bell) and the fixed
 * bottom navigation dock, and inserts them into the page. Include app-shell.css and the
 * Font Awesome stylesheet in <head>, then just add:  <script src="nav-shell.js" defer></script>
 *
 * This is the ONE place the 5 navigation destinations are listed, so adding/renaming a tab
 * later means editing this file only, not all five pages.
 */
(function () {
  "use strict";

  var TABS = [
    { href: "index.html", icon: "fa-house", label: "Home" },
    { href: "Games.html", icon: "fa-gamepad", label: "Games" },
    { href: "Courses.html", icon: "fa-book-open", label: "Courses" },
    { href: "Rankings.html", icon: "fa-trophy", label: "Rankings" },
    { href: "Profile.html", icon: "fa-user", label: "Profile" }
  ];
  var BELL_SEEN_KEY = "engboo:bellSeenV1";

  function currentFile() {
    var f = location.pathname.split("/").pop();
    return (f || "index.html").toLowerCase();
  }

  function installTip() {
    var ua = navigator.userAgent || "";
    var isIOS = /iPhone|iPad|iPod/.test(ua) && !window.MSStream;
    var isAndroid = /Android/.test(ua);
    if (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) {
      return null; // already installed, nothing to suggest
    }
    if (isIOS) {
      return "On iPhone/iPad: tap the Share button in Safari, then choose \u201cAdd to Home Screen\u201d.";
    }
    // Default to the Android/Chrome instruction, since that's the most common case.
    return "On your phone: tap the three dots (\u22ee) at the top of your browser, then choose \u201cAdd to Home screen\u201d.";
  }

  function buildHeader() {
    var header = document.createElement("header");
    header.className = "eb-header";
    header.innerHTML =
      '<a class="eb-header-brand" href="index.html">' +
        '<img src="assets/cat/catlogo.png" alt="">' +
        '<span>EngBoo</span>' +
      '</a>' +
      '<div class="eb-header-right">' +
        '<span class="eb-streak eb-fish" id="ebFish" hidden><i class="fa-solid fa-fish"></i><span id="ebFishNum">0</span></span>' +
        '<span class="eb-streak eb-xp" id="ebXp" hidden><i class="fa-solid fa-star"></i><span id="ebXpNum">0</span></span>' +
        '<span class="eb-streak" id="ebStreak" hidden><i class="fa-solid fa-fire"></i><span id="ebStreakNum">0</span></span>' +
        '<div class="eb-bell-wrap">' +
          '<button type="button" class="eb-bell-btn" id="ebBellBtn" aria-haspopup="true" aria-expanded="false" aria-label="Notifications">' +
            '<i class="fa-solid fa-bell"></i>' +
            '<span class="eb-bell-dot" id="ebBellDot"></span>' +
          '</button>' +
          '<div class="eb-bell-panel" id="ebBellPanel" role="menu" hidden></div>' +
        '</div>' +
      '</div>';
    return header;
  }

  function buildDock() {
    var active = currentFile();
    var nav = document.createElement("nav");
    nav.className = "eb-dock";
    nav.setAttribute("aria-label", "Main navigation");
    TABS.forEach(function (t) {
      var a = document.createElement("a");
      a.className = "eb-dock-item" + (t.href.toLowerCase() === active ? " is-active" : "");
      a.href = t.href;
      if (t.href.toLowerCase() === active) a.setAttribute("aria-current", "page");
      a.innerHTML = '<i class="fa-solid ' + t.icon + '"></i><span>' + t.label + '</span>';
      nav.appendChild(a);
    });
    return nav;
  }

  function bellItem(icon, title, body) {
    var div = document.createElement("div");
    div.className = "eb-bell-item";
    div.setAttribute("role", "none");
    var safeTitle = document.createElement("div");
    safeTitle.className = "eb-bell-item-title"; safeTitle.textContent = title;
    var safeBody = document.createElement("div");
    safeBody.className = "eb-bell-item-body"; safeBody.textContent = body;
    var i = document.createElement("i"); i.className = "fa-solid " + icon;
    div.appendChild(i);
    var wrap = document.createElement("div");
    wrap.appendChild(safeTitle); wrap.appendChild(safeBody);
    div.appendChild(wrap);
    return div;
  }

  function fillBellPanel(panel) {
    panel.replaceChildren();
    var any = false;
    var tip = installTip();
    if (tip) {
      panel.appendChild(bellItem("fa-mobile-screen-button", "Get EngBoo on your phone", tip));
      any = true;
    }
    if (window.EngBooStats && typeof EngBooAttempts !== "undefined" && EngBooAttempts.currentUsername()) {
      EngBooStats.getSummary().then(function (s) {
        if (s.error || !s.streak) return;
        var first = panel.firstChild;
        var item = bellItem("fa-fire", "Keep your streak alive!",
          s.streak === 1 ? "You've played today \u2014 play again tomorrow to start a streak."
                        : "You're on a " + s.streak + "-day streak. Play today to keep it going.");
        panel.insertBefore(item, first ? first.nextSibling : null);
      }).catch(function () {});
    }
    if (!any) panel.appendChild(Object.assign(document.createElement("div"),
      { className: "eb-bell-empty", textContent: "You're all caught up." }));
  }

  function wireBell(header) {
    var btn = header.querySelector("#ebBellBtn");
    var panel = header.querySelector("#ebBellPanel");
    var dot = header.querySelector("#ebBellDot");
    if (localStorage.getItem(BELL_SEEN_KEY)) dot.style.display = "none";
    fillBellPanel(panel);
    function close() {
      panel.hidden = true; btn.setAttribute("aria-expanded", "false");
      document.removeEventListener("click", onOutside, true);
      document.removeEventListener("keydown", onEsc, true);
    }
    function onOutside(e) { if (!header.contains(e.target)) close(); }
    function onEsc(e) { if (e.key === "Escape") { close(); btn.focus(); } }
    btn.addEventListener("click", function () {
      var opening = panel.hidden;
      if (opening) {
        panel.hidden = false; btn.setAttribute("aria-expanded", "true");
        localStorage.setItem(BELL_SEEN_KEY, "1"); dot.style.display = "none";
        document.addEventListener("click", onOutside, true);
        document.addEventListener("keydown", onEsc, true);
      } else close();
    });
  }

  function fitDockClearance(dock) {
    // Make sure the dock never covers the page's own bottom content, however much
    // bottom padding each page already had before the dock was added.
    requestAnimationFrame(function () {
      var needed = dock.offsetHeight + 12;
      var current = parseFloat(getComputedStyle(document.body).paddingBottom) || 0;
      if (current < needed) document.body.style.paddingBottom = needed + "px";
    });
  }

  function mount() {
    var header = buildHeader();
    var dock = buildDock();
    document.body.insertBefore(header, document.body.firstChild);
    document.body.appendChild(dock);
    wireBell(header);
    fitDockClearance(dock);
    window.addEventListener("resize", function () { fitDockClearance(dock); });

    if (window.EngBooStats && typeof EngBooAttempts !== "undefined" && EngBooAttempts.currentUsername()) {
      EngBooStats.getSummary().then(function (s) {
        if (s.error) return;
        header.querySelector("#ebStreakNum").textContent = s.streak;
        header.querySelector("#ebStreak").hidden = false;
        header.querySelector("#ebXpNum").textContent = s.xp.toLocaleString();
        header.querySelector("#ebXp").hidden = false;
      }).catch(function () {});
    }
    if (window.EngBooWallet && typeof EngBooAttempts !== "undefined" && EngBooAttempts.currentUsername()) {
      var showFish = function (balance) {
        header.querySelector("#ebFishNum").textContent = balance.toLocaleString();
        header.querySelector("#ebFish").hidden = false;
      };
      EngBooWallet.getBalance().then(showFish).catch(function () {});
      window.addEventListener("engboo:fish-changed", function (e) { showFish(e.detail.balance); });
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
  else mount();
})();
