/*
 * EngBoo - "Personalized Learning Recommendations" section (index.html).
 * Fetches GET {recommendationApiUrl}/api/recommendations with the browser's Supabase token and
 * renders whatever the backend decided. No scores or recommendations are computed or stored here.
 *
 * Refreshes automatically when: the page loads, an attempt is saved (this tab or another tab),
 * the page is restored from the back/forward cache, or the tab becomes visible again.
 */
(function () {
  "use strict";

  var body = document.getElementById("recoBody");
  if (!body) return;

  var SKILL_ORDER = ["spelling", "grammar"];
  var SKILL_TITLE = { spelling: "Spelling", grammar: "Grammar" };
  var GAME_PAGE = { spellbee: "SpellBee.html", spot: "SpotTheError.html" };
  var seq = 0;           // ignores responses that arrive after a newer request started
  var lastLoadAt = 0;
  var hasContent = false;

  // ---- tiny DOM helper (text is always inserted as text, never as HTML) ----------------------
  function h(tag, cls, text) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  }
  function append(parent) {
    for (var i = 1; i < arguments.length; i++) if (arguments[i]) parent.appendChild(arguments[i]);
    return parent;
  }
  function pct(n) { return (Math.round(n * 10) / 10) + "%"; }

  // ---- data ---------------------------------------------------------------------------------------
  function apiBase() {
    var u = (window.ENGBOO_CONFIG && window.ENGBOO_CONFIG.recommendationApiUrl) || "";
    return u.replace(/\/+$/, "");
  }

  function RecoError(kind, message) { this.kind = kind; this.message = message; }

  async function request(url, token) {
    var ctl = new AbortController();
    var timer = setTimeout(function () { ctl.abort(); }, 15000);
    try {
      return await fetch(url, { headers: { Authorization: "Bearer " + token }, signal: ctl.signal });
    } finally { clearTimeout(timer); }
  }

  async function fetchRecommendations() {
    var base = apiBase();
    if (!base || /YOUR-ENGBOO-API/.test(base)) {
      console.error("[EngBoo] Set recommendationApiUrl in config.js to your deployed backend URL.");
      throw new RecoError("config", "Recommendations aren't available yet.");
    }
    var username = EngBooAttempts.currentUsername();
    if (!username) throw new RecoError("auth", "Log in to see your recommendations.");

    try { await EngBooAttempts.flushPendingAttempts(); } catch (e) { /* show what we have */ }

    var url = base + "/api/recommendations?username=" + encodeURIComponent(username);
    var res;
    try {
      res = await request(url, await EngBooAttempts.getAccessToken());
      if (res.status === 401) {                    // token may have just expired: refresh once
        await EngBooAttempts.refreshSession();
        res = await request(url, await EngBooAttempts.getAccessToken());
      }
    } catch (e) {
      console.error("[EngBoo] recommendation request failed:", e);
      throw new RecoError("network", "We couldn't reach the recommendation service. Check your connection and try again.");
    }
    if (res.status === 401) throw new RecoError("auth", "We couldn't verify your session. Reload the page and try again.");
    if (!res.ok) {
      var detail = "";
      try { detail = (await res.json()).detail; } catch (e) {}
      throw new RecoError("server", typeof detail === "string" && detail ? detail : "Something went wrong loading your results.");
    }
    return res.json();
  }

  // ---- rendering -------------------------------------------------------------------------------------
  function meter(skill, threshold) {
    var s = skill;
    var card = h("div", "reco-card reco-meter");
    var head = h("div", "reco-meter-head");
    append(head, h("h4", null, SKILL_TITLE[s.skill] || s.skill), h("span", "reco-source", "from " + s.game_label));
    card.appendChild(head);

    var pill;
    if (!s.attempted) pill = h("span", "reco-pill", "Not played yet");
    else pill = h("span", "reco-pill " + (s.meets_threshold ? "reco-pill-ok" : "reco-pill-low"),
                  s.meets_threshold ? "On track" : "Needs work");

    append(card, append(h("div", "reco-meter-score"),
      h("span", "reco-big", s.attempted ? pct(s.accuracy) : "\u2013"), pill));

    var track = h("div", "reco-track");
    track.setAttribute("role", "img");
    track.setAttribute("aria-label", s.attempted
      ? (SKILL_TITLE[s.skill] + " accuracy " + pct(s.accuracy) + ", target " + pct(threshold))
      : (SKILL_TITLE[s.skill] + " not played yet"));
    var fill = h("div", "reco-fill");
    fill.style.width = "0%";
    track.appendChild(fill);
    var tick = h("div", "reco-tick" + (threshold > 82 ? " reco-tick-right" : ""));
    tick.style.left = Math.min(100, Math.max(0, threshold)) + "%";
    tick.appendChild(h("span", "reco-tick-label", pct(threshold) + " target"));
    track.appendChild(tick);
    card.appendChild(track);
    // animate to the real value after insertion
    requestAnimationFrame(function () { requestAnimationFrame(function () {
      fill.style.width = (s.attempted ? Math.min(100, s.accuracy) : 0) + "%";
    }); });

    var detail = !s.attempted
      ? "Play " + s.game_label + " to see how you're doing."
      : "Based on your last " + s.attempts_considered + (s.attempts_total > s.attempts_considered ? " of " + s.attempts_total : "") +
        (s.attempts_considered === 1 ? " attempt" : " attempts") + ": " + s.correct + " of " + s.questions + " answers correct.";
    card.appendChild(h("p", "reco-detail", detail));
    return card;
  }

  function courseCard(c) {
    var card = h("div", "reco-course");
    append(card, h("h4", null, c.title), h("p", null, c.description));
    if (c.url) {
      var a = h("a", "play-btn reco-btn", "Start " + c.title);
      a.href = c.url;
      card.appendChild(a);
    } else {
      card.appendChild(h("span", "reco-soon", "Course opening soon"));
    }
    return card;
  }

  function render(data) {
    var frag = document.createDocumentFragment();

    var verdict = h("div", "reco-card reco-verdict reco-" + data.status);
    append(verdict, h("h3", null, data.headline), h("p", "reco-message", data.message));

    if (data.status === "incomplete") {
      var row = h("div", "reco-actions");
      (data.missing_games || []).forEach(function (g) {
        var a = h("a", "play-btn reco-btn", "Play " + g.label);
        a.href = GAME_PAGE[g.game] || "index.html#games";
        row.appendChild(a);
      });
      verdict.appendChild(row);
    } else if (data.recommended_courses && data.recommended_courses.length) {
      var list = h("div", "reco-courses");
      data.recommended_courses.forEach(function (c) { list.appendChild(courseCard(c)); });
      append(verdict, h("p", "reco-label", data.recommended_courses.length > 1 ? "Recommended courses" : "Recommended course"), list);
    }
    frag.appendChild(verdict);

    var meters = h("div", "reco-meters");
    SKILL_ORDER.forEach(function (k) { if (data.skills && data.skills[k]) meters.appendChild(meter(data.skills[k], data.threshold)); });
    frag.appendChild(meters);

    var foot = h("div", "reco-foot");
    foot.appendChild(h("p", null,
      "Skills below " + pct(data.threshold) + " accuracy get a course recommendation. " +
      "Accuracy uses your " + data.window + " most recent attempts of each game."));
    var again = h("button", "reco-link", "Refresh results");
    again.type = "button";
    again.addEventListener("click", function () { load(true); });
    foot.appendChild(again);
    frag.appendChild(foot);

    body.replaceChildren(frag);
    hasContent = true;
  }

  function renderError(err) {
    var box = h("div", "reco-card reco-error");
    append(box, h("h3", null, "We couldn't load your recommendations"), h("p", "reco-message", err.message));
    if (err.kind !== "config" && err.kind !== "auth") {
      var retry = h("button", "play-btn reco-btn", "Try again");
      retry.type = "button";
      retry.addEventListener("click", function () { load(true); });
      box.appendChild(retry);
    }
    body.replaceChildren(box);
    hasContent = false;
  }

  async function load(force) {
    var mine = ++seq;
    lastLoadAt = Date.now();
    body.setAttribute("aria-busy", "true");
    body.classList.add("reco-refreshing");
    if (!hasContent) body.replaceChildren(h("p", "reco-loading", "Checking your results\u2026"));
    try {
      var data = await fetchRecommendations();
      if (mine === seq) render(data);
    } catch (e) {
      console.error("[EngBoo] recommendations:", e);
      if (mine === seq) renderError(e instanceof RecoError ? e : new RecoError("server", "Something went wrong loading your results."));
    } finally {
      if (mine === seq) { body.setAttribute("aria-busy", "false"); body.classList.remove("reco-refreshing"); }
    }
  }

  // ---- automatic refresh --------------------------------------------------------------------------------
  window.addEventListener("engboo:attempts-changed", function () { load(true); });
  window.addEventListener("storage", function (e) { if (e.key === EngBooAttempts.CHANGED_KEY) load(true); });
  window.addEventListener("pageshow", function (e) { if (e.persisted) load(true); });
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible" && Date.now() - lastLoadAt > 5000) load(true);
  });
  window.addEventListener("load", function () {
    if (EngBooAttempts.currentUsername()) load(true);
  });

  window.EngBooRecommendations = { reload: function () { return load(true); } };
})();
